'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import DetallePedidoGestion from '@/components/DetallePedidoGestion';
import ListaPedidos from '@/components/ListaPedidos';
import { consultaPedidos, filtrosDesdeUrl } from '@/lib/pedidos';

const BASE = '/panel/pedidos/';

// P13: bandeja del personal; despacha y entrega (HU007, RN08), reprograma (HU009) y, solo ADMIN, cancela (HU008).
export default function PanelPedidos() {
  return (
    <Suspense fallback={<p className="vacio">Cargando bandeja…</p>}>
      <BandejaConSesion />
    </Suspense>
  );
}

function BandejaConSesion() {
  const { id, idValido, filtros } = filtrosDesdeUrl(useSearchParams());
  return (
    <AccesoRestringido roles={['VENDEDOR', 'ADMIN']}>
      {(sesion) => {
        if (id !== null) {
          return idValido
            ? <DetallePedidoGestion key={`${sesion.usuario.id}:${idValido}`} id={idValido} sesion={sesion} volver={`${BASE}${consultaPedidos(filtros)}`} />
            : <><p className="aviso error" role="alert">Identificador de pedido no válido.</p><Link href={BASE}>Volver a la bandeja</Link></>;
        }
        return (
          <>
            <div className="titulo-seccion">
              <h1>Bandeja de pedidos</h1>
              <Link className="boton secundario" href="/pedido/">Registrar pedido de mostrador</Link>
            </div>
            <p className="subtitulo">Filtre por estado o fecha de registro y abra un pedido para despacharlo, entregarlo o reprogramarlo.</p>
            <ListaPedidos key={`${sesion.usuario.id}:${consultaPedidos(filtros)}`} token={sesion.token} base={BASE} aplicados={filtros} personal />
          </>
        );
      }}
    </AccesoRestringido>
  );
}
