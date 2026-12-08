import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accionesDisponibles, consultaPedidos, describirEvento, detallesError, dentroDelPlazo, etiquetaEstado, filtrosDesdeUrl, limitePedido,
  lotesDestino, rutaPedidos, textoCancelacion, textoLimite,
} from '../lib/pedidos.js';

const confirmado = {
  estado: 'CONFIRMADO',
  lineas: [
    { id: 1, idProducto: 1, idLoteAnimal: 1, fechaEntrega: '2026-11-16', cantidad: 100 },
    { id: 2, idProducto: 3, idLoteAnimal: null, fechaEntrega: null, cantidad: 2 },
  ],
};
const ahora = new Date('2026-11-09T10:00:00-05:00');

test('HU007, RN08: cada estado tiene su etiqueta y la ruta omite filtros vacíos', () => {
  assert.deepEqual(
    ['PENDIENTE', 'CONFIRMADO', 'EN_DESPACHO', 'ENTREGADO', 'CANCELADO'].map(etiquetaEstado),
    ['Pendiente', 'Confirmado', 'En despacho', 'Entregado', 'Cancelado'],
  );
  assert.equal(rutaPedidos(), '/pedidos');
  assert.equal(rutaPedidos({ estado: '', desde: '', hasta: '', pagina: 1 }), '/pedidos');
  assert.equal(rutaPedidos({ estado: 'EN_DESPACHO', desde: '2026-11-01', pagina: 3 }),
    '/pedidos?estado=EN_DESPACHO&desde=2026-11-01&pagina=3');
  assert.equal(rutaPedidos({ id: 7, hasta: '2026-11-30' }), '/pedidos?hasta=2026-11-30');
  assert.equal(consultaPedidos({ id: 7, estado: 'CONFIRMADO', pagina: 2 }), '?id=7&estado=CONFIRMADO&pagina=2');
  assert.equal(consultaPedidos({}), '');
  assert.deepEqual(filtrosDesdeUrl(new URLSearchParams('id=12&estado=CONFIRMADO&pagina=2')),
    { id: '12', idValido: 12, filtros: { estado: 'CONFIRMADO', desde: '', hasta: '', pagina: 2 } });
  assert.deepEqual(filtrosDesdeUrl(new URLSearchParams('id=abc&pagina=-1')),
    { id: 'abc', idValido: null, filtros: { estado: '', desde: '', hasta: '' } });
  assert.equal(filtrosDesdeUrl(new URLSearchParams('')).id, null);
});

test('RN04, RN05: el plazo vence 48 h antes de las 00:00 de Lima del día de entrega', () => {
  assert.equal(dentroDelPlazo('2026-11-12', new Date('2026-11-09T23:59:59-05:00')), true);
  assert.equal(dentroDelPlazo('2026-11-11', new Date('2026-11-09T00:00:00-05:00')), true);
  assert.equal(dentroDelPlazo('2026-11-11', new Date('2026-11-09T00:00:01-05:00')), false);
  assert.equal(dentroDelPlazo('no-es-fecha', ahora), false);
  assert.equal(limitePedido(confirmado).toISOString(), '2026-11-14T05:00:00.000Z');
  assert.equal(limitePedido({ lineas: [confirmado.lineas[1]] }), null);
  assert.equal(textoLimite(limitePedido(confirmado)), '14/11/2026 a las 00:00');
  assert.equal(textoLimite(null), '—');
});

test('HU008, HU009, RN08: acciones según rol y estado; el vendedor no cancela', () => {
  assert.deepEqual(accionesDisponibles(confirmado, 'CLIENTE', ahora),
    { cancelar: true, reprogramar: true, despachar: false, entregar: false, fueraDePlazo: false });
  assert.deepEqual(accionesDisponibles(confirmado, 'VENDEDOR', ahora),
    { cancelar: false, reprogramar: true, despachar: true, entregar: false, fueraDePlazo: false });
  assert.deepEqual(accionesDisponibles({ ...confirmado, estado: 'EN_DESPACHO' }, 'ADMIN', ahora),
    { cancelar: false, reprogramar: false, despachar: false, entregar: true, fueraDePlazo: false });
  const pendiente = accionesDisponibles({ ...confirmado, estado: 'PENDIENTE' }, 'CLIENTE', ahora);
  assert.equal(pendiente.cancelar, true);
  assert.equal(pendiente.reprogramar, false);
  for (const estado of ['ENTREGADO', 'CANCELADO']) {
    assert.deepEqual(Object.values(accionesDisponibles({ ...confirmado, estado }, 'ADMIN', ahora)), [false, false, false, false, false]);
  }
  const soloInsumos = { estado: 'CONFIRMADO', lineas: [confirmado.lineas[1]] };
  assert.equal(accionesDisponibles(soloInsumos, 'CLIENTE', ahora).reprogramar, false);
  const tarde = accionesDisponibles(confirmado, 'CLIENTE', new Date('2026-11-14T00:00:01-05:00'));
  assert.equal(tarde.fueraDePlazo, true);
  assert.equal(tarde.cancelar, true, 'el botón sigue visible: el servidor responde FUERA_DE_PLAZO');
});

