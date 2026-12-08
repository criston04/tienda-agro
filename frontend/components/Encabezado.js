'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { enlacesPanel } from '@/lib/navegacion';
import { cerrarSesion, esPersonal, useSesion } from '@/lib/sesion';

// Los enlaces del personal se agrupan en «Panel» para que la barra no crezca con cada módulo (RNF07).
export default function Encabezado() {
  const sesion = useSesion();
  const router = useRouter();
  const ruta = usePathname();
  const menu = useRef(null);

  // El menú se cierra al hacer clic fuera de él o al pulsar Escape.
  useEffect(() => {
    function cerrarSiFuera(e) {
      if (menu.current?.open && !menu.current.contains(e.target)) menu.current.open = false;
    }
    function cerrarConEscape(e) {
      if (e.key === 'Escape' && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector('summary')?.focus();
      }
    }
    document.addEventListener('pointerdown', cerrarSiFuera);
    document.addEventListener('keydown', cerrarConEscape);
    return () => {
      document.removeEventListener('pointerdown', cerrarSiFuera);
      document.removeEventListener('keydown', cerrarConEscape);
    };
  }, []);

  function salir() {
    cerrarSesion();
    router.push('/');
  }

  const enPanel = ruta?.startsWith('/panel/');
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
          <Link href="/catalogo/">Catálogo</Link>
          <Link href="/lotes/">Lotes</Link>
          {sesion && <Link href="/pedido/">Mi pedido</Link>}
          {sesion?.usuario?.rol === 'CLIENTE' && <Link href="/mis-pedidos/">Mis pedidos</Link>}
          {esPersonal(sesion) && (
            <details className="menu-panel" ref={menu}>
              <summary className={enPanel ? 'actual' : undefined}>Panel</summary>
              <div className="menu-panel-lista" onClick={(e) => { if (e.target.closest('a')) menu.current.open = false; }}>
                {enlacesPanel(sesion.usuario.rol).map(({ href, texto }) => (
                  <Link key={href} href={href} aria-current={ruta === href ? 'page' : undefined}>{texto}</Link>
                ))}
              </div>
            </details>
          )}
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
