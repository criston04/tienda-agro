import assert from 'node:assert/strict';
import test from 'node:test';
import {
  atributosRepetidos, atributosVacios, cambiosProducto, categoriasCompatibles, cuerpoCategoria, cuerpoProducto, erroresFicha,
  fichaParaEnviar, fichaSugerida, normalizar, valoresDeCategoria, valoresDeProducto,
} from '../lib/catalogoAdmin.js';
import { anchoBarra, diaCorto, porcentajeReservado, rutaMetricas, serieDiaria, textoPeriodo, ticketPromedio } from '../lib/metricas.js';

const balanceado = {
  id: 3, nombre: 'Alimento balanceado de inicio para pollos', descripcion: 'Para pollos de 1 a 21 días.', imagenUrl: null,
  precioUnitario: 128, unidadMedida: 'saco de 40 kg', cantidadMinimaPedido: 1, stockMinimo: 20, activo: true,
  categoria: { id: 2, nombre: 'Alimentos balanceados', tipoControl: 'STOCK' },
};

test('HU004, RNF05: la ficha sugerida propone los atributos de la categoría que faltan, sin repetir', () => {
  const referencia = [
    { atributo: 'Especie de destino', valor: 'Pollos de carne' },
    { atributo: 'Aporte proteico', valor: '22 %' },
    { atributo: 'Presentación', valor: 'Saco de 40 kg' },
  ];
  assert.deepEqual(fichaSugerida(referencia, [{ atributo: 'presentacion', valor: 'Saco' }]), [
    { atributo: 'Especie de destino', valor: '' },
    { atributo: 'Aporte proteico', valor: '' },
  ]);
  assert.deepEqual(fichaSugerida(null), []);
  const ficha = [
    { atributo: 'Especie de destino', valor: ' Pollos ' },
    { atributo: 'Aporte proteico', valor: '  ' },
    { atributo: '', valor: '' },
    { atributo: 'PRESENTACIÓN', valor: 'Saco' },
    { atributo: 'Presentacion', valor: 'Bolsa' },
  ];
  assert.deepEqual(atributosVacios(ficha), ['Aporte proteico'], 'advierte sin bloquear');
  assert.deepEqual(atributosRepetidos(ficha), { 4: 'Este atributo ya está en la ficha.' }, 'misma colación que uq_ficha_atributo');
  assert.deepEqual(fichaParaEnviar(ficha), [
    { atributo: 'Especie de destino', valor: 'Pollos' },
    { atributo: 'PRESENTACIÓN', valor: 'Saco' },
    { atributo: 'Presentacion', valor: 'Bolsa' },
  ]);
  // El error fichaTecnica.2 del backend corresponde a la fila 4 del editor (las vacías no se envían).
  assert.deepEqual(erroresFicha({ 'fichaTecnica.2.atributo': 'Este atributo ya está en la ficha.', nombre: 'x' }, ficha),
    { 4: { atributo: 'Este atributo ya está en la ficha.' } });
});

test('RF04: la edición del producto envía solo lo cambiado y la imagen vacía la quita', () => {
  const valores = valoresDeProducto(balanceado);
  assert.equal(valores.precioUnitario, '128.00');
  assert.deepEqual(cambiosProducto(balanceado, valores), {}, 'sin cambios no hay nada que enviar');
  assert.deepEqual(cambiosProducto(balanceado, { ...valores, precioUnitario: '131.50', nombre: ' Inicio pollos ' }),
    { nombre: 'Inicio pollos', precioUnitario: 131.5 });
  assert.deepEqual(cambiosProducto({ ...balanceado, imagenUrl: '/img/productos/x.jpg' }, { ...valores, imagenUrl: '' }), { imagenUrl: null });
  assert.deepEqual(cambiosProducto(balanceado, { ...valores, idCategoria: '3' }), { idCategoria: 3 });
  assert.deepEqual(cuerpoProducto({ ...valoresDeProducto(null), idCategoria: '2', nombre: 'Engorde', descripcion: 'Saco', precioUnitario: '99.9', unidadMedida: 'saco' }),
    { idCategoria: 2, nombre: 'Engorde', descripcion: 'Saco', precioUnitario: 99.9, unidadMedida: 'saco', cantidadMinimaPedido: 1, stockMinimo: 0 });
  assert.equal(cuerpoProducto({ ...valores, precioUnitario: 'doce' }).precioUnitario, 'doce', 'el backend responde con su mensaje');
});

