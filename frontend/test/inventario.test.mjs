import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cantidadConSigno, cuerpoAjuste, cuerpoEntrada, describirExistencia, etiquetaMovimiento, nivelVencimiento,
  productosDeStock, requiereVencimiento, rutaExistencias, rutaMovimientos, saldoTrasAjuste, textoVencimiento,
} from '../lib/inventario.js';
import { enlacesPanel } from '../lib/navegacion.js';

test('HU011, RN03: el nivel de vencimiento marca lo vencido y lo que vence en menos de 15 días', () => {
  // Los mismos días de PS-S5-3: existencias 11, 10, 6, 13 en alerta y la 14 (15 días) no.
  assert.deepEqual([-5, 8, 10, 14, 15, 40].map((dias) => nivelVencimiento(dias)),
    ['vencido', 'por-vencer', 'por-vencer', 'por-vencer', 'ok', 'ok']);
  assert.equal(nivelVencimiento(0), 'por-vencer');
  assert.equal(nivelVencimiento(null), 'sin-vencimiento');
  assert.equal(nivelVencimiento(undefined), 'sin-vencimiento');
  assert.equal(nivelVencimiento(20, 30), 'por-vencer', 'respeta los días que envía el servidor');
  assert.deepEqual([-5, -1, 0, 1, 8, null].map(textoVencimiento),
    ['Venció hace 5 días', 'Venció ayer', 'Vence hoy', 'Vence mañana', 'Vence en 8 días', 'Sin vencimiento']);
});

test('RF12: la entrada omite lo vacío, pasa el lote a mayúsculas y deja al backend lo inválido', () => {
  assert.deepEqual(cuerpoEntrada({ idProducto: '12', cantidad: ' 10 ', loteFabricante: ' ad-1127 ', fechaVencimiento: '2027-03-01', motivo: ' Guía 001 ' }),
    { idProducto: 12, cantidad: 10, loteFabricante: 'AD-1127', fechaVencimiento: '2027-03-01', motivo: 'Guía 001' });
  assert.deepEqual(cuerpoEntrada({ idProducto: '6', cantidad: '5', loteFabricante: '  ', fechaVencimiento: '', motivo: '' }),
    { idProducto: 6, cantidad: 5 }, 'sin lote: el backend usa SIN-LOTE');
  assert.deepEqual(cuerpoEntrada({ idProducto: '', cantidad: '2.5' }), { idProducto: '', cantidad: '2.5' },
    'lo que no es entero viaja tal cual para recibir el mensaje del backend');
  assert.equal(requiereVencimiento({ categoria: { tipoControl: 'STOCK_CON_VENCIMIENTO' } }), true);
  assert.equal(requiereVencimiento({ categoria: { tipoControl: 'STOCK' } }), false);
  assert.equal(requiereVencimiento(null), false);
});

test('RN02: el ajuste lleva motivo recortado y el saldo previsto avisa del negativo', () => {
  assert.deepEqual(cuerpoAjuste({ idExistencia: 5, cantidad: '-2', motivo: '  Merma por humedad  ' }),
    { idExistencia: 5, cantidad: -2, motivo: 'Merma por humedad' });
  assert.deepEqual(cuerpoAjuste({ idExistencia: 5, cantidad: '+3', motivo: undefined }), { idExistencia: 5, cantidad: 3, motivo: '' });
  const existencia = { id: 5, cantidad: 40 };
  assert.equal(saldoTrasAjuste(existencia, '-2'), 38);
  assert.equal(saldoTrasAjuste(existencia, '-41'), -1);
  assert.equal(saldoTrasAjuste(existencia, ''), null);
  assert.equal(saldoTrasAjuste(null, '3'), null);
  assert.equal(cantidadConSigno(10), '+10');
  assert.equal(cantidadConSigno(-2), '-2');
  assert.equal(describirExistencia({ loteFabricante: 'AD-1127', fechaVencimiento: '2027-03-01' }), 'lote AD-1127, vence 01/03/2027');
  assert.equal(describirExistencia({ loteFabricante: 'SIN-LOTE', fechaVencimiento: null }), 'lote SIN-LOTE');
});

test('RF12: solo los productos de stock reciben entradas y las rutas omiten filtros vacíos', () => {
  const productos = [
    { id: 1, nombre: 'Pollito BB Cobb 500', categoria: { tipoControl: 'LOTE_ANIMAL' } },
    { id: 12, nombre: 'Vitaminas AD3E', categoria: { tipoControl: 'STOCK_CON_VENCIMIENTO' } },
    { id: 6, nombre: 'Maíz amarillo duro entero', categoria: { tipoControl: 'STOCK' } },
  ];
  assert.deepEqual(productosDeStock(productos).map(({ id }) => id), [6, 12]);
  assert.deepEqual(productosDeStock(null), []);
  assert.equal(rutaExistencias(), '/inventario/existencias');
  assert.equal(rutaExistencias({ producto: '12', conSinSaldo: true }), '/inventario/existencias?producto=12&soloConSaldo=false');
  assert.equal(rutaMovimientos({ producto: '', tipo: '', pagina: 1 }), '/inventario/movimientos');
  assert.equal(rutaMovimientos({ producto: 12, existencia: 15, tipo: 'ENTRADA', desde: '2026-12-01', hasta: '2026-12-07', pagina: 2 }),
    '/inventario/movimientos?producto=12&existencia=15&tipo=ENTRADA&desde=2026-12-01&hasta=2026-12-07&pagina=2');
  assert.deepEqual(['ENTRADA', 'SALIDA', 'AJUSTE', 'DEVOLUCION'].map(etiquetaMovimiento), ['Entrada', 'Salida', 'Ajuste', 'Devolución']);
});

test('RNF01: el menú Panel muestra a cada rol solo sus módulos', () => {
  assert.deepEqual(enlacesPanel('VENDEDOR').map(({ texto }) => texto), ['Pedidos', 'Clientes', 'Inventario']);
  assert.deepEqual(enlacesPanel('ADMIN').map(({ href }) => href), [
    '/panel/pedidos/', '/panel/clientes/', '/panel/inventario/', '/panel/catalogo/', '/panel/lotes/', '/panel/metricas/',
    '/panel/usuarios/', '/panel/bitacora/',
  ]);
  assert.deepEqual(enlacesPanel('CLIENTE'), []);
});
