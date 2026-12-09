import Campo from '@/components/Campo';
import { fechaCorta, soles } from '@/lib/formato';

export default function LineasPedido({ lineas, campos = {}, ocupado, editable = true, alCambiar, alQuitar }) {
  if (!lineas.length) return <p className="vacio">El pedido aún no tiene productos.</p>;
  const subtotales = lineas.map(({ cantidad, precioUnitario, subtotal }) => {
    if (Number.isFinite(subtotal)) return Math.round(subtotal * 100);
    return Number.isFinite(precioUnitario) && Number.isInteger(cantidad) && cantidad > 0
      ? Math.round(precioUnitario * 100) * cantidad
      : null;
  });
  const total = subtotales.includes(null) ? null : subtotales.reduce((suma, valor) => suma + valor, 0) / 100;

  return (
    <>
      <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Líneas del pedido">
        <table className="tabla tabla-pedido tabla-apilable">
          <thead>
            <tr><th>Producto</th><th>Cantidad</th><th>Precio unitario</th><th>Subtotal</th>
              {editable && <th><span className="solo-lector">Acciones</span></th>}</tr>
          </thead>
          <tbody>
            {lineas.map((linea, i) => {
              const prefijo = `lineas.${i}`;
              const mensaje = campos[prefijo] || campos[`${prefijo}.idLoteAnimal`] || campos[`${prefijo}.idProducto`];
              const nombre = linea.nombreProducto ?? `Producto #${linea.idProducto}`;
              return (
                <tr key={`${linea.idProducto}:${linea.idLoteAnimal}`}>
                  <td data-etiqueta="Producto"><div className="celda-valor">
                    <strong>{nombre}</strong>
                    {linea.idLoteAnimal != null && (
                      <small className="secundario">
                        {linea.fechaEntrega ? `Entrega el ${fechaCorta(linea.fechaEntrega)}` : `Lote #${linea.idLoteAnimal}`}
                      </small>
                    )}
                    {mensaje && <p className="error-campo">{mensaje}</p>}
                  </div></td>
                  <td data-etiqueta={editable ? undefined : 'Cantidad'}><div className="celda-valor">
                    {editable ? (
                      <Campo id={`cantidad-${i}`} etiqueta={`Cantidad (${i + 1})`} type="number" inputMode="numeric"
                        value={linea.cantidad ?? ''} min={1} max={99999} step={1} disabled={ocupado}
                        error={campos[`${prefijo}.cantidad`]} aria-label={`Cantidad de ${nombre}, línea ${i + 1}`}
                        onChange={(e) => alCambiar(i, e.target.value === '' ? null : e.target.valueAsNumber)} />
                    ) : <span>{linea.cantidad}</span>}
                    {linea.unidadMedida && <small className="secundario">{linea.unidadMedida}</small>}
                  </div></td>
                  <td data-etiqueta="Precio unitario" className="numero">{soles(linea.precioUnitario)}</td>
                  <td data-etiqueta="Subtotal" className="numero">{soles(subtotales[i] === null ? null : subtotales[i] / 100)}</td>
                  {editable && (
                    <td className="celda-accion"><button className="boton secundario pequeno" type="button" disabled={ocupado}
                      aria-label={`Quitar ${nombre}, línea ${i + 1}`} onClick={() => alQuitar(i)}>Quitar</button></td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="total-pedido"><strong>Total {soles(total)}</strong></p>
    </>
  );
}