test('HU009, RN05: destinos del mismo producto, con cupo y fuera del pedido, por fecha', () => {
  const linea = { idProducto: 2, idLoteAnimal: 5, cantidad: 40 };
  const lotes = [
    { id: 5, producto: { id: 2 }, fechaEntrega: '2026-12-09', cupoDisponible: 80, vigente: true },
    { id: 4, producto: { id: 2 }, fechaEntrega: '2026-11-19', cupoDisponible: 60, vigente: true },
    { id: 8, producto: { id: 2 }, fechaEntrega: '2026-11-15', cupoDisponible: 39, vigente: true },
    { id: 9, producto: { id: 2 }, fechaEntrega: '2026-11-17', cupoDisponible: 40, vigente: true },
    { id: 10, producto: { id: 2 }, fechaEntrega: '2026-11-18', cupoDisponible: 90, vigente: false },
    { id: 1, producto: { id: 1 }, fechaEntrega: '2026-11-16', cupoDisponible: 2000, vigente: true },
  ];
  assert.deepEqual(lotesDestino(lotes, linea).map(({ id }) => id), [9, 4]);
  assert.deepEqual(lotesDestino(lotes, linea, [linea, { idProducto: 2, idLoteAnimal: 9 }]).map(({ id }) => id), [4]);
  assert.deepEqual(lotesDestino(null, linea), []);
});

test('HU009 (verificación final): al CLIENTE no se le ofrecen lotes más caros que su precio pactado', () => {
  // Caso real de la demo: reserva pactada a S/ 3.20; el lote del 28/12 cuesta S/ 3.30 y el backend
  // responde 409 PRECIO_DISTINTO al cliente, así que no debe aparecer entre sus destinos.
  const linea = { idProducto: 1, idLoteAnimal: 2, cantidad: 60, precioUnitario: 3.2 };
  const lotes = [
    { id: 1, producto: { id: 1 }, fechaEntrega: '2026-12-14', cupoDisponible: 1900, precioUnitario: 3.2, vigente: true },
    { id: 2, producto: { id: 1 }, fechaEntrega: '2026-12-21', cupoDisponible: 1940, precioUnitario: 3.2, vigente: true },
    { id: 3, producto: { id: 1 }, fechaEntrega: '2026-12-28', cupoDisponible: 1500, precioUnitario: 3.3, vigente: true },
    { id: 6, producto: { id: 1 }, fechaEntrega: '2027-01-04', cupoDisponible: 500, precioUnitario: 3.1, vigente: true },
  ];
  assert.deepEqual(lotesDestino(lotes, linea, [linea], { soloHastaPrecioPactado: true }).map(({ id }) => id), [1, 6]);
  // El personal (VENDEDOR o ADMIN) conserva todos los destinos: puede mantener el precio como excepción comercial.
  assert.deepEqual(lotesDestino(lotes, linea, [linea]).map(({ id }) => id), [1, 3, 6]);
  // Sin precio pactado conocido no se filtra por precio.
  assert.deepEqual(lotesDestino(lotes, { ...linea, precioUnitario: undefined }, [linea], { soloHastaPrecioPactado: true })
    .map(({ id }) => id), [1, 3, 6]);
});

test('errores del servidor e historial se describen en español claro', () => {
  const error = Object.assign(new Error('Revise los datos del formulario.'), {
    campos: { idLoteDestino: 'Elija un lote distinto del actual.', 'lineas.1': 'Vence pronto.', general: 'Revise los datos del formulario.' },
  });
  assert.deepEqual(detallesError(error), ['Elija un lote distinto del actual.']);
  assert.deepEqual(detallesError(null), []);
  assert.equal(describirEvento({ evento: 'CREACION', estadoAnterior: null, estadoNuevo: 'PENDIENTE' }), 'Registrado como pendiente');
  assert.equal(describirEvento({ evento: 'CAMBIO_ESTADO', estadoAnterior: 'CONFIRMADO', estadoNuevo: 'EN_DESPACHO' }),
    'Confirmado → En despacho');
  const reprogramacion = { evento: 'REPROGRAMACION', estadoAnterior: 'CONFIRMADO', estadoNuevo: 'CONFIRMADO', idLoteOrigen: 5, idLoteDestino: 4 };
  assert.equal(describirEvento(reprogramacion, { 5: '2026-12-09', 4: '2026-11-19' }),
    'Reprogramación: lote del 09/12/2026 → lote del 19/11/2026');
  assert.equal(describirEvento(reprogramacion), 'Reprogramación: lote #5 → lote #4');
  assert.equal(textoCancelacion({ ...confirmado, codigo: 'PED-000001' }),
    'Pedido PED-000001 cancelado. Los cupos volvieron a sus lotes y el stock retirado volvió al almacén.');
  assert.equal(textoCancelacion({ ...confirmado, codigo: 'PED-000006', estado: 'PENDIENTE' }), 'Pedido PED-000006 cancelado.');
});
