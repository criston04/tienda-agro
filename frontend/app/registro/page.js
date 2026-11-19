'use client';

import Link from 'next/link';
import { useState } from 'react';
import FormularioCliente from '@/components/FormularioCliente';
import { guardarSesion } from '@/lib/sesion';

// HU01: como cliente criador, quiero registrarme en la plataforma
export default function Registro() {
  const [registrado, setRegistrado] = useState(null);

  function alRegistrar(resultado) {
    guardarSesion({ token: resultado.token, usuario: resultado.usuario });
    setRegistrado(resultado.cliente);
  }

  if (registrado) {
    return (
      <section className="tarjeta angosta">
        <h1>¡Cuenta creada!</h1>
        <p>Bienvenido(a), <strong>{registrado.nombreORazonSocial}</strong>{/[.!?…]$/.test(registrado.nombreORazonSocial.trimEnd()) ? '' : '.'}</p>
        {registrado.origenDatos === 'MANUAL' && (
          <p className="aviso advertencia">
            No pudimos verificar su documento en este momento. La tienda lo confirmará antes de su
            primer pedido.
          </p>
        )}
        <Link className="boton principal" href="/">Ir al inicio</Link>
      </section>
    );
  }

  return (
    <section className="tarjeta angosta">
      <h1>Crear mi cuenta</h1>
      <p className="subtitulo">
        Verificamos su documento con SUNAT o RENIEC para registrar su nombre correctamente.
      </p>
      <FormularioCliente conCuenta onRegistrado={alRegistrar} />
      <p className="ayuda centrada">
        ¿Ya tiene cuenta? <Link href="/ingresar/">Ingrese aquí</Link>
      </p>
    </section>
  );
}
