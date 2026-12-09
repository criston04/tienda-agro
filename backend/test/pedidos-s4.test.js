import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escenario } from './apoyo/http.js';

/**
 * Sprint 4 (HU007, HU008, HU009; RN04, RN05, RN08, RN03) sobre repositorios en memoria.
 * Hoy fijo: 2026-11-09. Lotes de ejemplo: 1 (pollitos, 16/11, 3.20), 2 (pollitos, 23/11), 3 (pollitos, 30/11, 3.30),
 * 4 (conejos, 19/11, 60 cupos), 5 (conejos, 09/12, 80 cupos, 30.00), 6 (pollitos, fecha pasada), 7 (conejos, CERRADO).
 */
async function preparar(t) {
  const esc = await escenario(t);
  const { pedir } = esc;
  const exito = (r, status = 200) => {
    assert.equal(r.status, status, JSON.stringify(r.cuerpo));
    return r.cuerpo;
  };
  const armar = async (token, lineas) => exito(await pedir('/pedidos', 'POST', { lineas }, token), 201).pedido;
  const accion = (pedido, nombre, token, cuerpo) => pedir(`/pedidos/${pedido.id}/${nombre}`, 'POST', cuerpo, token);
  const confirmado = async (token, lineas) => {
    const pedido = await armar(token, lineas);
    return exito(await accion(pedido, 'confirmar', token)).pedido;
  };
  const lote = (id) => esc.repos.estado.lotes.find(l => l.id === id);
  const existencia = (id) => esc.repos.estado.existencias.find(x => x.id === id);
  const kardex = (id) => esc.repos.estado.movimientos.filter(m => m.idExistencia === id).reduce((s, m) => s + m.cantidad, 0);
  return { ...esc, exito, armar, accion, confirmado, lote, existencia, kardex };
}

test('PS-S4-1: la bandeja filtra por cada uno de los cinco estados y el cliente solo ve los suyos (HU007)', async (t) => {
  const { pedir, cuenta, exito, armar, accion, confirmado } = await preparar(t);
  const admin = await cuenta('ADMIN');
  const vendedor = await cuenta('VENDEDOR');
  const a = await cuenta('CLIENTE');
  const b = await cuenta('CLIENTE');
  const maiz = [{ idProducto: 6, cantidad: 1 }];
  const pendiente = await armar(a.token, [{ idProducto: 1, idLoteAnimal: 1, cantidad: 25 }]);
  const conf = await confirmado(a.token, [{ idProducto: 1, idLoteAnimal: 1, cantidad: 25 }, ...maiz]);
  const despacho = await confirmado(a.token, maiz);
  exito(await accion(despacho, 'despachar', vendedor.token));
  const entregado = await confirmado(a.token, maiz);
  exito(await accion(entregado, 'despachar', vendedor.token));
  exito(await accion(entregado, 'entregar', vendedor.token));
  const cancelado = await armar(a.token, maiz);
  exito(await accion(cancelado, 'cancelar', a.token));
  const deB = await armar(b.token, maiz);

  const esperado = { PENDIENTE: [deB.id, pendiente.id], CONFIRMADO: [conf.id], EN_DESPACHO: [despacho.id],
    ENTREGADO: [entregado.id], CANCELADO: [cancelado.id] };
  for (const [estado, ids] of Object.entries(esperado)) {
    const r = exito(await pedir('/pedidos?estado=' + estado, 'GET', undefined, admin.token));
    assert.deepEqual(r.pedidos.map(p => p.id), ids, estado);
    assert.ok(r.pedidos.every(p => p.estado === estado));
  }
  const conRecojo = exito(await pedir('/pedidos?estado=CONFIRMADO', 'GET', undefined, vendedor.token)).pedidos[0];
  assert.equal(conRecojo.fechaRecojo, '2026-11-16');
  assert.equal(conRecojo.codigo, 'PED-' + String(conf.id).padStart(6, '0'));

  // Un cliente no puede pedir los pedidos de otro: el filtro se ignora y ve solo los suyos.
  const propios = exito(await pedir('/pedidos?cliente=' + b.idCliente, 'GET', undefined, a.token));
  assert.equal(propios.total, 5);
  assert.ok(propios.pedidos.every(p => p.cliente.id === a.idCliente));
  assert.deepEqual(propios.pedidos.map(p => p.id), [cancelado.id, entregado.id, despacho.id, conf.id, pendiente.id]);
  const delB = exito(await pedir('/pedidos?cliente=' + b.idCliente, 'GET', undefined, vendedor.token));
  assert.deepEqual(delB.pedidos.map(p => p.id), [deB.id]);
  const pagina = exito(await pedir('/pedidos?porPagina=2&pagina=2', 'GET', undefined, admin.token));
  assert.deepEqual([pagina.total, pagina.pagina, pagina.porPagina, pagina.pedidos.length], [6, 2, 2, 2]);
  assert.equal(exito(await pedir('/pedidos?desde=2026-11-09&hasta=2026-11-09', 'GET', undefined, admin.token)).total, 6);
  assert.equal(exito(await pedir('/pedidos?desde=2026-11-10', 'GET', undefined, admin.token)).total, 0);

  const malo = await pedir('/pedidos?estado=XYZ&desde=2026-13-01', 'GET', undefined, admin.token);
  assert.equal(malo.status, 400);
  assert.deepEqual(Object.keys(malo.cuerpo.campos).sort(), ['desde', 'estado']);
  assert.equal((await pedir('/pedidos')).status, 401);
});

