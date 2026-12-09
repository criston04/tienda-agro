'use client';

import { useEffect, useState } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import Campo from '@/components/Campo';
import { api } from '@/lib/api';
import { fechaCorta, soles } from '@/lib/formato';
import { useConsulta } from '@/lib/useConsulta';

const NUEVO = { idProducto: '', fechaEntrega: '', cupoTotal: '', precioUnitario: '' };
const ESTADOS = { ABIERTO: 'Abierto', CERRADO: 'Cerrado', CANCELADO: 'Cancelado' };

export default function PanelLotes() {
  return (
    <AccesoRestringido roles={['ADMIN']}>
      {({ token }) => <GestionLotes token={token} />}
    </AccesoRestringido>
  );
}

async function productosDeCategoria(id) {
  const resultado = await api(`/productos?categoria=${id}`);
  const paginas = Math.ceil(resultado.total / resultado.porPagina);
  const restantes = await Promise.all(
    Array.from({ length: Math.max(0, paginas - 1) }, (_, i) => api(`/productos?categoria=${id}&pagina=${i + 2}`))
  );
  return [resultado, ...restantes].flatMap(({ productos }) => productos);
}

function useProductosAnimales() {
  const [resultado, setResultado] = useState(null);
  useEffect(() => {
    let activo = true;
    async function cargar() {
      try {
        const { categorias } = await api('/categorias');
        const listas = await Promise.all(categorias
          .filter(({ tipoControl }) => tipoControl === 'LOTE_ANIMAL')
          .map(({ id }) => productosDeCategoria(id)));
        if (activo) setResultado({ productos: listas.flat() });
      } catch (error) {
        if (activo) setResultado({ error });
      }
    }
    cargar();
    return () => { activo = false; };
  }, []);
  return resultado;
}

