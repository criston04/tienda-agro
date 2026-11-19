'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import FichaTecnica from '@/components/FichaTecnica';
import TarjetaLote from '@/components/TarjetaLote';
import { Disponibilidad, ImagenProducto } from '@/components/TarjetaProducto';
import { idPositivo, soles } from '@/lib/formato';
import { agregarProducto, guardarBorrador, leerBorrador, MAX_LINEAS_PEDIDO } from '@/lib/pedido';
import { useSesion } from '@/lib/sesion';
import { useConsulta } from '@/lib/useConsulta';

export default function Producto() {
  return (
    <>
      <p><Link href="/catalogo/">Volver al catálogo</Link></p>
      <Suspense fallback={<p className="vacio">Cargando ficha…</p>}>
        <ProductoPorId />
      </Suspense>
    </>
  );
}

function ProductoPorId() {
  const id = idPositivo(useSearchParams().get('id'));
  const { datos, error, cargando } = useConsulta(id ? `/productos/${id}` : null);
  if (!id) return <p className="aviso error" role="alert">Seleccione un producto válido en el catálogo.</p>;
  if (error) return <p className="aviso error" role="alert">{error.message}</p>;
  if (cargando) return <p className="vacio" role="status">Cargando ficha…</p>;
  return <DetalleProducto key={id} producto={datos.producto} />;
}

function DetalleProducto({ producto }) {
  const sesion = useSesion();
  const router = useRouter();
  const [error, setError] = useState('');
  const animal = producto.categoria.tipoControl === 'LOTE_ANIMAL';
  const lotes = useConsulta(animal && producto.disponibilidad ? `/lotes?producto=${producto.id}` : null);

  function agregar() {
    if (!sesion) {
      router.push('/ingresar/');
      return;
    }
    const actual = leerBorrador(sesion.usuario.id);
    const nuevo = agregarProducto(actual, producto);
    if (nuevo.lineas.length > MAX_LINEAS_PEDIDO) {
      setError('El pedido admite hasta 20 líneas. Quite una línea antes de agregar otro producto.');
      return;
    }
    if (!guardarBorrador(sesion.usuario.id, nuevo)) {
      setError('No se pudo guardar el borrador en esta pestaña.');
      return;
    }
    router.push('/pedido/');
  }

  return (
    <>
      <section className="tarjeta detalle-producto">
        <ImagenProducto producto={producto} prioritaria />
        <div>
          <p className="subtitulo">{producto.categoria.nombre}</p>
          <h1>{producto.nombre}</h1>
          <p>{producto.descripcion}</p>
          <p><strong>{soles(producto.precioUnitario)}</strong> por {producto.unidadMedida}{animal ? ' (precio referencial)' : ''}</p>
          <p>Mínimo por pedido: {producto.cantidadMinimaPedido}</p>
          <Disponibilidad datos={producto.disponibilidad} />
          {!animal && producto.disponibilidad && (
            <div className="acciones">
              <button className="boton principal" type="button" onClick={agregar} disabled={!producto.disponibilidad.disponible}>
                Agregar al pedido
              </button>
            </div>
          )}
          {error && <p className="aviso error" role="alert">{error}</p>}
        </div>
      </section>
      <FichaTecnica ficha={producto.fichaTecnica} />
      {animal && producto.disponibilidad && (
        <section>
          <h2>Lotes vigentes</h2>
          {lotes.cargando && <p role="status">Cargando lotes…</p>}
          {lotes.error && <p className="aviso error" role="alert">{lotes.error.message}</p>}
          {lotes.datos?.lotes.length === 0 && <p className="vacio">No hay lotes vigentes para este producto.</p>}
          <div className="rejilla-productos">
            {lotes.datos?.lotes.map((lote) => <TarjetaLote key={lote.id} lote={lote} conSesion={Boolean(sesion)} />)}
          </div>
        </section>
      )}
    </>
  );
}
