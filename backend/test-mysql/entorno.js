import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { crearPool } from '../src/repository/db.js';

// No importa config/env.js ni carga .env: esta suite nunca usa la base normal.
export async function prepararBase() {
  const database = process.env.DB_NAME_PRUEBA || 'tienda_agro_prueba_t12';
  if (!/^tienda_agro_prueba_[a-z0-9_]+$/.test(database) || database === process.env.DB_NAME) {
    throw new Error('DB_NAME_PRUEBA debe comenzar por tienda_agro_prueba_ y diferir de DB_NAME.');
  }
  const config = {host: '127.0.0.1', port: Number(process.env.DB_PORT_PRUEBA || 3307),
    user: process.env.DB_USER_PRUEBA || 'root', password: process.env.DB_PASSWORD_PRUEBA || '', database};
  if (config.port === 3306 && process.env.CONFIRMAR_MYSQL_PRUEBA !== 'SI') {
    throw new Error('Puerto normal 3306: defina CONFIRMAR_MYSQL_PRUEBA=SI solo para una instancia de pruebas.');
  }
  const conexion = await mysql.createConnection({...config, database: undefined, multipleStatements: true});
  try {
    await conexion.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_spanish_ci`);
    await conexion.query(`USE \`${database}\``);
    await conexion.query("SET time_zone = '-05:00'");
    const [tablas] = await conexion.query('SHOW TABLES');
    await conexion.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const fila of tablas) {
      const tabla = Object.values(fila)[0];
      if (!/^[a-z_]+$/.test(tabla)) throw new Error('Nombre de tabla inesperado');
      await conexion.query(`DROP TABLE \`${tabla}\``);
    }
    await conexion.query('SET FOREIGN_KEY_CHECKS = 1');
    const schema = (await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'))
      .replace(/CREATE DATABASE IF NOT EXISTS tienda_agro\s+CHARACTER SET utf8mb4 COLLATE utf8mb4_spanish_ci;/i, '')
      .replace(/^USE tienda_agro;\s*$/mi, '');
    // El schema canónico no crea ni selecciona bases. Evita ejecutar un USE de otra BD.
    const limpio = schema.replace(/^\s*--.*$/gm, '');
    if (/\b(?:USE|CREATE\s+DATABASE|DROP\s+DATABASE)\s/i.test(limpio)) throw new Error('schema.sql debe ser independiente de base');
    await conexion.query(schema);
    await conexion.query(await readFile(new URL('../database/datos_ejemplo.sql', import.meta.url), 'utf8'));
  } finally { await conexion.end(); }
  return crearPool(config);
}