test('PS-S4-2: despachar y entregar siguen la máquina de estados (RN08)', async (t) => {
  const { pedir, cuenta, exito, accion, confirmado } = await preparar(t);
  const vendedor = await cuenta('VENDEDOR');
  const cliente = await cuenta('CLIENTE');
  const pedido = await confirmado(cliente.token, [{ idProducto: 6, cantidad: 2 }]);
  const entregarAntes = await accion(pedido, 'entregar', vendedor.token);
  assert.equal(entregarAntes.status, 409);
  assert.equal(entregarAntes.cuerpo.mensaje, 'Solo se pueden entregar pedidos en despacho.');
  assert.equal((await accion(pedido, 'despachar', cliente.token)).status, 403);
  const despachado = exito(await accion(pedido, 'despachar', vendedor.token, { observacion: 'Sale en la camioneta' })).pedido;
  assert.equal(despachado.estado, 'EN_DESPACHO');
  assert.equal((await accion(pedido, 'despachar', vendedor.token)).cuerpo.tipo, 'ESTADO_INVALIDO');
  const entregado = exito(await accion(pedido, 'entregar', vendedor.token)).pedido;
  assert.equal(entregado.estado, 'ENTREGADO');
  assert.deepEqual(entregado.historial.map(h => [h.evento, h.estadoAnterior, h.estadoNuevo, h.observacion]), [
    ['CREACION', null, 'PENDIENTE', null],
    ['CAMBIO_ESTADO', 'PENDIENTE', 'CONFIRMADO', null],
    ['CAMBIO_ESTADO', 'CONFIRMADO', 'EN_DESPACHO', 'Sale en la camioneta'],
    ['CAMBIO_ESTADO', 'EN_DESPACHO', 'ENTREGADO', null],
  ]);
  const largo = await accion(pedido, 'entregar', vendedor.token, { observacion: 'x'.repeat(256) });
  assert.equal(largo.status, 400);
  assert.ok(largo.cuerpo.campos.observacion);
  assert.equal((await pedir('/pedidos/999/despachar', 'POST', undefined, vendedor.token)).status, 404);
});

