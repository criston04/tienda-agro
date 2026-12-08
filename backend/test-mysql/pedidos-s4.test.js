import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cuadres, levantarApi } from './entorno.js';

/**
 * T12 del Sprint 4 contra MySQL 8.4 real (HU007, HU008, HU009; RN03, RN04, RN05, RN08; RNF08).
 * Los datos de ejemplo usan fechas relativas a CURRENT_DATE: lote 1 (+7), 2 (+14), 3 (+21), 4 (+10, 60 cupos),
 * 5 (+30, 80 cupos), 6 (-3), 7 (CERRADO). El plazo de 48 h lo mide NOW() de MySQL.
 */
let entorno, llamar, token, pool, cliente;
const bien = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const pedir = (method, ruta, body) => llamar(method, ruta, body, token);
const pedido = async (lineas) => bien(await pedir('POST', '/pedidos', { idCliente: cliente, lineas }), 201).pedido;
const accion = (p, nombre, body) => pedir('POST', `/pedidos/${p.id}/${nombre}`, body);
const confirmado = async (lineas) => bien(await accion(await pedido(lineas), 'confirmar')).pedido;
const fila = async (sql, args = []) => (await pool.query(sql, args))[0][0];
const numero = async (sql, args = []) => Number(Object.values(await fila(sql, args))[0]);
const cupo = (id) => numero('SELECT cupo_disponible FROM lote_animal WHERE id_lote_animal = ?', [id]);
const stock = (id) => numero('SELECT cantidad FROM existencia WHERE id_existencia = ?', [id]);
const fechaRelativa = async (dias) => (await fila(`SELECT DATE_FORMAT(CURRENT_DATE + INTERVAL ${Number(dias)} DAY, '%Y-%m-%d') f`)).f;
const sinDescuadres = async () => assert.deepEqual(await cuadres(pool), { kardex: [], cupos: [] });
const nuevoLote = async (idProducto, dias, cupoTotal) => bien(await pedir('POST', '/lotes',
  { idProducto, fechaEntrega: await fechaRelativa(dias), cupoTotal, precioUnitario: idProducto === 1 ? 3.2 : 28 }), 201).lote;

before(async () => {
  entorno = await levantarApi();
  ({ llamar, token, pool } = entorno);
  cliente = bien(await pedir('POST', '/clientes', { tipoDocumento: 'DNI', numeroDocumento: '12345678',
    direccion: 'Caserío de prueba sin datos reales', rubroPecuario: 'AVICULTURA' }), 201).cliente.id;
});
after(async () => { await entorno?.cerrar(); });

test('PI-S4-1: cancelar un confirmado devuelve cupos y stock con DEVOLUCION y los cuadres se conservan (HU008, RN04)', async () => {
  const p = await confirmado([{ idProducto: 1, idLoteAnimal: 1, cantidad: 100 }, { idProducto: 3, cantidad: 2 }, { idProducto: 9, cantidad: 20 }]);
  // Con recojo a +7 días, la partida 8 (vence a +20) no es vendible: FEFO toma las 20 de la partida 9.
  assert.deepEqual([await cupo(1), await stock(1), await stock(8), await stock(9)], [1900, 58, 15, 30]);
  const c = bien(await accion(p, 'cancelar', { motivo: 'El cliente ya no criará este mes' })).pedido;
  assert.equal(c.estado, 'CANCELADO');
  assert.deepEqual([await cupo(1), await stock(1), await stock(8), await stock(9)], [2000, 60, 15, 50]);
  const [devoluciones] = await pool.query(
    "SELECT id_existencia, cantidad, motivo FROM movimiento_inventario WHERE id_pedido = ? AND tipo = 'DEVOLUCION' ORDER BY id_existencia", [p.id]);
  assert.deepEqual(devoluciones.map(d => [d.id_existencia, d.cantidad]), [[1, 2], [9, 20]]);
  assert.ok(devoluciones.every(d => d.motivo === `Cancelación del pedido ${p.codigo}`));
  assert.deepEqual([c.historial.at(-1).estadoAnterior, c.historial.at(-1).estadoNuevo, c.historial.at(-1).observacion],
    ['CONFIRMADO', 'CANCELADO', 'El cliente ya no criará este mes']);
  await sinDescuadres();

  const pendiente = await pedido([{ idProducto: 6, cantidad: 1 }]);
  const movimientos = await numero('SELECT COUNT(*) FROM movimiento_inventario');
  assert.equal(bien(await accion(pendiente, 'cancelar')).pedido.estado, 'CANCELADO');
  assert.equal(await numero('SELECT COUNT(*) FROM movimiento_inventario'), movimientos);
});

