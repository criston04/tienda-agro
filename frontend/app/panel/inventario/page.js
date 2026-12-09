'use client';

import { useState } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import Campo from '@/components/Campo';
import FormularioAjuste from '@/components/FormularioAjuste';
import FormularioEntrada from '@/components/FormularioEntrada';
import Paginacion from '@/components/Paginacion';
import { fechaCorta, fechaHora } from '@/lib/formato';
import {
  cantidadConSigno, describirExistencia, ETIQUETAS_NIVEL, etiquetaMovimiento, nivelVencimiento, productosDeStock,
  rutaExistencias, rutaMovimientos, textoVencimiento, TIPOS_MOVIMIENTO,
} from '@/lib/inventario';
import { useProductosPanel } from '@/lib/productosPanel';
import { useConsulta } from '@/lib/useConsulta';

const VISTAS = { existencias: 'Existencias', alertas: 'Alertas', kardex: 'Kárdex' };
const KARDEX = { producto: '', tipo: '', desde: '', hasta: '' };
const CLASE_NIVEL = { vencido: 'alerta', 'por-vencer': 'aviso-suave', ok: 'ok' };

// P14: inventario del personal (RF12, HU011; RN02, RN03). El ajuste solo se ofrece al ADMIN.
export default function PanelInventario() {
  return (
    <AccesoRestringido roles={['VENDEDOR', 'ADMIN']}>
      {(sesion) => <Inventario key={sesion.usuario.id} sesion={sesion} />}
    </AccesoRestringido>
  );
}