test('PS-S4-3: cancelar un confirmado dentro del plazo devuelve cupos y stock con kárdex (HU008, RN04)', async (t) => {
  const { repos, cuenta, exito, accion, confirmado, lote, existencia, kardex } = await preparar(t);
  const cliente = await cuenta('CLIENTE');
  const pedido = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: 1, cantidad: 100 }, { idProducto: 3, cantidad: 2 }]);
  assert.equal(lote(1).cupoDisponible, 1900);
  assert.equal(existencia(1).cantidad, 58);
  const cancelado = exito(await accion(pedido, 'cancelar', cliente.token, { motivo: '  Cambio de planes  ' })).pedido;
  assert.equal(cancelado.estado, 'CANCELADO');
  assert.equal(lote(1).cupoDisponible, 2000);
  assert.equal(existencia(1).cantidad, 60);
  const devolucion = repos.estado.movimientos.at(-1);
  assert.deepEqual([devolucion.tipo, devolucion.cantidad, devolucion.idPedido, devolucion.idExistencia],
    ['DEVOLUCION', 2, pedido.id, 1]);
  assert.equal(devolucion.motivo, `Cancelación del pedido ${pedido.codigo}`);
  assert.equal(kardex(1), existencia(1).cantidad);
  assert.deepEqual(cancelado.historial.at(-1), { ...cancelado.historial.at(-1),
    evento: 'CAMBIO_ESTADO', estadoAnterior: 'CONFIRMADO', estadoNuevo: 'CANCELADO', observacion: 'Cambio de planes' });
  assert.equal((await accion(pedido, 'cancelar', cliente.token)).cuerpo.tipo, 'ESTADO_INVALIDO');
  assert.equal(lote(1).cupoDisponible, 2000);
});

test('PS-S4-4: pendiente sin efectos, estados finales, permisos y entradas inválidas (HU008)', async (t) => {
  const { repos, pedir, cuenta, exito, armar, accion, confirmado, lote } = await preparar(t);
  const admin = await cuenta('ADMIN');
  const vendedor = await cuenta('VENDEDOR');
  const cliente = await cuenta('CLIENTE');
  const otro = await cuenta('CLIENTE');
  const pendiente = await armar(cliente.token, [{ idProducto: 1, idLoteAnimal: 1, cantidad: 25 }]);
  const movimientos = repos.estado.movimientos.length;
  assert.equal((await accion(pendiente, 'cancelar', vendedor.token)).status, 403);
  assert.equal((await accion(pendiente, 'cancelar', otro.token)).status, 404);
  const largo = await accion(pendiente, 'cancelar', cliente.token, { motivo: 'x'.repeat(256) });
  assert.equal(largo.status, 400);
  assert.ok(largo.cuerpo.campos.motivo);
  const cancelado = exito(await accion(pendiente, 'cancelar', cliente.token)).pedido;
  assert.equal(cancelado.estado, 'CANCELADO');
  assert.equal(repos.estado.movimientos.length, movimientos);
  assert.equal(lote(1).cupoDisponible, 2000);

  const entregado = await confirmado(cliente.token, [{ idProducto: 6, cantidad: 1 }]);
  exito(await accion(entregado, 'despachar', vendedor.token));
  exito(await accion(entregado, 'entregar', vendedor.token));
  const tarde = await accion(entregado, 'cancelar', admin.token);
  assert.equal(tarde.status, 409);
  assert.equal(tarde.cuerpo.mensaje, 'Este pedido ya no se puede cancelar.');
  const id = await pedir('/pedidos/abc/cancelar', 'POST', undefined, cliente.token);
  assert.equal(id.status, 400);
  assert.equal(id.cuerpo.mensaje, 'Identificador de pedido no válido.');
});

test('PS-S4-5: fuera de plazo no se cancela ni cambia nada; un pedido solo de insumos sí se cancela (HU008)', async (t) => {
  const { repos, pedir, cuenta, exito, accion, confirmado, lote } = await preparar(t);
  const admin = await cuenta('ADMIN');
  const cliente = await cuenta('CLIENTE');
  const manana = exito(await pedir('/lotes', 'POST',
    { idProducto: 1, fechaEntrega: '2026-11-10', cupoTotal: 100, precioUnitario: 3.2 }, admin.token), 201).lote;
  const pedido = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: manana.id, cantidad: 25 }]);
  const historial = repos.estado.historial.length;
  const r = await accion(pedido, 'cancelar', cliente.token);
  assert.equal(r.status, 409);
  assert.equal(r.cuerpo.tipo, 'FUERA_DE_PLAZO');
  assert.equal(r.cuerpo.mensaje, 'El plazo para cancelar venció: la cancelación se admite hasta 48 horas antes de la entrega.');
  assert.equal(lote(manana.id).cupoDisponible, 75);
  assert.equal(repos.estado.pedidos.find(p => p.id === pedido.id).estado, 'CONFIRMADO');
  assert.equal(repos.estado.historial.length, historial);

  const insumos = await confirmado(cliente.token, [{ idProducto: 6, cantidad: 3 }]);
  assert.equal(exito(await accion(insumos, 'cancelar', cliente.token)).pedido.estado, 'CANCELADO');
  assert.equal(repos.estado.existencias.find(x => x.id === 4).cantidad, 120);
});

