import assert from 'node:assert/strict';
import test from 'node:test';
import { fechaCorta, fechaHora, soles } from '../lib/formato.js';

test('la fecha DATE mantiene el día indicado por la API', () => {
  assert.equal(fechaCorta('2026-11-09'), '09/11/2026');
  assert.equal(fechaCorta('2028-02-29'), '29/02/2028');
});

test('una fecha ausente o imposible se muestra con un guion', () => {
  for (const valor of [null, undefined, '', '2026-02-29', '2026-04-31', '2026-00-10', '2026-11-09T00:00:00Z']) {
    assert.equal(fechaCorta(valor), '—');
  }
});

test('la bitácora muestra un guion cuando falta una fecha y conserva las fechas válidas', () => {
  for (const valor of [null, undefined, '', 'fecha desconocida']) {
    assert.equal(fechaHora(valor), '—');
  }
  assert.equal(fechaHora('2026-11-09T18:30:00Z'), new Date('2026-11-09T18:30:00Z').toLocaleString('es-PE'));
});

test('los importes se presentan con dos decimales y los desconocidos con un guion', () => {
  assert.equal(soles(3.2), 'S/ 3.20');
  assert.equal(soles(0), 'S/ 0.00');
  assert.equal(soles(null), '—');
});
