'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import DetallePedidoGestion from '@/components/DetallePedidoGestion';
import ListaPedidos from '@/components/ListaPedidos';
import { consultaPedidos, filtrosDesdeUrl, HORAS_PLAZO_CAMBIOS } from '@/lib/pedidos';

const BASE = '/mis-pedidos/';

// P12: el cliente sigue sus pedidos (HU007), cancela (HU008) y reprograma (HU009).
export default function MisPedidos() {
  return (
    <Suspense fallback={<p className="vacio">Cargando pedidos…</p>}>
      <MisPedidosConSesion />
    </Suspense>
  );
}

function MisPedidosConSesion() {
  const { id, idValido, filtros } = filtrosDesdeUrl(useSearchParams());
  return (
    <AccesoRestringido roles={['CLIENTE']} mensajeIngreso="Inicie sesión para ver el estado de sus pedidos.">
      {(sesion) => {
        if (id !== null) {
          return idValido
            ? <DetallePedidoGestion key={`${sesion.usuario.id}:${id}`} id={idValido} sesion={sesion} volver={`${BASE}${consultaPedidos(filtros)}`} />
            : <><p className="aviso error" role="alert">Identificador de pedido no válido.</p><Link href={BASE}>Volver a mis pedidos</Link></>;
        }
        return (
          <>
            <div className="titulo-seccion">
              <h1>Mis pedidos</h1>
              <Link className="boton secundario" href="/pedido/">Ir a mi pedido en curso</Link>
            </div>
            <p className="subtitulo">Consulte el estado de cada pedido. Puede cancelar o reprogramar una reserva hasta {HORAS_PLAZO_CAMBIOS} horas antes de la entrega.</p>
            <ListaPedidos key={`${sesion.usuario.id}:${consultaPedidos(filtros)}`} token={sesion.token} base={BASE} aplicados={filtros} personal={false} />
          </>
        );
      }}
    </AccesoRestringido>
  );
}
