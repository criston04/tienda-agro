// Configuración central. Todo lo sensible o variable viene del entorno, nunca del código
// (factor III "Configuración" de The Twelve-Factor App).
// Node.js >= 20.12 carga el archivo .env sin librerías externas.
try {
  process.loadEnvFile();
} catch {
  // Sin archivo .env: se usan las variables definidas en el sistema o en el servicio de despliegue.
}

const numero = (valor, porDefecto) => {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : porDefecto;
};

const entero = (valor, porDefecto) => {
  const n = numero(valor, porDefecto);
  return Number.isSafeInteger(n) ? n : porDefecto;
};

export const config = {
  puerto: numero(process.env.PORT, 4000),
  // Interfaz de escucha. Por omisión solo el bucle local: detrás de Apache la API no se publica en la red.
  host: process.env.HOST?.trim() || '127.0.0.1',
  origenFrontend: process.env.FRONTEND_ORIGIN || 'http://localhost:3000',

  jsonPe: {
    baseUrl: process.env.APIPERU_BASE_URL || 'https://api.json.pe/api',
    token: process.env.APIPERU_TOKEN || '',
    // RNF02: respuesta promedio inferior a 2,5 s; la consulta externa no puede exceder ese presupuesto.
    timeoutMs: numero(process.env.APIPERU_TIMEOUT_MS, 2500),
    cacheMinutos: numero(process.env.APIPERU_CACHE_MINUTOS, 10),
  },

  jwt: {
    secreto: process.env.JWT_SECRET || '',
    expiraEn: process.env.JWT_EXPIRES_IN || '8h',
  },

  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: numero(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'tienda_agro',
  },

  limites: {
    consultasAnonimasPorMinuto: numero(process.env.LIMITE_CONSULTAS_ANONIMAS, 10),
    consultasPersonalPorMinuto: numero(process.env.LIMITE_CONSULTAS_PERSONAL, 60),
    loginPorMinuto: numero(process.env.LIMITE_LOGIN, 10),
  },

  diasVigenciaVerificacion: numero(process.env.DIAS_VIGENCIA_VERIFICACION, 30),
  negocio: {
    diasMinimosVencimiento: entero(process.env.DIAS_MINIMOS_VENCIMIENTO, 15),
    catalogoPorPagina: entero(process.env.CATALOGO_POR_PAGINA, 12),
    maxLineasPedido: entero(process.env.MAX_LINEAS_PEDIDO, 20),
    // RN04, RN05: valor propuesto, por confirmar con la tienda.
    horasPlazoCambios: entero(process.env.HORAS_PLAZO_CAMBIOS, 48),
  },
};