test('PS-S4-6: reprogramar 40 conejos del lote 5 al 4 traslada cupos y conserva el importe (HU009, RN05)', async (t) => {
  const { cuenta, exito, accion, confirmado, lote } = await preparar(t);
  const vendedor = await cuenta('VENDEDOR');
  const cliente = await cuenta('CLIENTE');
  const pedido = await confirmado(cliente.token, [{ idProducto: 2, idLoteAnimal: 5, cantidad: 40 }]);
  const idDetalle = pedido.lineas[0].id;
  const r = exito(await accion(pedido, 'reprogramar', vendedor.token, { idDetalle, idLoteDestino: 4 })).pedido;
  assert.equal(lote(4).cupoDisponible, 20);
  assert.equal(lote(5).cupoDisponible, 80);
  assert.deepEqual([r.estado, r.total, r.fechaRecojo], ['CONFIRMADO', 1200, '2026-11-19']);
  assert.deepEqual([r.lineas[0].idLoteAnimal, r.lineas[0].precioUnitario, r.lineas[0].subtotal], [4, 30, 1200]);
  const ultimo = r.historial.at(-1);
  assert.deepEqual([ultimo.evento, ultimo.estadoAnterior, ultimo.estadoNuevo, ultimo.idLoteOrigen, ultimo.idLoteDestino],
    ['REPROGRAMACION', 'CONFIRMADO', 'CONFIRMADO', 5, 4]);
  // La cancelación posterior devuelve el cupo al lote de destino, no al de origen.
  exito(await accion(pedido, 'cancelar', cliente.token));
  assert.deepEqual([lote(4).cupoDisponible, lote(5).cupoDisponible], [60, 80]);
});

