import { ErrorAplicacion } from '../middleware/errores.js';
import { requiereReverificacion } from '../model/Cliente.js';

/**
 * ClienteService: registro (RF01, HU01) y gestión de clientes (RF03).
 *
 * Regla central: los datos oficiales (nombre, estado y condición SUNAT) los obtiene el
 * servidor desde json.pe; nunca se aceptan tal como los envía el navegador (OWASP API10).
 * Si el servicio externo falla por causas ajenas al cliente, se permite el registro manual
 * marcado como origen_datos = 'MANUAL' para reverificarlo después (modo degradado, RNF03).
 */
export function crearClienteService({ repos, consultaService, diasVigencia = 30, reloj = Date.now }) {
  const errorDuplicado = () =>
    new ErrorAplicacion(409, 'DUPLICADO', 'Ya existe un cliente registrado con ese documento.');

  async function obtenerDatosOficiales({ tipoDocumento, numeroDocumento, nombreManual }, idUsuario) {
    try {
      const r = await consultaService.consultar(tipoDocumento, numeroDocumento, { idUsuario });
      return {
        origenDatos: 'API',
        nombreORazonSocial: r.datos.nombreORazonSocial,
        estadoSunat: r.datos.estado ?? null,
        condicionSunat: r.datos.condicion ?? null,
        direccion: r.datos.direccion ?? null,
        ubigeo: r.datos.ubigeo ?? null,
        fechaUltimaVerificacion: new Date(r.verificadoEn),
      };
    } catch (err) {
      if (!(err instanceof ErrorAplicacion) || !err.permiteRegistroManual) throw err;
      if (!nombreManual) {
        throw new ErrorAplicacion(422, 'REQUIERE_REGISTRO_MANUAL', err.message, {
          permiteRegistroManual: true,
          campos: { nombreManual: 'Ingrese el nombre o la razón social tal como figura en el documento.' },
        });
      }
      return {
        origenDatos: 'MANUAL',
        nombreORazonSocial: nombreManual,
        estadoSunat: null,
        condicionSunat: null,
        direccion: null,
        ubigeo: null,
        fechaUltimaVerificacion: null,
      };
    }
  }

  function conEstadoVerificacion(cliente) {
    if (!cliente) return cliente;
    return { ...cliente, requiereReverificacion: requiereReverificacion(cliente, diasVigencia, new Date(reloj())) };
  }

  /**
   * entrada: objeto ya validado por validarRegistroCliente().
   * cuenta:  { email, passwordHash } cuando el propio cliente se registra (HU01); en ese caso
   *          el usuario y el cliente se crean en la misma transacción.
   */
  async function registrar(entrada, { idUsuarioActor = null, cuenta = null } = {}) {
    if (await repos.clientes.buscarPorDocumento(entrada.numeroDocumento)) throw errorDuplicado();
    if (cuenta && (await repos.usuarios.buscarPorEmail(cuenta.email))) {
      throw new ErrorAplicacion(409, 'DUPLICADO', 'Ya existe una cuenta con ese correo electrónico.');
    }

    const oficiales = await obtenerDatosOficiales(entrada, idUsuarioActor);

    // La dirección escrita por el usuario prevalece; si no la escribió, se usa la fiscal (solo RUC)
    const direccion = entrada.direccion ?? oficiales.direccion;
    if (!direccion) {
      throw new ErrorAplicacion(400, 'ENTRADA', 'Revise los datos del formulario.', {
        campos: { direccion: 'Ingrese la dirección del cliente.' },
      });
    }

    try {
      const creado = await repos.transaccion(async (tx) => {
        let idUsuario = null;
        if (cuenta) {
          idUsuario = await tx.usuarios.crear({
            nombre: oficiales.nombreORazonSocial,
            email: cuenta.email,
            passwordHash: cuenta.passwordHash,
            rol: 'CLIENTE',
          });
        }
        const idCliente = await tx.clientes.crear({
          idUsuario,
          tipoDocumento: entrada.tipoDocumento,
          numeroDocumento: entrada.numeroDocumento,
          nombreORazonSocial: oficiales.nombreORazonSocial,
          estadoSunat: oficiales.estadoSunat,
          condicionSunat: oficiales.condicionSunat,
          direccion,
          ubigeo: oficiales.ubigeo,
          telefono: entrada.telefono ?? null,
          rubroPecuario: entrada.rubroPecuario,
          origenDatos: oficiales.origenDatos,
          fechaUltimaVerificacion: oficiales.fechaUltimaVerificacion,
        });
        return tx.clientes.buscarPorId(idCliente);
      });
      return conEstadoVerificacion(creado);
    } catch (err) {
      // Dos registros simultáneos del mismo documento o correo: la restricción UNIQUE decide
      if (err.code === 'ER_DUP_ENTRY') {
        if (/email/i.test(err.sqlMessage ?? '')) {
          throw new ErrorAplicacion(409, 'DUPLICADO', 'Ya existe una cuenta con ese correo electrónico.');
        }
        throw errorDuplicado();
      }
      throw err;
    }
  }

  async function obtener(id) {
    const cliente = await repos.clientes.buscarPorId(id);
    if (!cliente) throw new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe el cliente solicitado.');
    return conEstadoVerificacion(cliente);
  }

  async function listar({ buscar, pagina = 1, porPagina = 20 }) {
    const limite = Math.min(Math.max(Number.parseInt(porPagina, 10) || 20, 1), 100);
    const numPagina = Math.max(Number.parseInt(pagina, 10) || 1, 1);
    const texto = typeof buscar === 'string' && buscar.trim() !== '' ? buscar.trim().slice(0, 100) : null;
    const { clientes, total } = await repos.clientes.listar({
      buscar: texto, limite, desplazamiento: (numPagina - 1) * limite,
    });
    return { clientes: clientes.map(conEstadoVerificacion), total, pagina: numPagina, porPagina: limite };
  }

  async function actualizarContacto(id, cambios) {
    await obtener(id);
    await repos.clientes.actualizarContacto(id, cambios);
    return obtener(id);
  }

  // Vuelve a consultar SUNAT/RENIEC sin usar la caché (vigencia de 30 días o a pedido del vendedor)
  async function reverificar(id, idUsuarioActor) {
    const cliente = await obtener(id);
    const r = await consultaService.consultar(cliente.tipoDocumento, cliente.numeroDocumento, {
      idUsuario: idUsuarioActor, usarCache: false,
    });
    await repos.clientes.actualizarVerificacion(id, {
      nombreORazonSocial: r.datos.nombreORazonSocial,
      estadoSunat: r.datos.estado ?? null,
      condicionSunat: r.datos.condicion ?? null,
      ubigeo: r.datos.ubigeo ?? null,
      fechaUltimaVerificacion: new Date(r.verificadoEn),
    });
    return obtener(id);
  }

  return { registrar, obtener, listar, actualizarContacto, reverificar };
}
