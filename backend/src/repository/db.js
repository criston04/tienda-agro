import mysql from 'mysql2/promise';

/**
 * Pool de conexiones a MySQL 8.0. Todas las consultas usan sentencias preparadas
 * (parámetros "?"), nunca concatenación de texto, para evitar inyección SQL.
 */
export function crearPool(configDb) {
  const pool = mysql.createPool({
    ...configDb,
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
    dateStrings: ['DATE'],
    timezone: '-05:00',
  });
  pool.on('connection', (conexion) => conexion.query("SET time_zone = '-05:00'"));
  return pool;
}