test('PS-S4-7: sin cupo, lote cerrado, vencido, de otro producto o ya usado no reprograman nada (HU009)', async (t) => {
  const { repos, cuenta, exito, armar, accion, confirmado, lote } = await preparar(t);
  const cliente = await cuenta('CLIENTE');
  const otro = await cuenta('CLIENTE');
  const conejos = await confirmado(cliente.token, [{ idProducto: 2, idLoteAnimal: 5, cantidad: 70 }, { idProducto: 6, cantidad: 1 }]);
  const [linea, insumo] = conejos.lineas;
  const antes = structuredClone({ lotes: repos.estado.lotes, lineas: repos.estado.lineas, historial: repos.estado.historial });
  const intento = (idLoteDestino, idDetalle = linea.id, token = cliente.token, pedido = conejos) =>
    accion(pedido, 'reprogramar', token, { idDetalle, idLoteDestino });

  const sinCupo = await intento(4);
  assert.deepEqual([sinCupo.status, sinCupo.cuerpo.tipo, sinCupo.cuerpo.mensaje],
    [409, 'SIN_CUPO', 'El lote de destino no tiene cupo suficiente: quedan 60.']);
  assert.equal((await intento(7)).cuerpo.tipo, 'LOTE_NO_DISPONIBLE');
  assert.equal((await intento(999)).cuerpo.tipo, 'LOTE_NO_DISPONIBLE');
  assert.equal((await intento(2)).cuerpo.tipo, 'LOTE_NO_CORRESPONDE');
  assert.equal((await intento(4, 9999)).status, 404);
  assert.equal((await intento(4, linea.id, otro.token)).status, 404);
  const sinLote = await intento(4, insumo.id);
  assert.deepEqual([sinLote.status, sinLote.cuerpo.campos.idDetalle], [400, 'Elija una línea con reserva de animales.']);
  const mismo = await intento(5);
  assert.deepEqual([mismo.status, mismo.cuerpo.campos.idLoteDestino], [400, 'Elija un lote distinto del actual.']);
  assert.deepEqual(Object.keys((await accion(conejos, 'reprogramar', cliente.token, {})).cuerpo.campos).sort(),
    ['idDetalle', 'idLoteDestino']);
  assert.deepEqual({ lotes: repos.estado.lotes, lineas: repos.estado.lineas, historial: repos.estado.historial }, antes);

  const dosLotes = await confirmado(cliente.token, [{ idProducto: 2, idLoteAnimal: 5, cantidad: 5 }, { idProducto: 2, idLoteAnimal: 4, cantidad: 5 }]);
  assert.equal((await intento(4, dosLotes.lineas[0].id, cliente.token, dosLotes)).cuerpo.tipo, 'LOTE_YA_EN_PEDIDO');
  const pollitos = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: 1, cantidad: 25 }]);
  const vencido = await intento(6, pollitos.lineas[0].id, cliente.token, pollitos);
  assert.deepEqual([vencido.status, vencido.cuerpo.tipo], [409, 'LOTE_VENCIDO']);
  const pendiente = await armar(cliente.token, [{ idProducto: 1, idLoteAnimal: 1, cantidad: 25 }]);
  const noConfirmado = await intento(2, pendiente.lineas[0].id, cliente.token, pendiente);
  assert.deepEqual([noConfirmado.status, noConfirmado.cuerpo.mensaje], [409, 'Solo se pueden reprogramar pedidos confirmados.']);
  assert.equal(lote(1).cupoDisponible, 1975);
  exito(await accion(pollitos, 'reprogramar', cliente.token, { idDetalle: pollitos.lineas[0].id, idLoteDestino: 2 }));
  assert.deepEqual([lote(1).cupoDisponible, lote(2).cupoDisponible], [2000, 1975]);
});

test('PS-S4-8: el precio pactado se conserva al pasar del lote 1 (3.20) al lote 3 (3.30) solo si reprograma el personal (HU009)', async (t) => {
  const { repos, cuenta, exito, accion, confirmado, lote } = await preparar(t);
  const cliente = await cuenta('CLIENTE');
  const vendedor = await cuenta('VENDEDOR');
  const pedido = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: 1, cantidad: 100 }]);
  const cuerpo = { idDetalle: pedido.lineas[0].id, idLoteDestino: 3 };
  // Corrección tras la revisión: el CLIENTE no se queda con un lote más caro al precio del lote barato.
  const antes = structuredClone({ lotes: repos.estado.lotes, lineas: repos.estado.lineas, historial: repos.estado.historial });
  const intento = await accion(pedido, 'reprogramar', cliente.token, cuerpo);
  assert.deepEqual([intento.status, intento.cuerpo.tipo], [409, 'PRECIO_DISTINTO']);
  assert.match(intento.cuerpo.mensaje, /S\/ 3\.30 .* S\/ 3\.20/);
  assert.deepEqual({ lotes: repos.estado.lotes, lineas: repos.estado.lineas, historial: repos.estado.historial }, antes);
  // El personal puede conservar el precio pactado como excepción comercial.
  const r = exito(await accion(pedido, 'reprogramar', vendedor.token, cuerpo)).pedido;
  assert.deepEqual([r.lineas[0].idLoteAnimal, r.lineas[0].precioUnitario, r.total, r.fechaRecojo], [3, 3.2, 320, '2026-11-30']);
  // Hacia un lote más barato el cliente sí reprograma, y conserva su precio pactado (3.30 -> lote de 3.20).
  const caro = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: 3, cantidad: 100 }]);
  const barato = exito(await accion(caro, 'reprogramar', cliente.token, { idDetalle: caro.lineas[0].id, idLoteDestino: 1 })).pedido;
  assert.deepEqual([barato.lineas[0].idLoteAnimal, barato.lineas[0].precioUnitario, barato.total], [1, 3.3, 330]);
  assert.deepEqual([lote(1).cupoDisponible, lote(3).cupoDisponible], [1900, 1400]);
});

