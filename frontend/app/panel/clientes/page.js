'use client';

import { useCallback, useEffect, useState } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import FormularioCliente from '@/components/FormularioCliente';
import { api } from '@/lib/api';
import { etiquetaRubro, rucHabilitado } from '@/lib/catalogos';

// RF03: gestión de clientes por el personal (vendedor y administrador)
export default function PanelClientes() {
  return (
    <AccesoRestringido roles={['VENDEDOR', 'ADMIN']}>
      {(sesion) => <GestionClientes token={sesion.token} />}
    </AccesoRestringido>
  );
}

function GestionClientes({ token }) {
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState(null);
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const [reverificando, setReverificando] = useState(null);

  const cargar = useCallback(async (texto, numPagina) => {
    setError(null);
    try {
      const parametros = new URLSearchParams({ pagina: String(numPagina) });
      if (texto.trim()) parametros.set('buscar', texto.trim());
      setResultado(await api(`/clientes?${parametros}`, { token }));
    } catch (err) {
      setError(err.message);
    }
  }, [token]);

  useEffect(() => {
    const espera = setTimeout(() => cargar(buscar, pagina), 250);
    return () => clearTimeout(espera);
  }, [buscar, pagina, cargar]);

  async function reverificar(cliente) {
    setReverificando(cliente.id);
    setMensaje(null);
    try {
      const r = await api(`/clientes/${cliente.id}/reverificar`, { metodo: 'POST', token });
      setMensaje({ tipo: 'exito', texto: `${r.cliente.nombreORazonSocial}: datos confirmados con SUNAT/RENIEC.` });
      await cargar(buscar, pagina);
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err.message });
    } finally {
      setReverificando(null);
    }
  }

  function alRegistrar({ cliente }) {
    setMostrarFormulario(false);
    setMensaje({ tipo: 'exito', texto: `Cliente ${cliente.nombreORazonSocial} registrado.` });
    setPagina(1);
    cargar(buscar, 1);
  }

  const totalPaginas = resultado ? Math.max(1, Math.ceil(resultado.total / resultado.porPagina)) : 1;

  return (
    <>
      <div className="titulo-seccion">
        <h1>Clientes</h1>
        <button type="button" className="boton principal" onClick={() => setMostrarFormulario((v) => !v)}>
          {mostrarFormulario ? 'Cerrar formulario' : 'Registrar cliente'}
        </button>
      </div>

      {mostrarFormulario && (
        <section className="tarjeta">
          <h2>Registro en mostrador</h2>
          <FormularioCliente token={token} onRegistrado={alRegistrar} />
        </section>
      )}

      {mensaje && <p className={`aviso ${mensaje.tipo}`} role="status">{mensaje.texto}</p>}

      <div className="campo buscador">
        <label htmlFor="buscar">Buscar por documento o nombre</label>
        <input
          id="buscar" type="search" value={buscar} placeholder="Ej.: 20552103816 o AGROLIGHT"
          onChange={(e) => { setBuscar(e.target.value); setPagina(1); }}
        />
      </div>

      {error && <p className="aviso error" role="alert">{error}</p>}

      {resultado && (
        resultado.clientes.length === 0 ? (
          <p className="vacio">{buscar ? 'Ningún cliente coincide con la búsqueda.' : 'Aún no hay clientes registrados.'}</p>
        ) : (
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Clientes">
            <table className="tabla tabla-apilable">
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Nombre o razón social</th>
                  <th>SUNAT</th>
                  <th>Rubro</th>
                  <th>Verificación</th>
                  <th><span className="solo-lector">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {resultado.clientes.map((c) => (
                  <tr key={c.id}>
                    <td data-etiqueta="Documento" className="numero">
                      <span className="etiqueta-doc">{c.tipoDocumento}</span> {c.numeroDocumento}
                    </td>
                    <td data-etiqueta="Nombre o razón social"><div className="celda-valor">
                      {c.nombreORazonSocial}
                      {c.telefono && <small className="secundario">{c.telefono}</small>}
                    </div></td>
                    <td data-etiqueta="SUNAT">
                      {c.tipoDocumento === 'RUC' && c.estadoSunat ? (
                        <span className={`insignia ${rucHabilitado(c.estadoSunat, c.condicionSunat) ? 'ok' : 'alerta'}`}>
                          {c.estadoSunat} · {c.condicionSunat}
                        </span>
                      ) : '—'}
                    </td>
                    <td data-etiqueta="Rubro">{etiquetaRubro(c.rubroPecuario)}</td>
                    <td data-etiqueta="Verificación">
                      {c.origenDatos === 'MANUAL' ? (
                        <span className="insignia alerta">Sin verificar</span>
                      ) : c.requiereReverificacion ? (
                        <span className="insignia aviso-suave">Vencida</span>
                      ) : (
                        <span className="insignia ok">Vigente</span>
                      )}
                    </td>
                    <td className="celda-accion">
                      <button
                        type="button" className="boton pequeno secundario"
                        disabled={reverificando !== null} onClick={() => reverificar(c)}
                      >
                        {reverificando === c.id ? 'Consultando…' : 'Reverificar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {resultado && totalPaginas > 1 && (
        <nav className="paginacion" aria-label="Páginas">
          <button type="button" className="boton pequeno secundario" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span>Página {pagina} de {totalPaginas}</span>
          <button type="button" className="boton pequeno secundario" disabled={pagina >= totalPaginas} onClick={() => setPagina(pagina + 1)}>Siguiente</button>
        </nav>
      )}
    </>
  );
}
