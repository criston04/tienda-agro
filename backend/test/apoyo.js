import { comercio, iniciarComercio, hoyEnLima, horaEnLima } from './apoyo/comercio.js';
/**
 * Utilidades de prueba: levantar servidores en un puerto libre y repositorios en memoria
 * que imitan las restricciones de MySQL (UNIQUE, transacción con reversión).
 */
export async function levantar(servidor) {
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const { port } = servidor.address();
  return {
    url: `http://127.0.0.1:${port}`,
    cerrar: () =>
      new Promise((resolver) => {
        servidor.closeAllConnections?.();
        servidor.close(() => resolver());
      }),
  };
}

const duplicado = (campo) => Object.assign(new Error(`Duplicate entry for key '${campo}'`), {
  code: 'ER_DUP_ENTRY', sqlMessage: `Duplicate entry for key '${campo}'`,
});

// `ahora` es el reloj de las marcas de tiempo y del plazo (RN04, RN05): por defecto, el `hoy`
// (que las pruebas fijan) con la hora actual de Lima, para que fechas y plazos sean coherentes.
export function crearReposEnMemoria({ hoy = hoyEnLima, ahora, datos } = {}) {
  const reloj = ahora ?? (() => new Date(`${hoy()}T${horaEnLima()}-05:00`));
  const estado = { clientes: [], usuarios: [], consultas: [], siguienteCliente: 1, siguienteUsuario: 1 };

  iniciarComercio(estado, hoy, datos, reloj);
  const construir = () => ({
    ...comercio(estado, hoy, reloj),
    clientes: {
      async buscarPorIdUsuario(id) { return structuredClone(estado.clientes.find(c => c.idUsuario === id) ?? null); },
      async buscarPorId(id) {
        const c = estado.clientes.find((x) => x.id === id);
        return c ? { ...c } : null;
      },
      async buscarPorDocumento(numero) {
        const c = estado.clientes.find((x) => x.numeroDocumento === numero);
        return c ? { ...c } : null;
      },
      async listar({ buscar, limite, desplazamiento }) {
        const filtrados = estado.clientes.filter((c) => !buscar
          || c.numeroDocumento.includes(buscar) || c.nombreORazonSocial.includes(buscar.toUpperCase()));
        return { clientes: filtrados.slice(desplazamiento, desplazamiento + limite).map((c) => ({ ...c })), total: filtrados.length };
      },
      async crear(c) {
        if (estado.clientes.some((x) => x.numeroDocumento === c.numeroDocumento)) throw duplicado('uq_cliente_documento');
        const id = estado.siguienteCliente++;
        estado.clientes.push({ ...c, id, fechaRegistro: new Date() });
        return id;
      },
      async actualizarContacto(id, cambios) {
        const c = estado.clientes.find((x) => x.id === id);
        for (const [k, v] of Object.entries(cambios)) if (v !== undefined && v !== null) c[k] = v;
      },
      async actualizarVerificacion(id, v) {
        const c = estado.clientes.find((x) => x.id === id);
        Object.assign(c, { ...v, ubigeo: v.ubigeo ?? c.ubigeo, origenDatos: 'API' });
      },
    },
    usuarios: {
      async cambiarPassword(id, passwordHash) { estado.usuarios.find(u => u.id === id).passwordHash = passwordHash; },
      async bloquearAdminsActivos() { return estado.usuarios.filter(u => u.activo && u.rol === 'ADMIN').map(u => ({...u})); },
      async actualizar(id, cambios) { Object.assign(estado.usuarios.find(u => u.id === id), Object.fromEntries(Object.entries(cambios).filter(([,v])=>v!==undefined))); },
      async listar({ buscar, rol, activo, limite=12, desplazamiento=0 }) {
        const xs=estado.usuarios.filter(u=>(!buscar||(u.nombre+' '+u.email).toLowerCase().includes(buscar.toLowerCase()))&&(!rol||u.rol===rol)&&(activo===undefined||activo===null||u.activo===activo)).sort((a,b)=>b.id-a.id);
        return {usuarios:xs.slice(desplazamiento,desplazamiento+limite).map(u=>({...u})),total:xs.length};
      },
      async buscarPorId(id) {
        const u = estado.usuarios.find((x) => x.id === id);
        return u ? { ...u } : null;
      },
      async buscarPorEmail(email) {
        const u = estado.usuarios.find((x) => x.email === email);
        return u ? { ...u } : null;
      },
      async crear({ nombre, email, passwordHash, rol }) {
        if (estado.usuarios.some((x) => x.email === email)) throw duplicado('uq_usuario_email');
        const id = estado.siguienteUsuario++;
        estado.usuarios.push({ id, nombre, email, passwordHash, rol, activo: true, fechaRegistro: new Date() });
        return id;
      },
    },
    consultas: {
      async registrar(entrada) {
        estado.consultas.push({ ...entrada, fechaHora: new Date(), id: estado.consultas.length + 1 });
      },
      async listarRecientes(limite) {
        return estado.consultas.slice(-limite).reverse();
      },
      async resumen() {
        const exitosas = estado.consultas.filter((c) => c.exito);
        return { total: estado.consultas.length, exitosas: exitosas.length, promedioMs: exitosas.length ? exitosas.reduce((s,c)=>s+(c.duracionMs??0),0)/exitosas.length : null, maximoMs: exitosas.length ? Math.max(...exitosas.map(c=>c.duracionMs??0)) : null };
      },
    },
  });

  // LIMITACIÓN CONOCIDA: esta transacción es un candado global; toda transacción espera a la anterior.
  // Sirve para probar reglas de negocio y la reversión ante errores, pero NUNCA produce interbloqueos ni
  // CONFLICTO_CONCURRENCIA y no revela problemas de orden de bloqueo. La concurrencia real (RNF08) solo se
  // prueba en test-mysql/ contra MySQL 8.4 (p. ej. PI-S4-8: cancelaciones simultáneas de pedidos distintos).
  // Tampoco imita el AUTO_INCREMENT que consume INSERT ... ON DUPLICATE KEY UPDATE: no fije ids de existencia
  // creados tras una entrada si la prueba debe valer en ambos entornos.
  let turno = Promise.resolve();
  return {
    estado, ...construir(),
    async transaccion(trabajo) {
      const anterior = turno;
      let liberar;
      turno = new Promise(resolve => { liberar = resolve; });
      await anterior;
      const copia = structuredClone(estado);
      try { return await trabajo(construir()); }
      catch (err) { Object.assign(estado, copia); throw err; }
      finally { liberar(); }
    },
  };
}
