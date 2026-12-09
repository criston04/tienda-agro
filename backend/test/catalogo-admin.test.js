import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escenario } from './apoyo/http.js';

/**
 * Sprint 5, mantenimiento del catálogo por el ADMIN (RF04, RF05, RNF05, HU011; RN03) sobre repositorios en memoria.
 * Categorías de ejemplo: 1 Animales vivos (LOTE_ANIMAL), 2 Alimentos y 3 Granos (STOCK),
 * 4 Medicinas y 5 Suplementos (STOCK_CON_VENCIMIENTO).
 */
async function preparar(t) {
  const esc = await escenario(t);
  const exito = (r, status = 200) => {
    assert.equal(r.status, status, JSON.stringify(r.cuerpo));
    return r.cuerpo;
  };
  const admin = await esc.cuenta('ADMIN');
  const vendedor = await esc.cuenta('VENDEDOR');
  const comoAdmin = (ruta, metodo = 'GET', cuerpo) => esc.pedir(ruta, metodo, cuerpo, admin.token);
  return { ...esc, exito, admin, vendedor, comoAdmin };
}

const nuevoProducto = {
  idCategoria: 5, nombre: 'Electrolitos para aves', descripcion: 'Sales de rehidratación para el agua de bebida.',
  imagenUrl: '/img/productos/electrolitos.webp', precioUnitario: 6.5, unidadMedida: 'sobre de 100 g', stockMinimo: 10,
  fichaTecnica: [{ atributo: 'Presentación', valor: 'Sobre de 100 g' }, { atributo: 'Especie de destino', valor: 'Aves' }],
};

test('PS-S5-4: el producto solo cambia a una categoría activa del mismo tipo de control (HU011, RN03)', async (t) => {
  const { pedir, exito, comoAdmin } = await preparar(t);
  const mover = (id, idCategoria) => comoAdmin(`/productos/${id}`, 'PATCH', { idCategoria });
  const vacuna = await mover(10, 2);
  assert.deepEqual([vacuna.status, vacuna.cuerpo.tipo, vacuna.cuerpo.mensaje], [409, 'CATEGORIA_NO_COMPATIBLE',
    'Solo puede mover el producto a una categoría activa del mismo tipo de control.']);
  // La vacuna sigue sin stock vendible (sus frascos vencen en 8 días): no se volvió vendible por cambiar de reglas.
  assert.equal(exito(await pedir('/productos/10')).producto.disponibilidad.cantidad, 0);
  assert.equal((await mover(2, 2)).cuerpo.tipo, 'CATEGORIA_NO_COMPATIBLE');
  assert.equal((await mover(11, 99)).cuerpo.tipo, 'CATEGORIA_NO_COMPATIBLE');
  const movido = exito(await mover(11, 4)).producto;
  assert.deepEqual(movido.categoria, { id: 4, nombre: 'Medicinas veterinarias', tipoControl: 'STOCK_CON_VENCIMIENTO' });
  // Una categoría inactiva no recibe productos.
  exito(await comoAdmin('/categorias/3', 'PATCH', { activo: false }));
  assert.equal((await mover(4, 3)).cuerpo.tipo, 'CATEGORIA_NO_COMPATIBLE');

  const cambio = await comoAdmin('/categorias/4', 'PATCH', { tipoControl: 'STOCK' });
  assert.deepEqual([cambio.status, cambio.cuerpo.tipo, cambio.cuerpo.mensaje], [409, 'CATEGORIA_CON_PRODUCTOS',
    'La categoría tiene productos: no se puede cambiar su tipo de control.']);
  // Sin productos sí puede cambiar.
  const vacia = exito(await comoAdmin('/categorias', 'POST', { nombre: 'Equipos', tipoControl: 'STOCK' }), 201).categoria;
  assert.equal(exito(await comoAdmin(`/categorias/${vacia.id}`, 'PATCH', { tipoControl: 'STOCK_CON_VENCIMIENTO' }))
    .categoria.tipoControl, 'STOCK_CON_VENCIMIENTO');
  assert.equal((await comoAdmin('/categorias/999', 'PATCH', { orden: 2 })).status, 404);
  assert.equal((await comoAdmin('/productos/999', 'PATCH', { stockMinimo: 2 })).status, 404);
});

