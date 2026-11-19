'use client';

import Link from 'next/link';
import { useSesion } from '@/lib/sesion';

/**
 * Muestra el contenido solo a los roles indicados. Es una comodidad de interfaz:
 * la protección real la hace el backend con JWT y roles (RNF01).
 */
export default function AccesoRestringido({ roles, children, mensajeIngreso = 'Esta sección es para el personal de la tienda.' }) {
  const sesion = useSesion();

  if (!sesion) {
    return (
      <section className="tarjeta angosta">
        <h1>Inicie sesión</h1>
        <p>{mensajeIngreso}</p>
        <Link className="boton principal" href="/ingresar/">Ingresar</Link>
      </section>
    );
  }
  if (!roles.includes(sesion.usuario.rol)) {
    return (
      <section className="tarjeta angosta">
        <h1>Sin permiso</h1>
        <p>Su usuario no tiene acceso a esta sección.</p>
        <Link className="boton secundario" href="/">Volver al inicio</Link>
      </section>
    );
  }
  return children(sesion);
}
