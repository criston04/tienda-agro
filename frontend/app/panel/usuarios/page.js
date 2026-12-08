'use client';

import { useState } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import Campo from '@/components/Campo';
import Paginacion from '@/components/Paginacion';
import { api } from '@/lib/api';
import { fechaHora } from '@/lib/formato';
import { guardarSesion, leerSesion } from '@/lib/sesion';
import { useConsulta } from '@/lib/useConsulta';

const FILTROS = { buscar: '', rol: '', activo: '' };
const NUEVO = { nombre: '', email: '', password: '', rol: 'VENDEDOR' };
const ROLES = { CLIENTE: 'Cliente', VENDEDOR: 'Vendedor', ADMIN: 'Administrador' };

export default function PanelUsuarios() {
  return (
    <AccesoRestringido roles={['ADMIN']}>
      {(sesion) => <Usuarios key={sesion.usuario.id} sesion={sesion} />}
    </AccesoRestringido>
  );
}

function Usuarios({ sesion }) {
  const { token } = sesion;
  const [filtros, setFiltros] = useState(FILTROS);
  const [aplicados, setAplicados] = useState(FILTROS);
  const [pagina, setPagina] = useState(1);
  const [alta, setAlta] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [errorAlta, setErrorAlta] = useState(null);
  const [errorFila, setErrorFila] = useState(null);

  const params = new URLSearchParams({ pagina });
  for (const [campo, valor] of Object.entries(aplicados)) {
    if (valor) params.set(campo, valor);
  }
  const { datos, error, cargando, recargar } = useConsulta(`/usuarios?${params}`, token);
  const cambiarFiltro = (campo) => (e) => setFiltros({ ...filtros, [campo]: e.target.value });
  const cambiarAlta = (campo) => (e) => setAlta({ ...alta, [campo]: e.target.value });

  function filtrar(e) {
    e.preventDefault();
    setErrorFila(null);
    setAplicados({ ...filtros, buscar: filtros.buscar.trim() });
    setPagina(1);
  }

  async function crear(e) {
    e.preventDefault();
    setOcupado(true);
    setMensaje('');
    setErrorAlta(null);
    try {
      const { usuario } = await api('/usuarios', { metodo: 'POST', cuerpo: alta, token });
      setAlta(null);
      setMensaje(`Cuenta creada para ${usuario.nombre}.`);
      setPagina(1);
      recargar();
    } catch (err) {
      setErrorAlta(err);
    } finally {
      setOcupado(false);
    }
  }

  async function cambiar(id, cuerpo) {
    setOcupado(true);
    setMensaje('');
    setErrorFila(null);
    try {
      const { usuario } = await api(`/usuarios/${id}`, { metodo: 'PATCH', cuerpo, token });
      if (id === sesion.usuario.id && cuerpo.rol && leerSesion()?.token === token) {
        guardarSesion({ token, usuario: { ...sesion.usuario, rol: usuario.rol } });
      }
      setMensaje(`Cuenta de ${usuario.nombre} actualizada.`);
      recargar();
    } catch (err) {
      setErrorFila({ id, error: err });
    } finally {
      setOcupado(false);
    }
  }

  const camposAlta = errorAlta?.campos ?? {};
  return (
    <>
      <div className="titulo-seccion">
        <h1>Cuentas de usuario</h1>
        <button type="button" className="boton principal" disabled={ocupado} onClick={() => {
          setAlta(alta ? null : NUEVO);
          setErrorAlta(null);
        }}>{alta ? 'Cerrar formulario' : 'Crear cuenta de personal'}</button>
      </div>
      {mensaje && <p className="aviso exito" role="status">{mensaje}</p>}
      {alta && (
        <section className="tarjeta">
          <h2>Alta de personal</h2>
          <form className="formulario" onSubmit={crear}>
            <fieldset disabled={ocupado}>
              <div className="dos-columnas">
                <Campo id="usuario-nombre" etiqueta="Nombre" required minLength={3} maxLength={200} value={alta.nombre}
                  onChange={cambiarAlta('nombre')} error={camposAlta.nombre} />
                <Campo id="usuario-email" etiqueta="Correo electrónico" type="email" autoComplete="off" required
                  maxLength={120} value={alta.email} onChange={cambiarAlta('email')}
                  error={camposAlta.email || (errorAlta?.tipo === 'DUPLICADO' ? errorAlta.message : undefined)} />
                <Campo id="usuario-password" etiqueta="Contraseña" type="password" autoComplete="new-password"
                  required minLength={8} maxLength={72} value={alta.password} onChange={cambiarAlta('password')} error={camposAlta.password} />
                <Campo id="usuario-rol" etiqueta="Rol" value={alta.rol} onChange={cambiarAlta('rol')} error={camposAlta.rol}>
                  <option value="VENDEDOR">Vendedor</option>
                  <option value="ADMIN">Administrador</option>
                </Campo>
              </div>
              {errorAlta && <p className="aviso error" role="alert">{errorAlta.message}</p>}
              <div className="acciones">
                <button type="submit" className="boton principal">Crear cuenta</button>
              </div>
            </fieldset>
          </form>
        </section>
      )}
      <form className="tarjeta filtros" onSubmit={filtrar}>
        <Campo id="buscar-usuario" etiqueta="Buscar por nombre o correo" type="search" maxLength={100}
          value={filtros.buscar} onChange={cambiarFiltro('buscar')} />
        <Campo id="filtro-rol" etiqueta="Rol" value={filtros.rol} onChange={cambiarFiltro('rol')} error={error?.campos?.rol}>
          <option value="">Todos</option>
          {Object.entries(ROLES).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </Campo>
        <Campo id="filtro-activo" etiqueta="Estado" value={filtros.activo} onChange={cambiarFiltro('activo')} error={error?.campos?.activo}>
          <option value="">Todos</option><option value="true">Activas</option><option value="false">Inactivas</option>
        </Campo>
        <button className="boton principal" type="submit" disabled={ocupado}>Filtrar</button>
      </form>
      {error && <p className="aviso error" role="alert">{error.message}</p>}
      {cargando && <p className="vacio" role="status">Cargando cuentas…</p>}
      {datos && (
        <>
          {datos.usuarios.length === 0 ? <p className="vacio">No hay cuentas para estos filtros.</p> : (
            <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Cuentas de usuario">
              <table className="tabla">
                <thead><tr><th>Cuenta</th><th>Rol</th><th>Estado</th><th>Registro</th><th>Acciones</th></tr></thead>
                <tbody>
                  {datos.usuarios.map((usuario) => {
                    const otroRol = usuario.rol === 'ADMIN' ? 'VENDEDOR' : 'ADMIN';
                    const errorUsuario = errorFila?.id === usuario.id ? errorFila.error : null;
                    return (
                      <tr key={usuario.id}>
                        <td>{usuario.nombre}<small className="secundario">{usuario.email}</small></td>
                        <td>{ROLES[usuario.rol]}</td>
                        <td><span className={`insignia ${usuario.activo ? 'ok' : 'aviso-suave'}`}>{usuario.activo ? 'Activa' : 'Inactiva'}</span></td>
                        <td className="numero">{fechaHora(usuario.fechaRegistro)}</td>
                        <td>
                          <div className="acciones">
                            {usuario.rol !== 'CLIENTE' && (
                              <button type="button" className="boton pequeno secundario" disabled={ocupado}
                                onClick={() => cambiar(usuario.id, { rol: otroRol })}>Cambiar a {ROLES[otroRol].toLowerCase()}</button>
                            )}
                            <button type="button" className="boton pequeno secundario" disabled={ocupado}
                              onClick={() => cambiar(usuario.id, { activo: !usuario.activo })}>{usuario.activo ? 'Desactivar' : 'Activar'}</button>
                          </div>
                          {errorUsuario && <p className="error-campo" role="alert">{errorUsuario.campos.rol || errorUsuario.campos.activo || errorUsuario.message}</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Paginacion resultado={datos} alCambiar={(numero) => { setErrorFila(null); setPagina(numero); }} />
        </>
      )}
    </>
  );
}