test('PS-S5-5: alta de categoría y de producto con ficha, duplicados, baja lógica y alcance=todos (HU011, RNF05)', async (t) => {
  const { pedir, exito, comoAdmin, vendedor, admin } = await preparar(t);
  const categoria = exito(await comoAdmin('/categorias', 'POST', { nombre: '  Herramientas  ', descripcion: 'Comederos y bebederos.',
    tipoControl: 'STOCK', orden: 6 }), 201).categoria;
  assert.deepEqual([categoria.nombre, categoria.tipoControl, categoria.orden, categoria.activo], ['Herramientas', 'STOCK', 6, true]);
  const repetida = await comoAdmin('/categorias', 'POST', { nombre: 'GRANOS', tipoControl: 'STOCK' });
  assert.deepEqual([repetida.status, repetida.cuerpo.tipo, repetida.cuerpo.mensaje], [409, 'DUPLICADO', 'Ya existe una categoría con ese nombre.']);
  const malaCategoria = await comoAdmin('/categorias', 'POST', { nombre: 'X', tipoControl: 'GRANEL', orden: 1000 });
  assert.deepEqual(Object.keys(malaCategoria.cuerpo.campos).sort(), ['nombre', 'orden', 'tipoControl']);
  assert.equal((await comoAdmin('/categorias/2', 'PATCH', {})).cuerpo.campos.general, 'Indique al menos un cambio.');
  assert.equal((await pedir('/categorias', 'POST', { nombre: 'Otra', tipoControl: 'STOCK' }, vendedor.token)).status, 403);

  const creado = exito(await comoAdmin('/productos', 'POST', nuevoProducto), 201).producto;
  assert.deepEqual([creado.nombre, creado.precioUnitario, creado.cantidadMinimaPedido, creado.stockMinimo, creado.activo],
    ['Electrolitos para aves', 6.5, 1, 10, true]);
  assert.deepEqual(creado.fichaTecnica.map(f => f.atributo), ['Presentación', 'Especie de destino']);
  const repetido = await comoAdmin('/productos', 'POST', { ...nuevoProducto, nombre: 'electrolitos PARA aves', fichaTecnica: [] });
  assert.deepEqual([repetido.status, repetido.cuerpo.mensaje], [409, 'Ya existe un producto con ese nombre.']);
  const malo = await comoAdmin('/productos', 'POST', { ...nuevoProducto, nombre: 'Otro producto', precioUnitario: 1.005,
    imagenUrl: 'http://otro.sitio/x.png', fichaTecnica: [{ atributo: 'Presentación', valor: 'a' }, { atributo: 'presentacion', valor: 'b' }] });
  assert.deepEqual(Object.keys(malo.cuerpo.campos).sort(), ['fichaTecnica.1.atributo', 'imagenUrl', 'precioUnitario']);
  const enInactiva = await comoAdmin('/productos', 'POST', { ...nuevoProducto, nombre: 'Producto huérfano', idCategoria: 99 });
  assert.equal(enInactiva.cuerpo.campos.idCategoria, 'Seleccione una categoría válida.');

  // El público lo ve (sin stockMinimo ni activo); al desactivarlo desaparece, pero el ADMIN lo sigue viendo.
  const publico = exito(await pedir('/productos?categoria=5')).productos;
  assert.ok(publico.some(p => p.id === creado.id));
  assert.equal(publico[0].stockMinimo, undefined);
  exito(await comoAdmin(`/productos/${creado.id}`, 'PATCH', { activo: false }));
  assert.ok(!exito(await pedir('/productos?categoria=5')).productos.some(p => p.id === creado.id));
  assert.equal((await pedir(`/productos/${creado.id}`)).status, 404);
  const todos = exito(await comoAdmin('/productos?categoria=5&alcance=todos')).productos;
  assert.deepEqual(todos.find(p => p.id === creado.id).activo, false);
  assert.equal(exito(await comoAdmin(`/productos/${creado.id}?alcance=todos`)).producto.stockMinimo, 10);
  assert.equal((await pedir('/productos?alcance=todos')).status, 401);
  assert.equal((await pedir('/productos?alcance=todos', 'GET', undefined, vendedor.token)).status, 403);
  assert.equal((await pedir('/productos?alcance=publico')).status, 400);

  // Categoría desactivada: sale del catálogo público y sigue en el alcance total del ADMIN.
  exito(await comoAdmin(`/categorias/${categoria.id}`, 'PATCH', { activo: false }));
  assert.ok(!exito(await pedir('/categorias')).categorias.some(c => c.id === categoria.id));
  const todas = exito(await pedir('/categorias?alcance=todos', 'GET', undefined, admin.token)).categorias;
  assert.equal(todas.find(c => c.id === categoria.id).activo, false);
  assert.equal(todas.find(c => c.id === 5).totalProductos, 3);
  assert.equal((await pedir('/categorias?alcance=todos')).status, 401);

  // PUT /ficha reemplaza la ficha completa y conserva el orden enviado.
  const ficha = [{ atributo: 'Dosis', valor: '1 g por litro' }, { atributo: 'Presentación', valor: 'Sobre de 100 g' }];
  const reemplazo = exito(await comoAdmin(`/productos/${creado.id}/ficha`, 'PUT', { fichaTecnica: ficha }));
  assert.deepEqual(reemplazo.fichaTecnica, ficha);
  assert.equal(reemplazo.producto.id, creado.id);
  assert.deepEqual(exito(await comoAdmin(`/productos/${creado.id}?alcance=todos`)).producto.fichaTecnica, ficha);
  assert.deepEqual(exito(await comoAdmin(`/productos/${creado.id}/ficha`, 'PUT', { fichaTecnica: [] })).fichaTecnica, []);
  assert.equal((await comoAdmin('/productos/999/ficha', 'PUT', { fichaTecnica: [] })).status, 404);
  assert.equal((await comoAdmin(`/productos/${creado.id}/ficha`, 'PUT', {})).cuerpo.campos.fichaTecnica !== undefined, true);
});

