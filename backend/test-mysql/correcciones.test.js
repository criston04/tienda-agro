import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { cuadres, levantarApi } from './entorno.js';
import { crearRepositorios } from '../src/repository/index.js';
import { crearProductoService } from '../src/service/ProductoService.js';

/**
 * Correcciones tras la revisión de los sprints 4 y 5, contra MySQL 8.4 real (RNF08, RN04, RF05).
 * La concurrencia entre pedidos distintos solo se puede probar aquí: la transacción en memoria serializa todo.
 */
let entorno, llamar, token, pool, cliente, tokenCliente;
const bien = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const pedir = (method, ruta, body) => llamar(method, ruta, body, token);
const accion = (p, nombre, body) => pedir('POST', `/pedidos/${p.id}/${nombre}`, body);
const confirmado = async (lineas) => {
  const p = bien(await pedir('POST', '/pedidos', { idCliente: cliente, lineas }), 201).pedido;
  return bien(await accion(p, 'confirmar')).pedido;
};
const fila = async (sql, args = []) => (await pool.query(sql, args))[0][0];
const numero = async (sql, args = []) => Number(Object.values(await fila(sql, args))[0]);
const sinDescuadres = async () => assert.deepEqual(await cuadres(pool), { kardex: [], cupos: [] });

before(async () => {
  entorno = await levantarApi();
  ({ llamar, token, pool } = entorno);
  cliente = bien(await pedir('POST', '/clientes', { tipoDocumento: 'DNI', numeroDocumento: '12345678',
    direccion: 'Caserío de prueba sin datos reales', rubroPecuario: 'AVICULTURA' }), 201).cliente.id;
  // Cuenta CLIENTE de prueba ligada a ese cliente (sin datos reales).
  const idUsuario = await entorno.repos.usuarios.crear({ nombre: 'Cliente de prueba', email: 'cliente@prueba.invalid',
    passwordHash: await bcrypt.hash('Pruebas2026', 4), rol: 'CLIENTE' });
  await pool.query('UPDATE cliente SET id_usuario = ? WHERE id_cliente = ?', [idUsuario, cliente]);
  tokenCliente = bien(await llamar('POST', '/auth/login', { email: 'cliente@prueba.invalid', password: 'Pruebas2026' })).token;
});
after(async () => { await entorno?.cerrar(); });

test('PI-S4-8: cancelaciones simultáneas de pedidos DISTINTOS con el mismo insumo no chocan (RNF08, RN04)', async () => {
  bien(await pedir('POST', '/inventario/entradas', { idProducto: 6, cantidad: 500 }), 201);
  const conteo = {};
  for (let ronda = 0; ronda < 20; ronda++) {
    const a = await confirmado([{ idProducto: 6, cantidad: 1 }]);
    const b = await confirmado([{ idProducto: 6, cantidad: 1 }]);
    const rs = await Promise.all([accion(a, 'cancelar'), accion(b, 'cancelar')]);
    for (const r of rs) {
      const clave = `${r.status} ${r.data.tipo ?? r.data.pedido?.estado}`;
      conteo[clave] = (conteo[clave] ?? 0) + 1;
    }
  }
  assert.deepEqual(conteo, { '200 CANCELADO': 40 });
  assert.equal(await numero("SELECT COUNT(*) FROM movimiento_inventario WHERE tipo = 'DEVOLUCION'"), 40);
  await sinDescuadres();
});