test('PI-S4-2: transiciones inválidas se rechazan y el listado filtra por estado con LIMIT real (RN08, HU007)', async () => {
  const p = await confirmado([{ idProducto: 6, cantidad: 1 }]);
  assert.equal((await accion(p, 'entregar')).data.tipo, 'ESTADO_INVALIDO');
  assert.equal(bien(await accion(p, 'despachar', { observacion: 'Sale en la mañana' })).pedido.estado, 'EN_DESPACHO');
  assert.equal((await accion(p, 'despachar')).data.tipo, 'ESTADO_INVALIDO');
  assert.equal((await accion(p, 'cancelar')).data.mensaje, 'Este pedido ya no se puede cancelar.');
  assert.equal((await accion(p, 'reprogramar', { idDetalle: 1, idLoteDestino: 2 })).data.tipo, 'ESTADO_INVALIDO');
  assert.equal(bien(await accion(p, 'entregar')).pedido.estado, 'ENTREGADO');
  assert.equal((await accion(p, 'cancelar')).status, 409);
  // El CHECK de la base también rechaza registrar un salto imposible (ENTREGADO -> CANCELADO).
  await assert.rejects(pool.query(
    "INSERT INTO historial_pedido (id_pedido, evento, estado_anterior, estado_nuevo, id_usuario) VALUES (?, 'CAMBIO_ESTADO', 'ENTREGADO', 'CANCELADO', ?)",
    [p.id, entorno.adminId]), e => e.errno === 3819);

  const hoy = await fechaRelativa(0);
  const entregados = bien(await pedir('GET', `/pedidos?estado=ENTREGADO&cliente=${cliente}&desde=${hoy}&hasta=${hoy}`));
  assert.deepEqual(entregados.pedidos.map(x => [x.id, x.estado, x.cliente.id]), [[p.id, 'ENTREGADO', cliente]]);
  const todos = bien(await pedir('GET', '/pedidos?porPagina=1&pagina=2'));
  assert.equal(todos.pedidos.length, 1);
  assert.ok(todos.total >= 3);
  assert.equal(bien(await pedir('GET', `/pedidos?desde=${await fechaRelativa(1)}`)).total, 0);
  const conRecojo = bien(await pedir('GET', '/pedidos?estado=CANCELADO')).pedidos.find(x => x.fechaRecojo);
  assert.equal(conRecojo.fechaRecojo, await fechaRelativa(7));
});

test('PI-S4-3: dos operaciones simultáneas sobre el mismo pedido: exactamente una gana (RNF08)', async () => {
  const p = await confirmado([{ idProducto: 2, idLoteAnimal: 4, cantidad: 10 }, { idProducto: 7, cantidad: 2 }]);
  const rs = await Promise.all([accion(p, 'cancelar'), accion(p, 'cancelar')]);
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 409], JSON.stringify(rs.map(r => r.data)));
  assert.equal(rs.find(r => r.status === 409).data.tipo, 'ESTADO_INVALIDO');
  assert.equal(await cupo(4), 60);
  assert.equal(await numero("SELECT COUNT(*) FROM movimiento_inventario WHERE id_pedido = ? AND tipo = 'DEVOLUCION'", [p.id]), 1);

  const q = await confirmado([{ idProducto: 2, idLoteAnimal: 4, cantidad: 10 }, { idProducto: 7, cantidad: 2 }]);
  const carrera = await Promise.all([accion(q, 'cancelar'), accion(q, 'despachar')]);
  assert.deepEqual(carrera.map(r => r.status).sort(), [200, 409], JSON.stringify(carrera.map(r => r.data)));
  const estado = (await fila('SELECT estado FROM pedido WHERE id_pedido = ?', [q.id])).estado;
  assert.equal(await cupo(4), estado === 'CANCELADO' ? 60 : 50);
  assert.equal(await numero("SELECT COUNT(*) FROM historial_pedido WHERE id_pedido = ? AND estado_anterior = 'CONFIRMADO'", [q.id]), 1);
  await sinDescuadres();
});