test('PS-S5-5b: un cambio de nombre o de precio se refleja en el catálogo público (RF04)', async (t) => {
  const { pedir, exito, comoAdmin } = await preparar(t);
  const r = exito(await comoAdmin('/productos/6', 'PATCH', { nombre: 'Maíz amarillo duro entero (saco)', precioUnitario: 80,
    imagenUrl: null }));
  assert.deepEqual([r.producto.nombre, r.producto.precioUnitario, r.producto.imagenUrl], ['Maíz amarillo duro entero (saco)', 80, null]);
  assert.equal(exito(await pedir('/productos/6')).producto.precioUnitario, 80);
  exito(await comoAdmin('/categorias/3', 'PATCH', { nombre: 'Granos y cereales' }));
  assert.equal(exito(await pedir('/productos/6')).producto.categoria.nombre, 'Granos y cereales');
  assert.equal((await comoAdmin('/productos/6', 'PATCH', { fichaTecnica: [] })).cuerpo.campos.fichaTecnica,
    'La ficha técnica se cambia por separado.');
});

test('PS-S5-5c: atributos que la colación iguala dan 400 (DTO) o 409 DUPLICADO (servicio), nunca 500; «Año» y «Ano» conviven (RF05)', async (t) => {
  const { repos, exito, comoAdmin } = await preparar(t);
  const ancho = await comoAdmin('/productos/6/ficha', 'PUT',
    { fichaTecnica: [{ atributo: 'Peso', valor: '1' }, { atributo: 'Ｐｅｓｏ', valor: '2' }] });
  assert.deepEqual([ancho.status, ancho.cuerpo.campos['fichaTecnica.1.atributo']], [400, 'Este atributo ya está en la ficha.']);
  const ligadura = await comoAdmin('/productos', 'POST',
    { ...nuevoProducto, fichaTecnica: [{ atributo: 'Perfil', valor: '1' }, { atributo: 'Perﬁl', valor: '2' }] });
  assert.equal(ligadura.status, 400);
  const enie = exito(await comoAdmin('/productos/6/ficha', 'PUT',
    { fichaTecnica: [{ atributo: 'Año', valor: '2026' }, { atributo: 'Ano', valor: 'x' }] }));
  assert.deepEqual(enie.fichaTecnica.map(f => f.atributo), ['Año', 'Ano']);
  // Red de seguridad: si un par llega al repositorio sin pasar por el DTO, el 1062 de uq_ficha_atributo es 409.
  const { crearProductoService } = await import('../src/service/ProductoService.js');
  const servicio = crearProductoService({ repos });
  await assert.rejects(servicio.reemplazarFicha(6, { fichaTecnica: [{ atributo: 'Peso', valor: '1' }, { atributo: 'peso', valor: '2' }] }),
    e => e.status === 409 && e.tipo === 'DUPLICADO');
});
