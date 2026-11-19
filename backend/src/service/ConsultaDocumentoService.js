import { ErrorAplicacion } from '../middleware/errores.js';
import { validarDocumento } from '../dto/DocumentoDTO.js';

/**
 * ConsultaDocumentoService
 * Consume de forma segura la API Consulta de json.pe (padrones SUNAT y RENIEC).
 *
 *  - El token llega por configuración (variable de entorno), nunca está escrito en el código.
 *  - La entrada se valida localmente antes de gastar una consulta.
 *  - Toda petición tiene tiempo máximo de espera (RNF02: 2 500 ms por defecto).
 *  - La respuesta se verifica contra el contrato antes de usarla (OWASP API10).
 *  - Solo se devuelven los campos que el sistema necesita (Ley N.° 29733).
 *  - Cada intento, exitoso o fallido, queda en la bitácora consulta_api.
 *  - Los resultados se guardan unos minutos en memoria para no pagar dos veces la misma
 *    consulta (el formulario verifica y, segundos después, el registro vuelve a necesitarla).
 *
 * Los seis tipos de error del cliente original se conservan (ENTRADA, CONFIGURACION, HTTP,
 * RED, TIEMPO, CONTRATO). Cada error lleva dos mensajes: uno técnico para la bitácora y uno
 * en lenguaje llano para el usuario (RNF04), además de si permite continuar con registro
 * manual cuando el servicio externo falla (RNF03).
 */

const textoOpcional = (valor) => (typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null);

// Contrato de cada endpoint (documentación oficial de json.pe, especificación OpenAPI 3.0.1)
const CONTRATOS = {
  RUC: {
    endpoint: '/ruc',
    cuerpo: (numero) => ({ ruc: numero }),
    campoClave: 'ruc',
    obligatorios: ['ruc', 'nombre_o_razon_social', 'estado', 'condicion'],
    fuente: 'SUNAT',
    resumir: (d) => ({
      numeroDocumento: d.ruc,
      nombreORazonSocial: d.nombre_o_razon_social.trim(),
      estado: d.estado.trim(),
      condicion: d.condicion.trim(),
      direccion: textoOpcional(d.direccion_completa),
      ubigeo: /^\d{6}$/.test(d.ubigeo_sunat ?? '') ? d.ubigeo_sunat : null,
    }),
  },
  DNI: {
    endpoint: '/dni',
    cuerpo: (numero) => ({ dni: numero }),
    campoClave: 'numero',
    obligatorios: ['numero', 'nombres', 'apellido_paterno', 'apellido_materno', 'nombre_completo'],
    fuente: 'RENIEC',
    // De una persona natural solo se conserva el documento y el nombre (finalidad y proporcionalidad)
    resumir: (d) => ({
      numeroDocumento: d.numero,
      nombreORazonSocial: d.nombre_completo.trim(),
    }),
  },
};

const MENSAJES = {
  configuracion: 'La verificación de documentos no está disponible en este momento. Puede continuar ingresando el nombre manualmente.',
  noEncontrado: (tipo) => `No encontramos ese ${tipo} en ${CONTRATOS[tipo].fuente}. Revise el número e intente de nuevo.`,
  limiteProveedor: 'Se alcanzó el límite de verificaciones del servicio. Intente en unos minutos o continúe ingresando el nombre manualmente.',
  noDisponible: 'El servicio de verificación no responde en este momento. Puede continuar ingresando el nombre manualmente.',
  tiempo: 'La verificación tardó demasiado. Intente de nuevo o continúe ingresando el nombre manualmente.',
  contrato: 'El servicio de verificación respondió de forma inesperada. Puede continuar ingresando el nombre manualmente.',
};

// tipo: tipo de error del cliente; status: código HTTP que verá el navegador
function falla(tipo, status, mensajeUsuario, mensajeTecnico, extra = {}) {
  return new ErrorAplicacion(status, tipo, mensajeUsuario, { mensajeTecnico, permiteRegistroManual: true, ...extra });
}

function interpretarJson(texto) {
  if (texto.trim() === '') return undefined;
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}

function validarContrato(cuerpo, contrato, numero, codigoHttp) {
  const romper = (detalle) => falla('CONTRATO', 502, MENSAJES.contrato, `Respuesta fuera de contrato: ${detalle}`, { codigoHttp });

  if (typeof cuerpo !== 'object' || cuerpo === null || Array.isArray(cuerpo)) throw romper('no es un objeto JSON.');
  if (typeof cuerpo.success !== 'boolean') throw romper('falta "success" o no es booleano.');
  if (typeof cuerpo.message !== 'string') throw romper('falta "message" o no es texto.');
  if (cuerpo.success !== true) throw romper(`success=false con código 200 (${cuerpo.message}).`);
  if (typeof cuerpo.data !== 'object' || cuerpo.data === null || Array.isArray(cuerpo.data)) {
    throw romper('falta "data" o no es un objeto.');
  }
  const faltantes = contrato.obligatorios.filter(
    (campo) => typeof cuerpo.data[campo] !== 'string' || cuerpo.data[campo].trim() === ''
  );
  if (faltantes.length > 0) throw romper(`faltan campos obligatorios en "data": ${faltantes.join(', ')}.`);
  // La respuesta debe corresponder al documento pedido, no a otro
  if (cuerpo.data[contrato.campoClave] !== numero) throw romper('el documento devuelto no coincide con el consultado.');
}