test('PI-S4-4: el plazo de 48 h lo mide NOW() de MySQL: lote de mañana fuera, lote a 3 días dentro (RN04, RN05)', async () => {
  const manana = await nuevoLote(1, 1, 100);
  const p = await confirmado([{ idProducto: 1, idLoteAnimal: manana.id, cantidad: 25 }]);
  const historial = await numero('SELECT COUNT(*) FROM historial_pedido');
  // El token de esta suite es ADMIN: fuera de plazo solo puede cancelar con motivo (corrección tras la revisión);
  // sin motivo recibe 400 y nada cambia. FUERA_DE_PLAZO para el CLIENTE se prueba en correcciones.test.js (PI-S4-9).
  const c = await accion(p, 'cancelar');
  assert.deepEqual([c.status, c.data.tipo, Object.keys(c.data.campos ?? {})], [400, 'ENTRADA', ['motivo']], JSON.stringify(c.data));
  const r = await accion(p, 'reprogramar', { idDetalle: p.lineas[0].id, idLoteDestino: 1 });
  assert.deepEqual([r.status, r.data.tipo], [409, 'FUERA_DE_PLAZO']);
  assert.deepEqual([await cupo(manana.id), await cupo(1), await numero('SELECT COUNT(*) FROM historial_pedido')], [75, 2000, historial]);
  assert.equal((await fila('SELECT estado FROM pedido WHERE id_pedido = ?', [p.id])).estado, 'CONFIRMADO');

  const enTresDias = await nuevoLote(1, 3, 100);
  const dentro = await confirmado([{ idProducto: 1, idLoteAnimal: enTresDias.id, cantidad: 25 }]);
  assert.equal(bien(await accion(dentro, 'cancelar')).pedido.estado, 'CANCELADO');
  assert.equal(await cupo(enTresDias.id), 100);
  await sinDescuadres();
});

test('PI-S4-5: reprogramación con cupo, sin cupo y destinos no válidos (HU009, RN05)', async () => {
  const p = await confirmado([{ idProducto: 1, idLoteAnimal: 1, cantidad: 100 }]);
  const r = bien(await accion(p, 'reprogramar', { idDetalle: p.lineas[0].id, idLoteDestino: 3 })).pedido;
  assert.deepEqual([r.lineas[0].idLoteAnimal, r.lineas[0].precioUnitario, r.total, r.fechaRecojo],
    [3, 3.2, 320, await fechaRelativa(21)]);
  assert.deepEqual([await cupo(1), await cupo(3)], [2000, 1400]);
  const h = await fila("SELECT id_lote_origen o, id_lote_destino d FROM historial_pedido WHERE id_pedido = ? AND evento = 'REPROGRAMACION'", [p.id]);
  assert.deepEqual([h.o, h.d], [1, 3]);

  const conejos = await confirmado([{ idProducto: 2, idLoteAnimal: 5, cantidad: 70 }, { idProducto: 2, idLoteAnimal: 4, cantidad: 1 }]);
  const linea = conejos.lineas.find(l => l.idLoteAnimal === 5).id;
  const intento = async (idLoteDestino, idDetalle = linea, q = conejos) =>
    (await accion(q, 'reprogramar', { idDetalle, idLoteDestino })).data.tipo;
  const antes = [await cupo(4), await cupo(5)];
  assert.equal(await intento(4), 'LOTE_YA_EN_PEDIDO');
  assert.equal(await intento(7), 'LOTE_NO_DISPONIBLE');
  assert.equal(await intento(2), 'LOTE_NO_CORRESPONDE');
  assert.equal(await intento(6, p.lineas[0].id, p), 'LOTE_VENCIDO');
  assert.deepEqual([await cupo(4), await cupo(5)], antes);
  bien(await accion(conejos, 'cancelar'));
  const solo = await confirmado([{ idProducto: 2, idLoteAnimal: 5, cantidad: 70 }]);
  const sinCupo = await accion(solo, 'reprogramar', { idDetalle: solo.lineas[0].id, idLoteDestino: 4 });
  assert.deepEqual([sinCupo.status, sinCupo.data.mensaje], [409, 'El lote de destino no tiene cupo suficiente: quedan 60.']);
  assert.deepEqual([await cupo(4), await cupo(5)], [60, 10]);
  await sinDescuadres();
});

