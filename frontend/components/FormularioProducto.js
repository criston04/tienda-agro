'use client';

import { useState } from 'react';
import Campo from '@/components/Campo';
import EditorFicha from '@/components/EditorFicha';
import { api } from '@/lib/api';
import {
  cambiosProducto, categoriasCompatibles, cuerpoProducto, erroresFicha, etiquetaTipoControl, fichaParaEnviar,
  valoresDeProducto,
} from '@/lib/catalogoAdmin';

/**
 * Alta (POST /api/productos, con ficha) o edición (PATCH /api/productos/:id, solo lo cambiado) de un producto
 * (RF04, HU011). Al editar, la categoría solo puede cambiar a otra activa del mismo tipo de control (13.1).
 */
export default function FormularioProducto({ token, producto = null, categorias, idCategoriaInicial = '', alGuardar, alCerrar }) {
  const [valores, setValores] = useState(() => ({
    ...valoresDeProducto(producto),
    ...(!producto && idCategoriaInicial ? { idCategoria: String(idCategoriaInicial) } : {}),
  }));
  const [ficha, setFicha] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const campos = error?.campos ?? {};
  const cambiar = (campo) => (e) => setValores({ ...valores, [campo]: e.target.value });

  const tipoActual = producto?.categoria?.tipoControl;
  const opciones = producto
    ? categoriasCompatibles(categorias, tipoActual).concat(
      categorias.some(({ id, activo }) => id === producto.categoria.id && activo !== false) ? [] : [producto.categoria])
    : (categorias ?? []).filter(({ activo }) => activo !== false);
  const categoria = (categorias ?? []).find(({ id }) => String(id) === valores.idCategoria);
  const esLote = (categoria?.tipoControl ?? tipoActual) === 'LOTE_ANIMAL';
  const cambios = producto ? cambiosProducto(producto, valores) : null;

  async function guardar(e) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const resultado = producto
        ? await api(`/productos/${producto.id}`,{ metodo: 'PATCH', cuerpo: cambios, token })
        : await api('/productos', { metodo: 'POST', cuerpo: { ...cuerpoProducto(valores), fichaTecnica: fichaParaEnviar(ficha) }, token });
      alGuardar(resultado.producto, Boolean(producto));
    } catch (err) {
      setError(err);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="titulo-producto">
      <h2 id="titulo-producto">{producto ? `Editar producto: ${producto.nombre}` : 'Nuevo producto'}</h2>
      <form className="formulario" onSubmit={guardar}>
        <fieldset disabled={ocupado}>
          <div className="dos-columnas">
            <Campo id="producto-categoria" etiqueta="Categoría" required value={valores.idCategoria}
              onChange={cambiar('idCategoria')} error={campos.idCategoria}>
              <option value="">Seleccione una categoría</option>
              {opciones.map(({ id, nombre, tipoControl }) => (
                <option key={id} value={id}>{nombre} · {etiquetaTipoControl(tipoControl)}</option>
              ))}
            </Campo>
            <Campo id="producto-nombre" etiqueta="Nombre" required minLength={3} maxLength={120}
              value={valores.nombre} onChange={cambiar('nombre')} error={campos.nombre} />
            <Campo id="producto-precio" etiqueta={esLote ? 'Precio de referencia (S/)' : 'Precio unitario (S/)'} type="number"
              required min="0.01" max="99999.99" step="0.01" value={valores.precioUnitario}
              onChange={cambiar('precioUnitario')} error={campos.precioUnitario} />
            <Campo id="producto-unidad" etiqueta="Unidad de venta" required maxLength={30} placeholder="saco de 40 kg"
              value={valores.unidadMedida} onChange={cambiar('unidadMedida')} error={campos.unidadMedida} />
            <Campo id="producto-minimo-pedido" etiqueta="Cantidad mínima por pedido" type="number" required min={1} max={99999} step={1}
              value={valores.cantidadMinimaPedido} onChange={cambiar('cantidadMinimaPedido')} error={campos.cantidadMinimaPedido} />
            {!esLote && (
              <Campo id="producto-stock-minimo" etiqueta="Stock mínimo (alerta)" type="number" required min={0} max={99999} step={1}
                value={valores.stockMinimo} onChange={cambiar('stockMinimo')} error={campos.stockMinimo} />
            )}
          </div>
          {producto && opciones.length <= 1 && (
            <p className="ayuda">No hay otra categoría activa con el mismo tipo de control ({etiquetaTipoControl(tipoActual)}).</p>
          )}
          <div className={`campo${campos.descripcion ? ' con-error' : ''}`}>
            <label htmlFor="producto-descripcion">Descripción</label>
            <textarea id="producto-descripcion" required maxLength={500} rows={3} value={valores.descripcion}
              onChange={cambiar('descripcion')} aria-invalid={campos.descripcion ? true : undefined} />
            {campos.descripcion && <p className="error-campo">{campos.descripcion}</p>}
          </div>
          <Campo id="producto-imagen" etiqueta="Imagen (opcional)" maxLength={255} placeholder="/img/productos/nombre.jpg (o .png, .webp, .svg) o https://…"
            value={valores.imagenUrl} onChange={cambiar('imagenUrl')} error={campos.imagenUrl} />
          {!producto && (
            <EditorFicha filas={ficha} alCambiar={setFicha} errores={erroresFicha(campos, ficha)}
              idCategoria={valores.idCategoria ? Number(valores.idCategoria) : null} />
          )}
          {error && <p className="aviso error" role="alert">{campos.general || campos.fichaTecnica || error.message}</p>}
          <div className="acciones">
            <button type="submit" className="boton principal" disabled={producto && Object.keys(cambios).length === 0}>
              {producto ? 'Guardar cambios' : 'Crear producto'}
            </button>
            <button type="button" className="boton secundario" onClick={alCerrar}>Cerrar formulario</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