test('PS-S4-9: RN03 revalida los insumos ya retirados cuando la nueva fecha de recojo es posterior (HU009)', async (t) => {
  const { repos, pedir, cuenta, exito, accion, confirmado, lote } = await preparar(t);
  // Partida de oxitetraciclina que vence a 25 días de hoy (09/11): vendible si se recoge el 16/11, no el 30/11.
  repos.estado.existencias.push({ id: 16, idProducto: 9, loteFabricante: 'OXI-1225', fechaVencimiento: '2026-12-04',
    cantidad: 10, fechaRegistro: new Date() });
  repos.estado.movimientos.push({ id: repos.estado.movimientos.length + 1, idExistencia: 16, tipo: 'ENTRADA',
    cantidad: 10, idPedido: null, idUsuario: null, fechaHora: new Date() });
  const cliente = await cuenta('CLIENTE');
  const pedido = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: 1, cantidad: 25 }, { idProducto: 9, cantidad: 1 }]);
  assert.equal(repos.estado.existencias.find(x => x.id === 16).cantidad, 9);
  const antes = structuredClone({ lotes: repos.estado.lotes, lineas: repos.estado.lineas, historial: repos.estado.historial });
  // Lo reprograma el personal: el lote 3 cuesta más (3.30) y al CLIENTE se le respondería PRECIO_DISTINTO.
  const vendedor = await cuenta('VENDEDOR');
  const r = await accion(pedido, 'reprogramar', vendedor.token, { idDetalle: pedido.lineas[0].id, idLoteDestino: 3 });
  assert.equal(r.status, 409);
  assert.equal(r.cuerpo.tipo, 'PRODUCTO_POR_VENCER');
  assert.deepEqual(Object.keys(r.cuerpo.campos), ['lineas.1']);
  assert.match(r.cuerpo.campos['lineas.1'], /OXI-1225 .* 04\/12\/2026/);
  assert.deepEqual({ lotes: repos.estado.lotes, lineas: repos.estado.lineas, historial: repos.estado.historial }, antes);
  assert.equal(lote(3).cupoDisponible, 1500);
  // Adelantar la fecha de recojo no necesita revalidar.
  const admin = await cuenta('ADMIN');
  const temprano = exito(await pedir('/lotes', 'POST',
    { idProducto: 1, fechaEntrega: '2026-11-13', cupoTotal: 100, precioUnitario: 3.2 }, admin.token), 201).lote;
  const r2 = exito(await accion(pedido, 'reprogramar', admin.token, { idDetalle: pedido.lineas[0].id, idLoteDestino: temprano.id }));
  assert.deepEqual([r2.pedido.fechaRecojo, lote(temprano.id).cupoDisponible, lote(1).cupoDisponible], ['2026-11-13', 75, 2000]);
});

test('PS-S4-10: reprogramar fuera de plazo se rechaza (HU009, RN05)', async (t) => {
  const { pedir, cuenta, exito, accion, confirmado, lote } = await preparar(t);
  const admin = await cuenta('ADMIN');
  const cliente = await cuenta('CLIENTE');
  const manana = exito(await pedir('/lotes', 'POST',
    { idProducto: 1, fechaEntrega: '2026-11-10', cupoTotal: 100, precioUnitario: 3.2 }, admin.token), 201).lote;
  const pedido = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: manana.id, cantidad: 25 }]);
  const r = await accion(pedido, 'reprogramar', admin.token, { idDetalle: pedido.lineas[0].id, idLoteDestino: 1 });
  assert.deepEqual([r.status, r.cuerpo.tipo], [409, 'FUERA_DE_PLAZO']);
  assert.equal(r.cuerpo.mensaje, 'El plazo para reprogramar venció: se admite hasta 48 horas antes de la entrega.');
  assert.deepEqual([lote(manana.id).cupoDisponible, lote(1).cupoDisponible], [75, 2000]);
});

