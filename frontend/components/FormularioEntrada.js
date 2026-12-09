'use client';

import { useState } from 'react';
import Campo from '@/components/Campo';
import { api } from '@/lib/api';
import { cuerpoEntrada, productosDeStock, requiereVencimiento } from '@/lib/inventario';

/**
 * Ingreso de mercadería (POST /api/inventario/entradas; RF12, HU011). Suma a la existencia del mismo producto,
 * lote y vencimiento, o la crea. RN03: los productos con vencimiento exigen la fecha (el backend lo valida).
 */
export default function FormularioEntrada({ token, productos, idProductoInicial = '', alRegistrar, alCerrar }) {
  const [valores, setValores] = useState({
    idProducto: String(idProductoInicial ?? ''), loteFabricante: '', fechaVencimiento: '', cantidad: '', motivo: '',
  });
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const opciones = productosDeStock(productos);
  const producto = opciones.find(({ id }) => String(id) === valores.idProducto) ?? null;
  const conVencimiento = requiereVencimiento(producto);
  const campos = error?.campos ?? {};
  const cambiar = (campo) => (e) => setValores({ ...valores, [campo]: e.target.value });

  async function registrar(e) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const resultado = await api('/inventario/entradas', { metodo: 'POST', cuerpo: cuerpoEntrada(valores), token });
      alRegistrar(resultado);
    } catch (err) {
      setError(err);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="titulo-entrada">
      <h2 id="titulo-entrada">Registrar entrada de mercadería</h2>
      <p className="ayuda">La cantidad se suma a la existencia del mismo producto, lote y vencimiento; si no existe, se crea.
        Queda una ENTRADA en el kárdex con su nombre.</p>
      <form className="formulario" onSubmit={registrar}>
        <fieldset disabled={ocupado}>
          <div className="dos-columnas">
            <Campo id="entrada-producto" etiqueta="Producto" required value={valores.idProducto}
              onChange={cambiar('idProducto')} error={campos.idProducto}>
              <option value="">{productos ? 'Seleccione un producto' : 'Cargando productos…'}</option>
              {opciones.map(({ id, nombre, unidadMedida, activo }) => (
                <option key={id} value={id}>{nombre} ({unidadMedida}){activo === false ? ' · inactivo' : ''}</option>
              ))}
            </Campo>
            <Campo id="entrada-cantidad" etiqueta={`Cantidad${producto ? ` (${producto.unidadMedida})` : ''}`} type="number"
              required min={1} max={99999} step={1} inputMode="numeric"
              value={valores.cantidad} onChange={cambiar('cantidad')} error={campos.cantidad} />
            <Campo id="entrada-lote" etiqueta="Lote del fabricante (opcional)" maxLength={40} placeholder="SIN-LOTE"
              autoComplete="off" value={valores.loteFabricante} onChange={cambiar('loteFabricante')} error={campos.loteFabricante} />
            <Campo id="entrada-vencimiento" etiqueta={conVencimiento ? 'Fecha de vencimiento' : 'Fecha de vencimiento (opcional)'}
              type="date" required={conVencimiento} value={valores.fechaVencimiento}
              onChange={cambiar('fechaVencimiento')} error={campos.fechaVencimiento} />
          </div>
          {conVencimiento && (
            <p className="ayuda">RN03: este producto se vende solo si le quedan al menos 15 días de vigencia; con menos, aparecerá en las alertas.</p>
          )}
          <Campo id="entrada-motivo" etiqueta="Documento o comentario (opcional)" maxLength={255}
            placeholder="Por ejemplo: guía de remisión 001-000123" value={valores.motivo}
            onChange={cambiar('motivo')} error={campos.motivo} />
          {error && <p className="aviso error" role="alert">{campos.general || error.message}</p>}
          <div className="acciones">
            <button type="submit" className="boton principal">Registrar entrada</button>
            <button type="button" className="boton secundario" onClick={alCerrar}>Cerrar formulario</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