test('RN03, 13.1: categorías compatibles y cuerpo de la categoría', () => {
  const categorias = [
    { id: 2, tipoControl: 'STOCK', activo: true }, { id: 3, tipoControl: 'STOCK', activo: true },
    { id: 4, tipoControl: 'STOCK_CON_VENCIMIENTO', activo: true }, { id: 6, tipoControl: 'STOCK', activo: false },
  ];
  assert.deepEqual(categoriasCompatibles(categorias, 'STOCK').map(({ id }) => id), [2, 3]);
  assert.deepEqual(cuerpoCategoria({ nombre: ' Forrajes ', descripcion: ' ', tipoControl: 'STOCK', orden: '6' }),
    { nombre: 'Forrajes', descripcion: null, tipoControl: 'STOCK', orden: 6 });
  const granos = { id: 3, nombre: 'Granos', descripcion: 'Maíz', tipoControl: 'STOCK', orden: 3 };
  assert.deepEqual(cuerpoCategoria(valoresDeCategoria(granos), granos), {});
  assert.deepEqual(cuerpoCategoria({ ...valoresDeCategoria(granos), orden: '1', descripcion: '' }, granos), { descripcion: null, orden: 1 });
});

test('HU015: barras y porcentajes de las métricas sin librerías', () => {
  assert.equal(anchoBarra(50, 200), 25);
  assert.equal(anchoBarra(1, 1000), 2, 'un valor positivo nunca queda invisible');
  assert.equal(anchoBarra(0, 100), 0);
  assert.equal(anchoBarra(300, 200), 100);
  assert.equal(anchoBarra(5, 0), 0);
  assert.equal(porcentajeReservado({ reservado: 100, cupoTotal: 2000 }), 5);
  assert.equal(porcentajeReservado({ reservado: 40, cupoTotal: 80 }), 50);
  assert.equal(porcentajeReservado({ reservado: 3, cupoTotal: 0 }), 0);
  assert.equal(ticketPromedio({ pedidos: 4, importe: 2278 }), 569.5);
  assert.equal(ticketPromedio({ pedidos: 0, importe: 0 }), null);
});

test('HU015: la serie diaria completa el periodo con ceros y la ruta omite fechas vacías', () => {
  const serie = serieDiaria({ desde: '2026-11-29', hasta: '2026-12-02' }, [{ fecha: '2026-11-30', pedidos: 2, importe: 932 }]);
  assert.deepEqual(serie, [
    { fecha: '2026-11-29', pedidos: 0, importe: 0 },
    { fecha: '2026-11-30', pedidos: 2, importe: 932 },
    { fecha: '2026-12-01', pedidos: 0, importe: 0 },
    { fecha: '2026-12-02', pedidos: 0, importe: 0 },
  ]);
  assert.deepEqual(serieDiaria({ desde: '2026-12-05', hasta: '2026-12-01' }), []);
  assert.equal(serieDiaria({ desde: '2026-01-01', hasta: '2026-12-31' }).length, 365);
  assert.equal(rutaMetricas(), '/metricas/resumen');
  assert.equal(rutaMetricas({ desde: '2026-11-01', hasta: '' }), '/metricas/resumen?desde=2026-11-01');
  assert.equal(textoPeriodo({ desde: '2026-12-01', hasta: '2026-12-07' }), 'del 01/12/2026 al 07/12/2026');
  assert.equal(diaCorto('2026-12-07'), '07/12');
});

test('normalizar compara como utf8mb4_spanish_ci: ancho completo y ligaduras iguales, ñ distinta (corrección tras la revisión)', () => {
  assert.equal(normalizar('Ｐｅｓｏ'), normalizar('Peso'));
  assert.equal(normalizar('Perﬁl'), normalizar('Perfil'));
  assert.equal(normalizar(' Presentación '), 'presentacion');
  assert.notEqual(normalizar('Año'), normalizar('Ano'));
  assert.equal(normalizar('AÑO'), normalizar('año'));
});
