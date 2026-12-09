import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');

test('cierre (prueba independiente): los códigos de lote y de pedido del inventario no se parten en el guion', () => {
  // Defecto visto en la captura del kárdex a 1366 px: «SIN-/LOTE», «BC-/2610», «PED-/000005».
  const css = leer('../app/globals.css');
  assert.match(css, /\.tabla \.codigo\s*\{[^}]*white-space:\s*nowrap/);
  const pagina = leer('../app/panel/inventario/page.js');
  for (const celda of [
    '<td data-etiqueta="Lote" className="codigo">{existencia.loteFabricante}</td>',
    '<td data-etiqueta="Lote" className="codigo">{alerta.loteFabricante}</td>',
    '<td data-etiqueta="Lote" className="codigo">{movimiento.existencia?.loteFabricante}</td>',
    '<td data-etiqueta="Pedido" className="codigo">{movimiento.codigoPedido ?? \'—\'}</td>',
  ]) {
    assert.ok(pagina.includes(celda), `falta la clase codigo en: ${celda}`);
  }
});
