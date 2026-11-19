'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cerrarSesion, esPersonal, useSesion } from '@/lib/sesion';

export default function Encabezado() {
  const sesion = useSesion();
  const router = useRouter();

  function salir() {
    cerrarSesion();
    router.push('/');
  }

  return (
    <header className="encabezado">
      <div className="contenedor encabezado-fila">
        <Link href="/" className="marca">
          <span className="marca-icono" aria-hidden="true">🌾</span>
          <span>
            Tu Tienda Agropecuaria
            <small>de Confianza</small>
          </span>
        </Link>
        <nav aria-label="Principal">
          {esPersonal(sesion) && <Link href="/panel/clientes/">Clientes</Link>}
          {sesion?.usuario?.rol === 'ADMIN' && <Link href="/panel/bitacora/">Bitácora</Link>}
          {sesion ? (
            <>
              <span className="usuario-actual">{sesion.usuario.nombre}</span>
              <button type="button" className="enlace" onClick={salir}>Salir</button>
            </>
          ) : (
            <>
              <Link href="/registro/">Crear cuenta</Link>
              <Link href="/ingresar/">Ingresar</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
