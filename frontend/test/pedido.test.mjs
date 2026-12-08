import assert from 'node:assert/strict';
import test from 'node:test';
import {
  agregarProducto, agregarReserva, borradorDesdePedido, borradorParaOtroCliente, borradorVacio, cuerpoPedido,
  mensajeDescarte,
} from '../lib/pedido.js';

const lote = {
  id: 19,
  producto: { id: 3, cantidadMinimaPedido: 25 },
  precioUnitario: 3.2,
};

test('una reserva nueva empieza en el mínimo del producto', () => {
  const original = borradorVacio();
  assert.deepEqual(agregarReserva(original, lote).lineas, [
    { idProducto: 3, idLoteAnimal: 19, cantidad: 25 },
  ]);
  assert.deepEqual(original.lineas, []);
});

test('repetir el mismo lote conserva la cantidad editada', () => {
  const original = { ...borradorVacio(), lineas: [{ idProducto: 3, idLoteAnimal: 19, cantidad: 36 }] };
  assert.strictEqual(agregarReserva(original, lote), original);
  assert.deepEqual(agregarReserva(original, { ...lote, id: 20 }).lineas, [
    { idProducto: 3, idLoteAnimal: 19, cantidad: 36 },
    { idProducto: 3, idLoteAnimal: 20, cantidad: 25 },
  ]);
});

test('agregar un producto de stock dos veces deja una unidad', () => {
  const producto = { id: 5, cantidadMinimaPedido: 3 };
  const borrador = agregarProducto(borradorVacio(), producto);
  assert.deepEqual(borrador.lineas, [{ idProducto: 5, idLoteAnimal: null, cantidad: 1 }]);
  assert.strictEqual(agregarProducto(borrador, producto), borrador);
});

test('el borrador conserva el orden devuelto por la API y descarta los datos de presentación', () => {
  const borrador = borradorDesdePedido({
    id: 12,
    cliente: { id: 21 },
    lineas: [
      { id: 3, idProducto: 8, idLoteAnimal: null, cantidad: 3, subtotal: 48 },
      { id: 4, idProducto: 2, idLoteAnimal: 19, cantidad: 25, subtotal: 80 },
    ],
  });
  assert.deepEqual(borrador, {
    idPedido: 12,
    idCliente: 21,
    lineas: [
      { idProducto: 8, idLoteAnimal: null, cantidad: 3 },
      { idProducto: 2, idLoteAnimal: 19, cantidad: 25 },
    ],
  });
});

test('solo la creación por personal envía idCliente y el cuerpo excluye metadatos', () => {
  const lineas = [{ idProducto: 5, idLoteAnimal: null, cantidad: 4 }];
  const nuevo = { idPedido: null, idCliente: 22, lineas: [{ ...lineas[0], precioUnitario: 12 }] };
  assert.deepEqual(cuerpoPedido(nuevo, true), { idCliente: 22, lineas });
  assert.deepEqual(cuerpoPedido(nuevo, false), { lineas });
  assert.deepEqual(cuerpoPedido({ ...nuevo, idPedido: 2 }, true), { lineas });
});

test('cierre: tras un rechazo RN09 el personal pasa las líneas a otro cliente o descarta el borrador', () => {
  const fijado = { idPedido: 9, idCliente: 4, lineas: [{ idProducto: 6, idLoteAnimal: null, cantidad: 4, nombreProducto: 'x' }] };
  const nuevo = borradorParaOtroCliente(fijado);
  assert.deepEqual(nuevo, { idPedido: null, idCliente: null, lineas: [{ idProducto: 6, idLoteAnimal: null, cantidad: 4 }] });
  assert.equal(fijado.idPedido, 9);
  // Sin pedido guardado, el cuerpo de un personal exige elegir cliente de nuevo (idCliente null).
  assert.deepEqual(cuerpoPedido({ ...nuevo, idCliente: 7 }, true), { idCliente: 7, lineas: nuevo.lineas });
  assert.match(mensajeDescarte('PED-000009'), /PED-000009 sigue pendiente en la bandeja; no reserva cupos ni descuenta stock/);
  assert.equal(mensajeDescarte(null), 'Borrador descartado.');
});
