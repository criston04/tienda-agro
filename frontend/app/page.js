'use client';

import Link from 'next/link';
import { esPersonal, useSesion } from '@/lib/sesion';

export default function Inicio() {
  const sesion = useSesion();

  return (
    <>
      <section className="portada">
        <h1>Tu Tienda Agropecuaria de Confianza</h1>
        <p>
          Insumos, fármacos veterinarios y lotes de pollitos BB y conejos de recría para productores
          y criadores de la región.
        </p>
      </section>

      {sesion ? (
        <section className="tarjeta">
          <h2>Hola, {sesion.usuario.nombre}</h2>
          {esPersonal(sesion) ? (
            <Link className="boton principal" href="/panel/clientes/">Ir a la gestión de clientes</Link>
          ) : (
            <p>
              Su cuenta está activa. El catálogo y la reserva de lotes estarán disponibles en la
              siguiente versión del sistema.
            </p>
          )}
        </section>
      ) : (
        <div className="rejilla-dos">
          <section className="tarjeta">
            <h2>Soy criador o productor</h2>
            <p>Cree su cuenta con su DNI o RUC para reservar pollitos y comprar insumos.</p>
            <Link className="boton principal" href="/registro/">Crear mi cuenta</Link>
          </section>
          <section className="tarjeta">
            <h2>Ya tengo cuenta</h2>
            <p>Clientes y personal de la tienda ingresan con su correo y contraseña.</p>
            <Link className="boton secundario" href="/ingresar/">Ingresar</Link>
          </section>
        </div>
      )}
    </>
  );
}