function GestionLotes({ token }) {
  const consulta = useConsulta('/lotes?alcance=todos', token);
  const [formulario, setFormulario] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [errorForm, setErrorForm] = useState(null);
  const [errorFila, setErrorFila] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const lote = formulario?.lote;

  function abrir(lote = null) {
    setErrorForm(null);
    setErrorFila(null);
    setFormulario({ lote });
  }

  async function guardar(cuerpo) {
    setOcupado(true);
    setMensaje('');
    setErrorForm(null);
    try {
      await api(lote ? `/lotes/${lote.id}` : '/lotes', { metodo: lote ? 'PATCH' : 'POST', cuerpo, token });
      setFormulario(null);
      setMensaje(lote ? 'Lote actualizado.' : 'Lote programado.');
      consulta.recargar();
    } catch (error) {
      setErrorForm(error);
    } finally {
      setOcupado(false);
    }
  }

  async function cambiarEstado(lote, estado) {
    setOcupado(true);
    setMensaje('');
    setErrorFila(null);
    try {
      const { lote: actualizado } = await api(`/lotes/${lote.id}`, { metodo: 'PATCH', cuerpo: { estado }, token });
      setMensaje(`Nuevo estado del lote: ${ESTADOS[actualizado.estado].toLowerCase()}.`);
      if (formulario?.lote?.id === lote.id) setFormulario(null);
      consulta.recargar();
    } catch (error) {
      setErrorFila({ id: lote.id, error });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <div className="titulo-seccion">
        <h1>Gestión de lotes</h1>
        <button type="button" className="boton principal" disabled={ocupado} onClick={() => abrir()}>Programar lote</button>
      </div>
      {mensaje && <p className="aviso exito" role="status">{mensaje}</p>}
      {formulario && (
        <FormularioLote key={lote?.id ?? 'nuevo'} lote={lote} ocupado={ocupado} error={errorForm}
          alGuardar={guardar} alCerrar={() => setFormulario(null)} />
      )}
      {consulta.cargando && <p className="vacio" role="status">Cargando lotes…</p>}
      {consulta.error && <p className="aviso error" role="alert">{consulta.error.message}</p>}
      {consulta.datos?.lotes.length === 0 && <p className="vacio">Aún no hay lotes programados.</p>}
      {consulta.datos?.lotes.length > 0 && (
        <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Lotes programados">
          <table className="tabla tabla-apilable">
            <thead><tr><th>Producto</th><th>Entrega</th><th>Cupos</th><th>Precio unitario</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>
              {consulta.datos.lotes.map((lote) => {
                const error = errorFila?.id === lote.id ? errorFila.error : null;
                return (
                  <tr key={lote.id}>
                    <td data-etiqueta="Producto"><strong>{lote.producto.nombre}</strong></td>
                    <td data-etiqueta="Entrega" className="numero">{fechaCorta(lote.fechaEntrega)}</td>
                    <td data-etiqueta="Cupos"><div className="celda-valor">{lote.cupoDisponible} de {lote.cupoTotal} disponibles<small className="secundario">{lote.cupoReservado} reservados</small></div></td>
                    <td data-etiqueta="Precio unitario" className="numero">{soles(lote.precioUnitario)}</td>
                    <td data-etiqueta="Estado"><div className="celda-valor">
                      <span className={`insignia ${lote.vigente ? 'ok' : 'aviso-suave'}`}>{ESTADOS[lote.estado]}</span>
                      {lote.estado === 'ABIERTO' && !lote.vigente && <small className="secundario">Entrega vencida</small>}
                    </div></td>
                    <td className="celda-accion">
                      {lote.estado !== 'CANCELADO' && (
                        <div className="acciones">
                          <button type="button" className="boton pequeno secundario" disabled={ocupado} onClick={() => abrir(lote)}>Editar</button>
                          {lote.estado === 'ABIERTO' ? (
                            <button type="button" className="boton pequeno secundario" disabled={ocupado}
                              onClick={() => cambiarEstado(lote, 'CERRADO')}>Cerrar</button>
                          ) : (
                            <button type="button" className="boton pequeno secundario" disabled={ocupado}
                              onClick={() => cambiarEstado(lote, 'ABIERTO')}>Reabrir</button>
                          )}
                          <button type="button" className="boton pequeno secundario" disabled={ocupado}
                            onClick={() => cambiarEstado(lote, 'CANCELADO')}>Cancelar lote</button>
                        </div>
                      )}
                      {error && <p className="error-campo" role="alert">{error.campos.estado || error.message}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function ProductosAnimales({ valor, alCambiar, error }) {
  const datos = useProductosAnimales();
  return (
    <Campo id="lote-producto" etiqueta="Producto" value={valor} onChange={alCambiar} required error={error || datos?.error?.message}>
      <option value="">{!datos ? 'Cargando productos…' : 'Seleccione un producto'}</option>
      {datos?.productos?.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
    </Campo>
  );
}

function FormularioLote({ lote, ocupado, error, alGuardar, alCerrar }) {
  const [valores, setValores] = useState(lote ? {
    fechaEntrega: lote.fechaEntrega,
    cupoTotal: String(lote.cupoTotal),
    precioUnitario: String(lote.precioUnitario),
  } : NUEVO);
  const cambiar = (campo) => (e) => setValores({ ...valores, [campo]: e.target.value });
  const campos = error?.campos ?? {};
  const cuerpo = {
    fechaEntrega: valores.fechaEntrega,
    cupoTotal: Number(valores.cupoTotal),
    precioUnitario: Number(valores.precioUnitario),
  };
  const cambios = lote
    ? Object.fromEntries(Object.entries(cuerpo).filter(([campo, valor]) => valor !== lote[campo]))
    : { ...cuerpo, idProducto: Number(valores.idProducto) };

  return (
    <section className="tarjeta">
      <h2>{lote ? `Editar lote de ${lote.producto.nombre}` : 'Programar lote'}</h2>
      <form className="formulario" onSubmit={(e) => { e.preventDefault(); alGuardar(cambios); }}>
        <fieldset disabled={ocupado}>
          <div className="dos-columnas">
            {!lote && <ProductosAnimales valor={valores.idProducto} alCambiar={cambiar('idProducto')} error={campos.idProducto} />}
            <Campo id="lote-fecha" etiqueta="Fecha de entrega" type="date" required
              value={valores.fechaEntrega} onChange={cambiar('fechaEntrega')} error={campos.fechaEntrega} />
            <Campo id="lote-cupo" etiqueta="Cupo total" type="number" required min={1} max={100000} step={1}
              value={valores.cupoTotal} onChange={cambiar('cupoTotal')} error={campos.cupoTotal} />
            <Campo id="lote-precio" etiqueta="Precio unitario (S/)" type="number" required min="0.01" max="99999.99" step="0.01"
              value={valores.precioUnitario} onChange={cambiar('precioUnitario')} error={campos.precioUnitario} />
          </div>
          {error && <p className="aviso error" role="alert">{campos.general || error.message}</p>}
          <div className="acciones">
            <button type="submit" className="boton principal" disabled={Object.keys(cambios).length === 0}>{lote ? 'Guardar cambios' : 'Programar'}</button>
            <button type="button" className="boton secundario" onClick={alCerrar}>Cerrar formulario</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