test('PI-S4-9: fuera de plazo solo el ADMIN cancela, con motivo; stock con DEVOLUCION y cupos vuelven (HU008, RN04)', async () => {
  const fecha = (await fila("SELECT DATE_FORMAT(CURRENT_DATE + INTERVAL 1 DAY, '%Y-%m-%d') f")).f;
  const manana = bien(await pedir('POST', '/lotes', { idProducto: 1, fechaEntrega: fecha, cupoTotal: 500, precioUnitario: 3.2 }), 201).lote;
  const p = await confirmado([{ idProducto: 1, idLoteAnimal: manana.id, cantidad: 25 }, { idProducto: 3, cantidad: 1 }]);
  const delCliente = await llamar('POST', `/pedidos/${p.id}/cancelar`, { motivo: 'Ya no lo necesito' }, tokenCliente);
  assert.deepEqual([delCliente.status, delCliente.data.tipo], [409, 'FUERA_DE_PLAZO'], JSON.stringify(delCliente.data));
  const sinMotivo = await accion(p, 'cancelar', {});
  assert.deepEqual([sinMotivo.status, sinMotivo.data.tipo, Object.keys(sinMotivo.data.campos ?? {})], [400, 'ENTRADA', ['motivo']]);
  const c = bien(await accion(p, 'cancelar', { motivo: 'No se presentó' })).pedido;
  assert.equal(c.estado, 'CANCELADO');
  assert.equal(await numero('SELECT cupo_disponible FROM lote_animal WHERE id_lote_animal = ?', [manana.id]), 500);
  const [dev] = await pool.query("SELECT id_existencia, cantidad FROM movimiento_inventario WHERE id_pedido = ? AND tipo = 'DEVOLUCION'", [p.id]);
  assert.equal(dev.reduce((s, d) => s + d.cantidad, 0), 1);
  await sinDescuadres();

  // El lote ya pasó: el pedido se cancela igual y los cuadres se conservan.
  const q = await confirmado([{ idProducto: 1, idLoteAnimal: manana.id, cantidad: 30 }]);
  await pool.query('UPDATE lote_animal SET fecha_entrega = CURRENT_DATE - INTERVAL 1 DAY WHERE id_lote_animal = ?', [manana.id]);
  assert.equal(bien(await accion(q, 'cancelar', { motivo: 'No recogió en la fecha' })).pedido.estado, 'CANCELADO');
  assert.equal(await numero('SELECT cupo_disponible FROM lote_animal WHERE id_lote_animal = ?', [manana.id]), 500);
  await sinDescuadres();
});

test('PI-S5-7: la ficha técnica con atributos que spanish_ci iguala da 400 o 409, nunca 500; «Año» y «Ano» conviven (RF05)', async () => {
  const ancho = await pedir('PUT', '/productos/6/ficha', { fichaTecnica: [{ atributo: 'Peso', valor: '1' }, { atributo: 'Ｐｅｓｏ', valor: '2' }] });
  assert.equal(ancho.status, 400, JSON.stringify(ancho.data));
  const ligadura = await pedir('PUT', '/productos/6/ficha', { fichaTecnica: [{ atributo: 'Perfil', valor: '1' }, { atributo: 'Perﬁl', valor: '2' }] });
  assert.equal(ligadura.status, 400, JSON.stringify(ligadura.data));
  const enie = bien(await pedir('PUT', '/productos/6/ficha', { fichaTecnica: [{ atributo: 'Año', valor: '2026' }, { atributo: 'Ano', valor: 'x' }] }));
  assert.deepEqual(enie.fichaTecnica.map(f => f.atributo), ['Año', 'Ano']);
  // Red de seguridad sin el DTO: el 1062 real de uq_ficha_atributo se traduce a 409 y la ficha anterior se conserva.
  const servicio = crearProductoService({ repos: crearRepositorios(pool) });
  await assert.rejects(servicio.reemplazarFicha(6, { fichaTecnica: [{ atributo: 'Peso', valor: '1' }, { atributo: 'Ｐｅｓｏ', valor: '2' }] }),
    e => e.status === 409 && e.tipo === 'DUPLICADO');
  assert.equal(await numero('SELECT COUNT(*) FROM ficha_tecnica WHERE id_producto = 6'), 2);
});

test('PI-S4-10: el CLIENTE no pasa su reserva a un lote más caro con el precio del barato; el personal sí puede (HU009)', async () => {
  // Datos de ejemplo: lote 1 a S/ 3.20 y lote 3 a S/ 3.30, ambos de pollitos y dentro del plazo.
  const p = await confirmado([{ idProducto: 1, idLoteAnimal: 1, cantidad: 1000 }]);
  const cupos = async () => [await numero('SELECT cupo_disponible FROM lote_animal WHERE id_lote_animal = 1'),
    await numero('SELECT cupo_disponible FROM lote_animal WHERE id_lote_animal = 3')];
  const antes = await cupos();
  const cuerpo = { idDetalle: p.lineas[0].id, idLoteDestino: 3 };
  const r = await llamar('POST', `/pedidos/${p.id}/reprogramar`, cuerpo, tokenCliente);
  assert.deepEqual([r.status, r.data.tipo], [409, 'PRECIO_DISTINTO'], JSON.stringify(r.data));
  assert.deepEqual(await cupos(), antes);
  assert.equal(await numero("SELECT COUNT(*) FROM historial_pedido WHERE id_pedido = ? AND evento = 'REPROGRAMACION'", [p.id]), 0);
  const ok = bien(await accion(p, 'reprogramar', cuerpo)).pedido;
  assert.deepEqual([ok.lineas[0].idLoteAnimal, ok.lineas[0].precioUnitario, ok.total], [3, 3.2, 3200]);
  await sinDescuadres();
});