function Inventario({ sesion }) {
  const { token } = sesion;
  const esAdmin = sesion.usuario.rol === 'ADMIN';
  const [vista, setVista] = useState('existencias');
  const [revision, setRevision] = useState(0);
  const [mensaje, setMensaje] = useState('');
  const [entrada, setEntrada] = useState(null);
  const [ajuste, setAjuste] = useState(null);
  const [filtroExistencias, setFiltroExistencias] = useState({ producto: '', conSinSaldo: false });
  const [filtroKardex, setFiltroKardex] = useState({ ...KARDEX, existencia: null, pagina: 1 });
  const alertas = useConsulta('/inventario/alertas', token);
  const { productos, error: errorProductos } = useProductosPanel({ token, todos: esAdmin });
  const deStock = productosDeStock(productos);

  function abrirEntrada(idProducto = '') {
    setAjuste(null);
    setMensaje('');
    setEntrada({ idProducto });
  }

  function abrirAjuste(existencia, inicial = {}) {
    setEntrada(null);
    setMensaje('');
    setAjuste({ existencia, inicial });
  }

  function cambiosGuardados(texto) {
    setEntrada(null);
    setAjuste(null);
    setMensaje(texto);
    setRevision((valor) => valor + 1);
    alertas.recargar();
  }

  function verKardex(existencia) {
    setFiltroKardex({ ...KARDEX, producto: String(existencia.producto?.id ?? ''), existencia, pagina: 1 });
    setVista('kardex');
  }

  const datosAlertas = alertas.datos;
  const totalPorVencer = datosAlertas?.porVencer.length ?? null;
  const totalBajoMinimo = datosAlertas?.bajoMinimo.length ?? null;

  return (
    <>
      <div className="titulo-seccion">
        <h1>Inventario</h1>
        <button type="button" className="boton principal" onClick={() => (entrada ? setEntrada(null) : abrirEntrada())}>
          {entrada ? 'Cerrar formulario' : 'Registrar entrada'}
        </button>
      </div>
      <p className="subtitulo">Existencias por lote y vencimiento, alertas de vencimiento (RN03) y de stock mínimo, y el kárdex de movimientos.</p>
      {mensaje && <p className="aviso exito" role="status">{mensaje}</p>}
      {errorProductos && <p className="aviso error" role="alert">{errorProductos.message}</p>}
      {entrada && (
        <FormularioEntrada key={`entrada-${entrada.idProducto}`} token={token} productos={productos}
          idProductoInicial={entrada.idProducto} alCerrar={() => setEntrada(null)}
          alRegistrar={({ existencia, movimiento }) => {
            const nivel = nivelVencimiento(existencia.diasParaVencer, datosAlertas?.diasMinimos);
            cambiosGuardados(
              `Entrada registrada: ${cantidadConSigno(movimiento.cantidad)} ${existencia.producto?.unidadMedida ?? ''} de `
              + `${existencia.producto?.nombre ?? 'producto'} (${describirExistencia(existencia)}). Saldo de esa existencia: ${existencia.cantidad}.`
              + (nivel === 'vencido' || nivel === 'por-vencer' ? ' Atención: esta existencia aparece en las alertas por vencer.' : ''),
            );
          }} />
      )}
      {ajuste && esAdmin && (
        <FormularioAjuste key={`ajuste-${ajuste.existencia.id}`} token={token} existencia={ajuste.existencia}
          inicial={ajuste.inicial} alCerrar={() => setAjuste(null)}
          alRegistrar={({ existencia, movimiento }) => cambiosGuardados(
            `Ajuste registrado: ${cantidadConSigno(movimiento.cantidad)} en ${existencia.producto?.nombre ?? 'la existencia'} `
            + `(${describirExistencia(existencia)}). Nuevo saldo: ${existencia.cantidad}.`,
          )} />
      )}

      <div className="indicadores">
        <div className={`indicador${totalPorVencer ? ' alerta' : ''}`}>
          <span>Existencias vencidas o por vencer</span>
          <strong>{totalPorVencer ?? '—'}</strong>
        </div>
        <div className={`indicador${totalBajoMinimo ? ' alerta' : ''}`}>
          <span>Productos bajo stock mínimo</span>
          <strong>{totalBajoMinimo ?? '—'}</strong>
        </div>
        <div className="indicador">
          <span>Días mínimos para vender</span>
          <strong>{datosAlertas?.diasMinimos ?? '—'}</strong>
        </div>
      </div>

      <div className="pestanas" role="tablist" aria-label="Secciones del inventario">
        {Object.entries(VISTAS).map(([clave, texto]) => (
          <button key={clave} type="button" role="tab" id={`pestana-${clave}`} aria-selected={vista === clave}
            aria-controls={`panel-${clave}`} className={vista === clave ? 'activa' : ''} onClick={() => setVista(clave)}>
            {texto}
            {clave === 'alertas' && datosAlertas && (totalPorVencer + totalBajoMinimo > 0)
              && <span className="contador">{totalPorVencer + totalBajoMinimo}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${vista}`} aria-labelledby={`pestana-${vista}`}>
        {vista === 'existencias' && (
          <Existencias key={revision} token={token} productos={deStock} esAdmin={esAdmin} filtro={filtroExistencias}
            alFiltrar={setFiltroExistencias} alAjustar={abrirAjuste} alVerKardex={verKardex}
            diasMinimos={datosAlertas?.diasMinimos} />
        )}
        {vista === 'alertas' && (
          <Alertas consulta={alertas} esAdmin={esAdmin} alAjustar={abrirAjuste} alRegistrarEntrada={abrirEntrada} />
        )}
        {vista === 'kardex' && (
          <Kardex key={revision} token={token} productos={deStock} filtro={filtroKardex} alFiltrar={setFiltroKardex} />
        )}
      </div>
    </>
  );
}

function Existencias({ token, productos, esAdmin, filtro, alFiltrar, alAjustar, alVerKardex, diasMinimos }) {
  const [borrador, setBorrador] = useState(filtro);
  const { datos, error, cargando, recargar } = useConsulta(rutaExistencias(filtro), token);

  function filtrar(e) {
    e.preventDefault();
    alFiltrar(borrador);
  }

  return (
    <>
      <form className="tarjeta filtros" onSubmit={filtrar} aria-label="Filtros de existencias">
        <Campo id="existencias-producto" etiqueta="Producto" value={borrador.producto}
          onChange={(e) => setBorrador({ ...borrador, producto: e.target.value })} error={error?.campos?.producto}>
          <option value="">Todos los productos</option>
          {productos.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
        </Campo>
        <label className="casilla" htmlFor="existencias-agotadas">
          <input id="existencias-agotadas" type="checkbox" checked={borrador.conSinSaldo}
            onChange={(e) => setBorrador({ ...borrador, conSinSaldo: e.target.checked })} />
          Incluir existencias agotadas
        </label>
        <button className="boton principal" type="submit">Filtrar</button>
      </form>
      {error && (
        <div className="aviso error" role="alert">
          <p>{error.message}</p>
          <button type="button" className="boton pequeno secundario" onClick={recargar}>Reintentar</button>
        </div>
      )}
      {cargando && <p className="vacio" role="status">Cargando existencias…</p>}
      {datos && (datos.existencias.length === 0 ? <p className="vacio">No hay existencias para estos filtros.</p> : (
        <>
          <p className="ayuda">Orden: producto y primero lo que vence antes (FEFO). «Vendible» aplica la regla de los {diasMinimos ?? 15} días (RN03).</p>
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Existencias">
            <table className="tabla tabla-apilable">
              <thead>
                <tr><th>Producto</th><th>Lote</th><th>Vencimiento</th><th>Saldo</th><th>Vendible</th>
                  <th><span className="solo-lector">Acciones</span></th></tr>
              </thead>
              <tbody>
                {datos.existencias.map((existencia) => {
                  const nivel = nivelVencimiento(existencia.diasParaVencer, diasMinimos);
                  return (
                    <tr key={existencia.id} className={`nivel-${nivel}`}>
                      <td data-etiqueta="Producto">{existencia.producto.nombre}<small className="secundario">{existencia.producto.unidadMedida}</small></td>
                      <td data-etiqueta="Lote" className="codigo">{existencia.loteFabricante}</td>
                      <td data-etiqueta="Vencimiento" className="numero">
                        {existencia.fechaVencimiento ? fechaCorta(existencia.fechaVencimiento) : '—'}
                        {nivel !== 'sin-vencimiento' && (
                          <small className="secundario"><span className={`insignia ${CLASE_NIVEL[nivel]}`}>{ETIQUETAS_NIVEL[nivel]}</span> {textoVencimiento(existencia.diasParaVencer)}</small>
                        )}
                      </td>
                      <td data-etiqueta="Saldo" className="numero"><strong>{existencia.cantidad}</strong></td>
                      <td data-etiqueta="Vendible">
                        <span className={`insignia ${existencia.vendible ? 'ok' : 'alerta'}`}>{existencia.vendible ? 'Sí' : 'No'}</span>
                      </td>
                      <td className="celda-accion">
                        <div className="acciones">
                          <button type="button" className="boton pequeno secundario" onClick={() => alVerKardex(existencia)}
                            aria-label={`Ver kárdex de ${existencia.producto.nombre}, lote ${existencia.loteFabricante}`}>Kárdex</button>
                          {esAdmin && (
                            <button type="button" className="boton pequeno secundario" onClick={() => alAjustar(existencia)}
                              aria-label={`Ajustar ${existencia.producto.nombre}, lote ${existencia.loteFabricante}`}>Ajustar</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ))}
    </>
  );
}

function Alertas({ consulta, esAdmin, alAjustar, alRegistrarEntrada }) {
  const { datos, error, cargando, recargar } = consulta;
  if (error) {
    return (
      <div className="aviso error" role="alert">
        <p>{error.message}</p>
        <button type="button" className="boton pequeno secundario" onClick={recargar}>Reintentar</button>
      </div>
    );
  }
  if (cargando || !datos) return <p className="vacio" role="status">Cargando alertas…</p>;
  const { porVencer, bajoMinimo, diasMinimos } = datos;

  return (
    <>
      <section className="tarjeta" aria-labelledby="alertas-vencimiento">
        <h2 id="alertas-vencimiento">Vencidas o por vencer (menos de {diasMinimos} días)</h2>
        <p className="ayuda">Estas existencias ya no se venden (RN03). Retírelas del anaquel o regístrelas como baja.</p>
        {porVencer.length === 0 ? <p className="vacio">No hay existencias por vencer.</p> : (
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Existencias por vencer">
            <table className="tabla tabla-apilable">
              <thead><tr><th>Producto</th><th>Lote</th><th>Vencimiento</th><th>Saldo</th>{esAdmin && <th><span className="solo-lector">Acciones</span></th>}</tr></thead>
              <tbody>
                {porVencer.map((alerta) => {
                  const nivel = nivelVencimiento(alerta.diasParaVencer, diasMinimos);
                  const existencia = {
                    id: alerta.idExistencia, producto: alerta.producto, loteFabricante: alerta.loteFabricante,
                    fechaVencimiento: alerta.fechaVencimiento, cantidad: alerta.cantidad,
                  };
                  return (
                    <tr key={alerta.idExistencia} className={`nivel-${nivel}`}>
                      <td data-etiqueta="Producto">{alerta.producto.nombre}</td>
                      <td data-etiqueta="Lote" className="codigo">{alerta.loteFabricante}</td>
                      <td data-etiqueta="Vencimiento" className="numero">
                        {fechaCorta(alerta.fechaVencimiento)}
                        <small className="secundario"><span className={`insignia ${CLASE_NIVEL[nivel]}`}>{ETIQUETAS_NIVEL[nivel]}</span> {textoVencimiento(alerta.diasParaVencer)}</small>
                      </td>
                      <td data-etiqueta="Saldo" className="numero"><strong>{alerta.cantidad}</strong></td>
                      {esAdmin && (
                        <td className="celda-accion">
                          <button type="button" className="boton pequeno secundario"
                            onClick={() => alAjustar(existencia, {
                              cantidad: String(-alerta.cantidad),
                              motivo: nivel === 'vencido' ? 'Baja por producto vencido' : 'Retiro por vencimiento próximo',
                            })}>Dar de baja</button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="tarjeta" aria-labelledby="alertas-minimo">
        <h2 id="alertas-minimo">Bajo stock mínimo</h2>
        <p className="ayuda">Se compara el stock vendible (sin lo vencido ni lo que vence en menos de {diasMinimos} días) con el mínimo de cada producto.</p>
        {bajoMinimo.length === 0 ? <p className="vacio">Ningún producto está bajo su stock mínimo.</p> : (
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Productos bajo stock mínimo">
            <table className="tabla tabla-apilable">
              <thead><tr><th>Producto</th><th>Stock vendible</th><th>Stock mínimo</th><th>Faltan</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
              <tbody>
                {bajoMinimo.map((alerta) => (
                  <tr key={alerta.idProducto}>
                    <td data-etiqueta="Producto">{alerta.nombre}<small className="secundario">{alerta.unidadMedida}</small></td>
                    <td data-etiqueta="Stock vendible" className="numero"><strong>{alerta.stockVendible}</strong></td>
                    <td data-etiqueta="Stock mínimo" className="numero">{alerta.stockMinimo}</td>
                    <td data-etiqueta="Faltan" className="numero">{alerta.stockMinimo - alerta.stockVendible}</td>
                    <td className="celda-accion">
                      <button type="button" className="boton pequeno secundario" onClick={() => alRegistrarEntrada(String(alerta.idProducto))}>
                        Registrar entrada
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function Kardex({ token, productos, filtro, alFiltrar }) {
  const [borrador, setBorrador] = useState(filtro);
  const { existencia, ...aplicados } = filtro;
  const { datos, error, cargando, recargar } = useConsulta(rutaMovimientos({ ...aplicados, existencia: existencia?.id }), token);
  const campos = error?.campos ?? {};
  const cambiar = (campo) => (e) => setBorrador({ ...borrador, [campo]: e.target.value });

  function filtrar(e) {
    e.preventDefault();
    // Si cambia el producto, el filtro por existencia ya no aplica.
    const mismaExistencia = existencia && borrador.producto === String(existencia.producto?.id ?? '');
    alFiltrar({ ...borrador, existencia: mismaExistencia ? existencia : null, pagina: 1 });
  }

  return (
    <>
      <form className="tarjeta filtros" onSubmit={filtrar} aria-label="Filtros del kárdex">
        <Campo id="kardex-producto" etiqueta="Producto" value={borrador.producto} onChange={cambiar('producto')} error={campos.producto}>
          <option value="">Todos los productos</option>
          {productos.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
        </Campo>
        <Campo id="kardex-tipo" etiqueta="Tipo" value={borrador.tipo} onChange={cambiar('tipo')} error={campos.tipo}>
          <option value="">Todos</option>
          {Object.entries(TIPOS_MOVIMIENTO).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </Campo>
        <Campo id="kardex-desde" etiqueta="Desde" type="date" value={borrador.desde} onChange={cambiar('desde')} error={campos.desde} />
        <Campo id="kardex-hasta" etiqueta="Hasta" type="date" value={borrador.hasta} onChange={cambiar('hasta')} error={campos.hasta} />
        <button className="boton principal" type="submit">Filtrar</button>
      </form>
      {existencia && (
        <p className="aviso advertencia">
          Solo los movimientos de {existencia.producto?.nombre}, {describirExistencia(existencia)}.{' '}
          <button type="button" className="boton pequeno secundario" onClick={() => alFiltrar({ ...filtro, existencia: null, pagina: 1 })}>
            Ver todo el producto
          </button>
        </p>
      )}
      {error && (
        <div className="aviso error" role="alert">
          <p>{error.message}</p>
          {Object.keys(campos).length === 0 && <button type="button" className="boton pequeno secundario" onClick={recargar}>Reintentar</button>}
        </div>
      )}
      {cargando && <p className="vacio" role="status">Cargando movimientos…</p>}
      {datos && (datos.movimientos.length === 0 ? <p className="vacio">No hay movimientos para estos filtros.</p> : (
        <>
          <p className="ayuda">{datos.total === 1 ? '1 movimiento' : `${datos.total} movimientos`}, del más reciente al más antiguo.</p>
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Kárdex">
            <table className="tabla tabla-apilable">
              <thead>
                <tr><th>Fecha y hora</th><th>Producto</th><th>Lote</th><th>Tipo</th><th>Cantidad</th><th>Pedido</th><th>Usuario</th><th>Motivo</th></tr>
              </thead>
              <tbody>
                {datos.movimientos.map((movimiento) => (
                  <tr key={movimiento.id}>
                    <td data-etiqueta="Fecha y hora" className="numero">{fechaHora(movimiento.fechaHora)}</td>
                    <td data-etiqueta="Producto">{movimiento.producto?.nombre}</td>
                    <td data-etiqueta="Lote" className="codigo">{movimiento.existencia?.loteFabricante}</td>
                    <td data-etiqueta="Tipo"><span className={`insignia movimiento-${movimiento.tipo.toLowerCase()}`}>{etiquetaMovimiento(movimiento.tipo)}</span></td>
                    <td data-etiqueta="Cantidad" className={`numero ${movimiento.cantidad < 0 ? 'negativo' : 'positivo'}`}>{cantidadConSigno(movimiento.cantidad)}</td>
                    <td data-etiqueta="Pedido" className="codigo">{movimiento.codigoPedido ?? '—'}</td>
                    <td data-etiqueta="Usuario">{movimiento.usuario ?? '—'}</td>
                    <td data-etiqueta="Motivo" className="detalle">{movimiento.motivo ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion resultado={datos} alCambiar={(pagina) => alFiltrar({ ...filtro, pagina })} />
        </>
      ))}
    </>
  );
}
