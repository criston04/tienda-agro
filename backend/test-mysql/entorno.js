import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { crearPool } from '../src/repository/db.js';
import { crearRepositorios } from '../src/repository/index.js';
import { crearApp } from '../src/app.js';
import { levantar } from '../test/apoyo.js';
import { crearMockJsonPe } from '../test/mock/mock-json-pe.js';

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

// Base recién creada + json.pe simulado + API real sobre MySQL, con un ADMIN de prueba (sin datos reales).
export async function levantarApi({ negocio = { maxLineasPedido: 20 } } = {}) {
  const pool = await prepararBase();
  const mock = await levantar(crearMockJsonPe({demoraMs:1000}).servidor);
  const repos = crearRepositorios(pool);
  const adminId = await repos.usuarios.crear({nombre:'Administrador de prueba',email:'admin@prueba.invalid',
    passwordHash:await bcrypt.hash('Pruebas2026',4),rol:'ADMIN'});
  const config = {origenFrontend:'http://localhost:3000',jsonPe:{baseUrl:mock.url+'/api',token:'token-de-prueba',timeoutMs:300,cacheMinutos:10},
    jwt:{secreto:'secreto-exclusivo-de-pruebas-mysql-2026',expiraEn:'1h'},limites:{consultasAnonimasPorMinuto:100,consultasPersonalPorMinuto:100,loginPorMinuto:100},
    diasVigenciaVerificacion:30,negocio};
  const api = await levantar(createServer(crearApp({config,repos,rondasBcrypt:4})));
  const llamar = async (method, ruta, body, token) => {
    const r = await fetch(api.url + '/api' + ruta, {method,
      headers: {'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {})},
      body: body === undefined ? undefined : JSON.stringify(body)});
    return {status:r.status, data: await r.json()};
  };
  const {token} = (await llamar('POST','/auth/login',{email:'admin@prueba.invalid',password:'Pruebas2026'})).data;
  const cerrar = async () => { await api.cerrar(); await mock.cerrar(); await pool.end(); };
  return {pool, api, mock, repos, adminId, token, llamar, cerrar};
}

// Cuadres de integridad (RNF08): filas que NO cuadran; ambas listas deben quedar vacías.
//  - kárdex: SUM(movimientos) de cada existencia = su saldo.
//  - cupos: cupo_total - cupo_disponible = reservas de pedidos confirmados, en despacho o entregados.
export async function cuadres(pool) {
  const [kardex] = await pool.query(
    `SELECT e.id_existencia, e.cantidad, COALESCE(SUM(m.cantidad), 0) AS kardex
       FROM existencia e LEFT JOIN movimiento_inventario m ON m.id_existencia = e.id_existencia
      GROUP BY e.id_existencia, e.cantidad HAVING e.cantidad <> kardex`);
  const [cupos] = await pool.query(
    `SELECT l.id_lote_animal, l.cupo_total - l.cupo_disponible AS reservado,
            COALESCE(SUM(CASE WHEN p.estado IN ('CONFIRMADO','EN_DESPACHO','ENTREGADO') THEN d.cantidad END), 0) AS reservas
       FROM lote_animal l
       LEFT JOIN detalle_pedido d ON d.id_lote_animal = l.id_lote_animal
       LEFT JOIN pedido p ON p.id_pedido = d.id_pedido
      GROUP BY l.id_lote_animal, l.cupo_total, l.cupo_disponible HAVING reservado <> reservas`);
  return {kardex, cupos};
}