test('PI-S4-6: dos reprogramaciones simultáneas al mismo lote: una pasa y la otra recibe SIN_CUPO (RNF08)', async () => {
  const destino = await nuevoLote(2, 12, 60);
  const origen = await nuevoLote(2, 25, 80);
  const ps = [await confirmado([{ idProducto: 2, idLoteAnimal: origen.id, cantidad: 40 }]),
    await confirmado([{ idProducto: 2, idLoteAnimal: origen.id, cantidad: 40 }])];
  const rs = await Promise.all(ps.map(p => accion(p, 'reprogramar', { idDetalle: p.lineas[0].id, idLoteDestino: destino.id })));
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 409], JSON.stringify(rs.map(r => r.data)));
  assert.equal(rs.find(r => r.status === 409).data.tipo, 'SIN_CUPO');
  assert.deepEqual([await cupo(destino.id), await cupo(origen.id)], [20, 40]);
  await sinDescuadres();
});

test('PI-S4-7: RN03 (14.2) revalida contra MySQL los insumos ya retirados al posponer el recojo (HU009)', async () => {
  await pool.query("INSERT INTO existencia (id_producto, lote_fabricante, fecha_vencimiento, cantidad) VALUES (9, 'OXI-PRUEBA', CURRENT_DATE + INTERVAL 25 DAY, 10)");
  const { id } = await fila("SELECT id_existencia id FROM existencia WHERE lote_fabricante = 'OXI-PRUEBA'");
  await pool.query("INSERT INTO movimiento_inventario (id_existencia, tipo, cantidad, motivo) VALUES (?, 'ENTRADA', 10, 'Partida de prueba')", [id]);
  // Con recojo a +7 días la partida (+25) es vendible (>= +22); con el lote 3 (+21) exigiría +36.
  const p = await confirmado([{ idProducto: 1, idLoteAnimal: 1, cantidad: 25 }, { idProducto: 9, cantidad: 1 }]);
  assert.equal(await stock(id), 9);
  const antes = await pool.query('SELECT id_lote_animal, cupo_disponible FROM lote_animal ORDER BY 1');
  const historial = await numero('SELECT COUNT(*) FROM historial_pedido WHERE id_pedido = ?', [p.id]);
  const r = await accion(p, 'reprogramar', { idDetalle: p.lineas[0].id, idLoteDestino: 3 });
  assert.deepEqual([r.status, r.data.tipo, Object.keys(r.data.campos ?? {})], [409, 'PRODUCTO_POR_VENCER', ['lineas.1']], JSON.stringify(r.data));
  assert.deepEqual((await pool.query('SELECT id_lote_animal, cupo_disponible FROM lote_animal ORDER BY 1'))[0], antes[0]);
  assert.equal((await fila('SELECT id_lote_animal l FROM detalle_pedido WHERE id_detalle_pedido = ?', [p.lineas[0].id])).l, 1);
  assert.equal(await numero('SELECT COUNT(*) FROM historial_pedido WHERE id_pedido = ?', [p.id]), historial);
  // Adelantar el recojo (+5) no exige revalidar.
  const temprano = await nuevoLote(1, 5, 100);
  assert.equal(bien(await accion(p, 'reprogramar', { idDetalle: p.lineas[0].id, idLoteDestino: temprano.id })).pedido.fechaRecojo,
    await fechaRelativa(5));
  await sinDescuadres();
});
