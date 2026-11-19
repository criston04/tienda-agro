'use client';

import TarjetaLote from '@/components/TarjetaLote';
import { useSesion } from '@/lib/sesion';
import { useConsulta } from '@/lib/useConsulta';

export default function Lotes() {
  const sesion = useSesion();
  const { datos, error, cargando } = useConsulta('/lotes');
  const grupos = new Map();
  for (const lote of datos?.lotes ?? []) {
    const id = lote.producto.id;
    if (!grupos.has(id)) grupos.set(id, []);
    grupos.get(id).push(lote);
  }

  return (
    <>
      <h1>Lotes de animales</h1>
      <p className="subtitulo">Consulte fechas de entrega, precios y cupos para reservar.</p>
      {cargando && <p className="vacio" role="status">Cargando lotes…</p>}
      {error && <p className="aviso error" role="alert">{error.message}</p>}
      {datos && grupos.size === 0 && <p className="vacio">Por ahora no hay lotes vigentes.</p>}
      {[...grupos].map(([id, lotes]) => (
        <section key={id} className="grupo-lotes">
          <h2>{lotes[0].producto.nombre}</h2>
          <div className="rejilla-productos">
            {lotes.map((lote) => <TarjetaLote key={lote.id} lote={lote} conSesion={Boolean(sesion)} />)}
          </div>
        </section>
      ))}
    </>
  );
}
