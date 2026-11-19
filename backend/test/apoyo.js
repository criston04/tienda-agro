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

export function crearReposEnMemoria() {
  const estado = { clientes: [], usuarios: [], consultas: [], siguienteCliente: 1, siguienteUsuario: 1 };

  const construir = () => ({
    clientes: {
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
        estado.consultas.push({ ...entrada, id: estado.consultas.length + 1 });
      },
      async listarRecientes(limite) {
        return estado.consultas.slice(-limite).reverse();
      },
      async resumen() {
        const exitosas = estado.consultas.filter((c) => c.exito);
        return { total: estado.consultas.length, exitosas: exitosas.length, promedioMs: null, maximoMs: null };
      },
    },
  });

  return {
    estado,
    ...construir(),
    // Simula una transacción: si el trabajo falla, se restaura el estado anterior
    async transaccion(trabajo) {
      const copia = structuredClone({ clientes: estado.clientes, usuarios: estado.usuarios });
      const contadores = { c: estado.siguienteCliente, u: estado.siguienteUsuario };
      try {
        return await trabajo(construir());
      } catch (err) {
        estado.clientes = copia.clientes;
        estado.usuarios = copia.usuarios;
        estado.siguienteCliente = contadores.c;
        estado.siguienteUsuario = contadores.u;
        throw err;
      }
    },
  };
}