test('PS-S4-11: dos cancelaciones simultáneas del mismo pedido devuelven el cupo una sola vez (RNF08)', async (t) => {
  const { cuenta, accion, confirmado, lote } = await preparar(t);
  const admin = await cuenta('ADMIN');
  const cliente = await cuenta('CLIENTE');
  const pedido = await confirmado(cliente.token, [{ idProducto: 2, idLoteAnimal: 4, cantidad: 10 }]);
  const rs = await Promise.all([accion(pedido, 'cancelar', cliente.token), accion(pedido, 'cancelar', admin.token)]);
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 409]);
  assert.equal(rs.find(r => r.status === 409).cuerpo.tipo, 'ESTADO_INVALIDO');
  assert.equal(lote(4).cupoDisponible, 60);
});

test('PS-S4-12: fuera de plazo solo el ADMIN cancela, con motivo; vuelven stock y cupos (HU008, RN04)', async (t) => {
  const { repos, pedir, cuenta, exito, accion, confirmado, lote, existencia, kardex } = await preparar(t);
  const admin = await cuenta('ADMIN');
  const cliente = await cuenta('CLIENTE');
  const vendedor = await cuenta('VENDEDOR');
  const manana = exito(await pedir('/lotes', 'POST',
    { idProducto: 1, fechaEntrega: '2026-11-10', cupoTotal: 100, precioUnitario: 3.2 }, admin.token), 201).lote;
  const pedido = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: manana.id, cantidad: 25 }, { idProducto: 6, cantidad: 3 }]);
  assert.deepEqual([lote(manana.id).cupoDisponible, existencia(4).cantidad], [75, 117]);

  const delCliente = await accion(pedido, 'cancelar', cliente.token, { motivo: 'Ya no lo necesito' });
  assert.deepEqual([delCliente.status, delCliente.cuerpo.tipo], [409, 'FUERA_DE_PLAZO']);
  assert.equal((await accion(pedido, 'cancelar', vendedor.token, { motivo: 'x' })).status, 403);
  const sinMotivo = await accion(pedido, 'cancelar', admin.token, {});
  assert.deepEqual([sinMotivo.status, sinMotivo.cuerpo.tipo, Object.keys(sinMotivo.cuerpo.campos)], [400, 'ENTRADA', ['motivo']]);
  assert.deepEqual([lote(manana.id).cupoDisponible, existencia(4).cantidad], [75, 117]);

  const c = exito(await accion(pedido, 'cancelar', admin.token, { motivo: 'El criador no se presentó' })).pedido;
  assert.equal(c.estado, 'CANCELADO');
  assert.deepEqual([lote(manana.id).cupoDisponible, existencia(4).cantidad, kardex(4)], [100, 120, 120]);
  const devolucion = repos.estado.movimientos.filter(m => m.idPedido === pedido.id && m.tipo === 'DEVOLUCION');
  assert.deepEqual(devolucion.map(m => [m.idExistencia, m.cantidad]), [[4, 3]]);
  assert.equal(c.historial.at(-1).observacion, 'El criador no se presentó');

  // Lote cuya fecha ya pasó: el pedido se cancela y el stock vuelve; el cupo también (cuadre de cupos), y el
  // lote vencido sigue sin admitir reservas.
  const otro = await confirmado(cliente.token, [{ idProducto: 1, idLoteAnimal: manana.id, cantidad: 30 }, { idProducto: 6, cantidad: 2 }]);
  repos.estado.lotes.find(l => l.id === manana.id).fechaEntrega = '2026-11-08';
  exito(await accion(otro, 'cancelar', admin.token, { motivo: 'No recogió en la fecha' }));
  assert.deepEqual([lote(manana.id).cupoDisponible, existencia(4).cantidad, kardex(4)], [100, 120, 120]);
  assert.equal((await repos.lotes.buscarPorId(manana.id)).vigente, false);
});