export function crearConsultaDocumentoService({
  baseUrl,
  token,
  timeoutMs = 2500,
  cacheMinutos = 10,
  repoConsultas = null,
  fetchImpl = globalThis.fetch,
  reloj = Date.now,
}) {
  const cache = new Map(); // "RUC:20552103816" -> { expira, resultado }

  async function llamarApi(tipo, numero) {
    if (!token || token.trim() === '') {
      throw falla('CONFIGURACION', 503, MENSAJES.configuracion, 'No está configurada la variable de entorno APIPERU_TOKEN.');
    }
    const contrato = CONTRATOS[tipo];
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), timeoutMs);

    let respuesta;
    let textoCrudo;
    try {
      respuesta = await fetchImpl(`${baseUrl}${contrato.endpoint}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(contrato.cuerpo(numero)),
        signal: controlador.signal,
      });
      textoCrudo = await respuesta.text();
    } catch (err) {
      if (err.name === 'AbortError') {
        throw falla('TIEMPO', 504, MENSAJES.tiempo, `json.pe no respondió en ${timeoutMs} ms.`);
      }
      const causa = err.cause || {};
      const codigo = causa.code || causa.errors?.[0]?.code || causa.message || err.message;
      throw falla('RED', 502, MENSAJES.noDisponible, `No fue posible conectar con json.pe (${codigo}).`);
    } finally {
      clearTimeout(temporizador);
    }

    const cuerpo = interpretarJson(textoCrudo);
    const codigoHttp = respuesta.status;

    if (!respuesta.ok) {
      const mensajeApi = typeof cuerpo?.message === 'string' ? cuerpo.message : '(sin mensaje)';
      const tecnico = `json.pe respondió HTTP ${codigoHttp}: ${mensajeApi}`;
      // json.pe usa 404 tanto para "documento no encontrado" como para credenciales inválidas:
      // se distingue por el mensaje para no decirle al usuario que su documento no existe
      // cuando el problema es nuestro token.
      const esCredencial = codigoHttp === 401 || codigoHttp === 403 || /credencial|token|autoriz/i.test(mensajeApi);
      if (esCredencial) {
        throw falla('CONFIGURACION', 503, MENSAJES.configuracion, `${tecnico} (revisar APIPERU_TOKEN)`, { codigoHttp });
      }
      if (codigoHttp === 404) {
        throw falla('HTTP', 404, MENSAJES.noEncontrado(tipo), tecnico, { codigoHttp, permiteRegistroManual: false });
      }
      if (codigoHttp === 429) {
        throw falla('HTTP', 503, MENSAJES.limiteProveedor, tecnico, { codigoHttp });
      }
      throw falla('HTTP', 502, MENSAJES.noDisponible, tecnico, { codigoHttp });
    }

    if (textoCrudo.trim() === '') {
      throw falla('CONTRATO', 502, MENSAJES.contrato, 'json.pe respondió 200 con el cuerpo vacío.', { codigoHttp });
    }
    if (cuerpo === undefined) {
      throw falla('CONTRATO', 502, MENSAJES.contrato, 'json.pe respondió con un cuerpo que no es JSON válido.', { codigoHttp });
    }
    validarContrato(cuerpo, contrato, numero, codigoHttp);
    return { datos: contrato.resumir(cuerpo.data), codigoHttp };
  }

  async function registrarBitacora(entrada) {
    if (!repoConsultas) return;
    try {
      await repoConsultas.registrar(entrada);
    } catch (err) {
      // La bitácora nunca debe impedir la atención al usuario
      console.error('[bitácora] no se pudo registrar la consulta:', err.message);
    }
  }

  /**
   * Consulta un documento. Devuelve { tipoDocumento, datos, verificadoEn, duracionMs, desdeCache }
   * o lanza ErrorAplicacion con tipo ENTRADA | CONFIGURACION | HTTP | RED | TIEMPO | CONTRATO.
   */
  async function consultar(tipo, entrada, { idUsuario = null, usarCache = true } = {}) {
    const inicio = reloj();
    const endpoint = CONTRATOS[tipo]?.endpoint ?? '(desconocido)';

    try {
      const numero = validarDocumento(tipo, entrada);
      const clave = `${tipo}:${numero}`;
      const guardado = cache.get(clave);
      if (usarCache && guardado && guardado.expira > reloj()) {
        return { ...guardado.resultado, duracionMs: reloj() - inicio, desdeCache: true };
      }

      const { datos, codigoHttp } = await llamarApi(tipo, numero);
      const resultado = { tipoDocumento: tipo, datos, verificadoEn: new Date(reloj()).toISOString() };
      cache.set(clave, { expira: reloj() + cacheMinutos * 60_000, resultado });

      const duracionMs = reloj() - inicio;
      await registrarBitacora({
        idUsuario, endpoint, documento: numero, codigoHttp, exito: true, tipoError: 'NINGUNO', mensaje: 'exito', duracionMs,
      });
      return { ...resultado, duracionMs, desdeCache: false };
    } catch (err) {
      const conocido = err instanceof ErrorAplicacion;
      await registrarBitacora({
        idUsuario,
        endpoint,
        documento: String(entrada ?? '').slice(0, 20),
        codigoHttp: err.codigoHttp ?? null,
        exito: false,
        tipoError: conocido ? err.tipo : 'INESPERADO',
        mensaje: (err.mensajeTecnico ?? err.message ?? '').slice(0, 255),
        duracionMs: reloj() - inicio,
      });
      throw err;
    }
  }

  return { consultar };
}
