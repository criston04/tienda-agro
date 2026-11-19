'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { guardarSesion } from '@/lib/sesion';

// HU02: iniciar sesión de forma segura (RF02)
export default function Ingresar() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(evento) {
    evento.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const r = await api('/auth/login', { metodo: 'POST', cuerpo: { email, password } });
      guardarSesion(r);
      router.push(['VENDEDOR', 'ADMIN'].includes(r.usuario.rol) ? '/panel/clientes/' : '/');
    } catch (err) {
      setError(err.message);
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta angosta">
      <h1>Ingresar</h1>
      <form className="formulario" onSubmit={enviar}>
        <div className="campo">
          <label htmlFor="email">Correo electrónico</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="password">Contraseña</label>
          <input
            id="password" type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <p className="aviso error" role="alert">{error}</p>}
        <button className="boton principal" type="submit" disabled={ocupado}>
          {ocupado ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
      <p className="ayuda centrada">
        ¿Es criador y no tiene cuenta? <Link href="/registro/">Créela aquí</Link>
      </p>
    </section>
  );
}
