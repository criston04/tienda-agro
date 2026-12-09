'use client';

import { useEffect, useState } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import Campo from '@/components/Campo';
import EditorFicha from '@/components/EditorFicha';
import FormularioProducto from '@/components/FormularioProducto';
import { api } from '@/lib/api';
import {
  cuerpoCategoria, erroresFicha, etiquetaTipoControl, fichaParaEnviar, TIPOS_CONTROL, valoresDeCategoria,
} from '@/lib/catalogoAdmin';
import { soles } from '@/lib/formato';
import { useProductosPanel } from '@/lib/productosPanel';
import { useConsulta } from '@/lib/useConsulta';

// P15: mantenimiento del catálogo (RF04, RF05, HU011, RNF05). Solo ADMIN; lo inactivo se ve con alcance=todos.
export default function PanelCatalogo() {
  return (
    <AccesoRestringido roles={['ADMIN']}>
      {(sesion) => <Catalogo key={sesion.usuario.id} token={sesion.token} />}
    </AccesoRestringido>
  );
}

function Catalogo({ token }) {
  const categorias = useConsulta('/categorias?alcance=todos', token);
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [revision, setRevision] = useState(0);
  const productos = useProductosPanel({ token, todos: true, categoria: filtroCategoria || null, revision });
  const [formulario, setFormulario] = useState(null); // { tipo: 'categoria' | 'producto' | 'ficha', dato }
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [errorFila, setErrorFila] = useState(null);
  const lista = categorias.datos?.categorias ?? [];

  function abrir(tipo, dato = null) {
    setMensaje('');
    setErrorFila(null);
    setFormulario({ tipo, dato });
  }

  function guardado(texto) {
    setFormulario(null);
    setMensaje(texto);
    categorias.recargar();
    setRevision((valor) => valor + 1);
  }

  async function cambiarActivo(ruta, id, activo, nombre, clave) {
    setOcupado(true);
    setMensaje('');
    setErrorFila(null);
    try {
      await api(`${ruta}/${id}`, { metodo: 'PATCH', cuerpo: { activo }, token });
      guardado(`${nombre}: ${activo ? 'activado y visible en el catálogo' : 'desactivado (ya no se muestra en el catálogo público)'}.`);
    } catch (error) {
      setErrorFila({ clave, error });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <div className="titulo-seccion">
        <h1>Mantenimiento del catálogo</h1>
        <div className="acciones">
          <button type="button" className="boton secundario" onClick={() => abrir('categoria')}>Nueva categoría</button>
          <button type="button" className="boton principal" onClick={() => abrir('producto')}>Nuevo producto</button>
        </div>
      </div>
      <p className="subtitulo">Categorías, productos y fichas técnicas. Una familia nueva de productos se crea aquí, sin cambiar la base de datos (RNF05).
        Desactivar no borra: el producto deja de verse en el catálogo y se puede reactivar.</p>
      {mensaje && <p className="aviso exito" role="status">{mensaje}</p>}

      {formulario?.tipo === 'categoria' && (
        <FormularioCategoria key={formulario.dato?.id ?? 'nueva'} token={token} categoria={formulario.dato}
          alCerrar={() => setFormulario(null)}
          alGuardar={(categoria, edicion) => guardado(`Categoría «${categoria.nombre}» ${edicion ? 'actualizada' : 'creada'}.`)} />
      )}
      {formulario?.tipo === 'producto' && (
        <FormularioProducto key={formulario.dato?.id ?? 'nuevo'} token={token} producto={formulario.dato} categorias={lista}
          idCategoriaInicial={filtroCategoria} alCerrar={() => setFormulario(null)}
          alGuardar={(producto, edicion) => guardado(`Producto «${producto.nombre}» ${edicion ? 'actualizado' : 'creado'}.`)} />
      )}
      {formulario?.tipo === 'ficha' && (
        <FormularioFicha key={formulario.dato.id} token={token} producto={formulario.dato} alCerrar={() => setFormulario(null)}
          alGuardar={(producto) => guardado(`Ficha técnica de «${producto.nombre}» guardada.`)} />
      )}

      <section className="tarjeta" aria-labelledby="titulo-categorias">
        <h2 id="titulo-categorias">Categorías</h2>
        {categorias.error && <p className="aviso error" role="alert">{categorias.error.message}</p>}
        {categorias.cargando && <p className="vacio" role="status">Cargando categorías…</p>}
        {categorias.datos && (lista.length === 0 ? <p className="vacio">Aún no hay categorías.</p> : (
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Categorías">
            <table className="tabla tabla-apilable">
              <thead><tr><th>Orden</th><th>Categoría</th><th>Tipo de control</th><th>Productos</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
              <tbody>
                {lista.map((categoria) => {
                  const error = errorFila?.clave === `c${categoria.id}` ? errorFila.error : null;
                  return (
                    <tr key={categoria.id}>
                      <td data-etiqueta="Orden" className="numero">{categoria.orden}</td>
                      <td data-etiqueta="Categoría"><strong>{categoria.nombre}</strong>{categoria.descripcion && <small className="secundario">{categoria.descripcion}</small>}</td>
                      <td data-etiqueta="Tipo de control">{etiquetaTipoControl(categoria.tipoControl)}</td>
                      <td data-etiqueta="Productos" className="numero">{categoria.totalProductos ?? '—'}</td>
                      <td data-etiqueta="Estado"><span className={`insignia ${categoria.activo ? 'ok' : 'aviso-suave'}`}>{categoria.activo ? 'Activa' : 'Inactiva'}</span></td>
                      <td className="celda-accion">
                        <div className="acciones">
                          <button type="button" className="boton pequeno secundario" onClick={() => setFiltroCategoria(String(categoria.id))}
                            aria-label={`Ver productos de ${categoria.nombre}`}>Productos</button>
                          <button type="button" className="boton pequeno secundario" disabled={ocupado} onClick={() => abrir('categoria', categoria)}
                            aria-label={`Editar categoría ${categoria.nombre}`}>Editar</button>
                          <button type="button" className="boton pequeno secundario" disabled={ocupado}
                            aria-label={`${categoria.activo ? 'Desactivar' : 'Activar'} categoría ${categoria.nombre}`}
                            onClick={() => cambiarActivo('/categorias', categoria.id, !categoria.activo, `Categoría «${categoria.nombre}»`, `c${categoria.id}`)}>
                            {categoria.activo ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                        {error && <p className="error-campo" role="alert">{error.campos.activo || error.message}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      <section className="tarjeta" aria-labelledby="titulo-productos">
        <div className="titulo-seccion">
          <h2 id="titulo-productos">Productos</h2>
          <div className="filtro-en-linea">
            <Campo id="catalogo-categoria" etiqueta="Categoría" value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)}>
              <option value="">Todas</option>
              {lista.map(({ id, nombre, activo }) => <option key={id} value={id}>{nombre}{activo ? '' : ' (inactiva)'}</option>)}
            </Campo>
          </div>
        </div>
        {productos.error && <p className="aviso error" role="alert">{productos.error.message}</p>}
        {productos.cargando && <p className="vacio" role="status">Cargando productos…</p>}
        {productos.productos && (productos.productos.length === 0 ? <p className="vacio">No hay productos en esta categoría.</p> : (
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Productos">
            <table className="tabla tabla-apilable">
              <thead><tr><th>Producto</th><th>Precio</th><th>Mín. pedido</th><th>Stock mínimo</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
              <tbody>
                {productos.productos.map((producto) => {
                  const error = errorFila?.clave === `p${producto.id}` ? errorFila.error : null;
                  const esLote = producto.categoria.tipoControl === 'LOTE_ANIMAL';
                  return (
                    <tr key={producto.id}>
                      <td data-etiqueta="Producto"><strong>{producto.nombre}</strong><small className="secundario">{producto.categoria.nombre} · {producto.unidadMedida}</small></td>
                      <td data-etiqueta="Precio" className="numero">{soles(producto.precioUnitario)}</td>
                      <td data-etiqueta="Mín. pedido" className="numero">{producto.cantidadMinimaPedido}</td>
                      <td data-etiqueta="Stock mínimo" className="numero">{esLote ? 'Por lotes' : producto.stockMinimo}</td>
                      <td data-etiqueta="Estado"><span className={`insignia ${producto.activo ? 'ok' : 'aviso-suave'}`}>{producto.activo ? 'Activo' : 'Inactivo'}</span></td>
                      <td className="celda-accion">
                        <div className="acciones">
                          <button type="button" className="boton pequeno secundario" disabled={ocupado} onClick={() => abrir('producto', producto)}
                            aria-label={`Editar ${producto.nombre}`}>Editar</button>
                          <button type="button" className="boton pequeno secundario" disabled={ocupado} onClick={() => abrir('ficha', producto)}
                            aria-label={`Editar la ficha técnica de ${producto.nombre}`}>Ficha</button>
                          <button type="button" className="boton pequeno secundario" disabled={ocupado}
                            aria-label={`${producto.activo ? 'Desactivar' : 'Activar'} ${producto.nombre}`}
                            onClick={() => cambiarActivo('/productos', producto.id, !producto.activo, `Producto «${producto.nombre}»`, `p${producto.id}`)}>
                            {producto.activo ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                        {error && <p className="error-campo" role="alert">{error.campos.activo || error.message}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </section>
    </>
  );
}

function FormularioCategoria({ token, categoria, alGuardar, alCerrar }) {
  const [valores, setValores] = useState(() => valoresDeCategoria(categoria));
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const campos = error?.campos ?? {};
  const cambiar = (campo) => (e) => setValores({ ...valores, [campo]: e.target.value });
  const cuerpo = cuerpoCategoria(valores, categoria);
  const conProductos = (categoria?.totalProductos ?? 0) > 0;

  async function guardar(e) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const resultado = await api(categoria ? `/categorias/${categoria.id}` : '/categorias', {
        metodo: categoria ? 'PATCH' : 'POST', cuerpo, token,
      });
      alGuardar(resultado.categoria, Boolean(categoria));
    } catch (err) {
      setError(err);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="titulo-categoria">
      <h2 id="titulo-categoria">{categoria ? `Editar categoría: ${categoria.nombre}` : 'Nueva categoría'}</h2>
      <form className="formulario" onSubmit={guardar}>
        <fieldset disabled={ocupado}>
          <div className="dos-columnas">
            <Campo id="categoria-nombre" etiqueta="Nombre" required minLength={3} maxLength={80}
              value={valores.nombre} onChange={cambiar('nombre')} error={campos.nombre} />
            <Campo id="categoria-tipo" etiqueta="Tipo de control" value={valores.tipoControl} onChange={cambiar('tipoControl')}
              error={campos.tipoControl}>
              {Object.entries(TIPOS_CONTROL).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
            </Campo>
            <Campo id="categoria-orden" etiqueta="Orden en el catálogo" type="number" min={0} max={999} step={1}
              value={valores.orden} onChange={cambiar('orden')} error={campos.orden} />
          </div>
          {conProductos && (
            <p className="ayuda">La categoría tiene {categoria.totalProductos} producto(s): su tipo de control no puede cambiar (RN03).</p>
          )}
          <Campo id="categoria-descripcion" etiqueta="Descripción (opcional)" maxLength={255}
            value={valores.descripcion} onChange={cambiar('descripcion')} error={campos.descripcion} />
          {error && <p className="aviso error" role="alert">{campos.general || error.message}</p>}
          <div className="acciones">
            <button type="submit" className="boton principal" disabled={categoria && Object.keys(cuerpo).length === 0}>
              {categoria ? 'Guardar cambios' : 'Crear categoría'}
            </button>
            <button type="button" className="boton secundario" onClick={alCerrar}>Cerrar formulario</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}

// PUT /api/productos/:id/ficha: la ficha se reemplaza completa y conserva el orden de las filas (RF05).
function FormularioFicha({ token, producto, alGuardar, alCerrar }) {
  const [filas, setFilas] = useState(null);
  const [errorCarga, setErrorCarga] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let activo = true;
    api(`/productos/${producto.id}?alcance=todos`, { token }).then(
      ({ producto: detalle }) => { if (activo) setFilas(detalle.fichaTecnica.map(({ atributo, valor }) => ({ atributo, valor }))); },
      (err) => { if (activo) setErrorCarga(err); },
    );
    return () => { activo = false; };
  }, [producto.id, token]);

  async function guardar(e) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const resultado = await api(`/productos/${producto.id}/ficha`, {
        metodo: 'PUT', cuerpo: { fichaTecnica: fichaParaEnviar(filas) }, token,
      });
      alGuardar(resultado.producto);
    } catch (err) {
      setError(err);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="titulo-ficha">
      <h2 id="titulo-ficha">Ficha técnica: {producto.nombre}</h2>
      {errorCarga && <p className="aviso error" role="alert">{errorCarga.message}</p>}
      {!filas && !errorCarga && <p className="vacio" role="status">Cargando ficha…</p>}
      {filas && (
        <form className="formulario" onSubmit={guardar}>
          <fieldset disabled={ocupado}>
            <EditorFicha filas={filas} alCambiar={setFilas} errores={erroresFicha(error?.campos, filas)}
              idCategoria={producto.categoria.id} excluirProducto={producto.id} />
            {error && <p className="aviso error" role="alert">{error.campos?.fichaTecnica || error.message}</p>}
            <div className="acciones">
              <button type="submit" className="boton principal">Guardar ficha</button>
              <button type="button" className="boton secundario" onClick={alCerrar}>Cerrar formulario</button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
