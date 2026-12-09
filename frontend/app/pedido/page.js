'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import EstadoPedido from '@/components/EstadoPedido';
import HistorialPedido from '@/components/HistorialPedido';
import LineasPedido from '@/components/LineasPedido';
import SelectorCliente from '@/components/SelectorCliente';
import { api } from '@/lib/api';
import { fechaCorta, idPositivo } from '@/lib/formato';
import {
  agregarReserva, borrarBorrador, borradorDesdePedido, borradorParaOtroCliente, borradorVacio, cuerpoPedido,
  guardarBorrador, leerBorrador, MAX_LINEAS_PEDIDO, mensajeDescarte,
} from '@/lib/pedido';
import { esPersonal, leerSesion } from '@/lib/sesion';
import { useConsulta } from '@/lib/useConsulta';

const ROLES_PEDIDO = ['CLIENTE', 'VENDEDOR', 'ADMIN'];
const claveLinea = ({ idProducto, idLoteAnimal }) => `${idProducto}:${idLoteAnimal}`;

export default function Pedido() {
  return (
    <Suspense fallback={<p className="vacio">Cargando pedido…</p>}>
      <PedidoConSesion />
    </Suspense>
  );
}

function PedidoConSesion() {
  const params = useSearchParams();
  return (
    <AccesoRestringido roles={ROLES_PEDIDO} mensajeIngreso="Inicie sesión para armar, guardar o confirmar su pedido.">
      {(sesion) => <Editor key={sesion.usuario.id} sesion={sesion} idUrl={params.get('id')} loteUrl={params.get('lote')} />}
    </AccesoRestringido>
  );
}

function Editor({ sesion, idUrl, loteUrl }) {
  const router = useRouter();
  const { token, usuario } = sesion;
  const personal = esPersonal(sesion);
  const [borrador, setBorrador] = useState(() => leerBorrador(usuario.id));
  const [guardado, setGuardado] = useState(null);
  const [cerrado, setCerrado] = useState(null);
  const [clienteElegido, setClienteElegido] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [sinPersistencia, setSinPersistencia] = useState(false);
  const [resuelta, setResuelta] = useState(null);
  const [revision, setRevision] = useState(0);
  const [idAnterior, setIdAnterior] = useState(null);
  const consultaUrl = idUrl !== null ? `id:${idUrl}` : loteUrl !== null ? `lote:${loteUrl}` : null;
  const cargando = consultaUrl !== null && consultaUrl !== resuelta;
  const soloLectura = cerrado && (cerrado.confirmadoAqui || String(cerrado.pedido.id) === idUrl);

  const guardarLocal = useCallback((nuevo) => {
    if (leerSesion()?.token !== token) return;
    setBorrador(nuevo);
    setSinPersistencia(!guardarBorrador(usuario.id, nuevo));
  }, [token, usuario.id]);

  useEffect(() => {
    if (consultaUrl === null) {
      setResuelta(null);
      return;
    }
    let activa = true;
    setResuelta(null);
    setError(null);
    setMensaje('');

    async function resolver() {
      try {
        if (idUrl !== null) {
          const id = idPositivo(idUrl);
          if (!id) throw new Error('Identificador de pedido no válido.');
          const { pedido } = await api(`/pedidos/${id}`, { token });
          if (!activa || leerSesion()?.token !== token) return;
          if (pedido.estado === 'PENDIENTE') {
            setCerrado(null);
            setGuardado(pedido);
            const local = leerBorrador(usuario.id);
            guardarLocal(local.idPedido === pedido.id ? local : borradorDesdePedido(pedido));
            router.replace('/pedido/');
          } else {
            setCerrado({ pedido });
            if (leerBorrador(usuario.id).idPedido === pedido.id) {
              borrarBorrador(usuario.id);
              setBorrador(borradorVacio());
              setGuardado(null);
            }
          }
          return;
        }

        const id = idPositivo(loteUrl);
        const resultado = id ? await api('/lotes') : { lotes: [] };
        if (!activa || leerSesion()?.token !== token) return;
        const lote = resultado.lotes.find((item) => item.id === id);
        const nuevo = lote ? agregarReserva(leerBorrador(usuario.id), lote) : null;
        setCerrado(null);
        if (!lote) {
          setError(new Error('El lote elegido ya no admite reservas. Elija otro lote.'));
        } else if (nuevo.lineas.length > MAX_LINEAS_PEDIDO) {
          setError(new Error('El pedido admite hasta 20 líneas. Quite una línea antes de agregar otro lote.'));
        } else {
          guardarLocal(nuevo);
          setMensaje('El lote está en su pedido.');
        }
        router.replace('/pedido/');
      } catch (err) {
        if (activa) setError(err);
      } finally {
        if (activa) setResuelta(consultaUrl);
      }
    }

    resolver();
    return () => { activa = false; };
  }, [consultaUrl, idUrl, loteUrl, router, token, usuario.id, guardarLocal, revision]);

  const pedidoGuardado = guardado?.id === borrador.idPedido ? guardado : null;
  const lineas = useLineas(borrador.lineas, pedidoGuardado?.lineas);
  const campos = error?.campos ?? {};
  const precioCambiado = error?.tipo === 'PRECIO_CAMBIADO';
  const cliente = pedidoGuardado?.cliente ?? clienteElegido;

  function editar(nuevo) {
    guardarLocal(nuevo);
    if (!precioCambiado) setError(null);
    setMensaje('');
  }

  async function guardar(confirmar) {
    if (ocupado || cargando) return;
    setOcupado(true);
    setError(null);
    setMensaje('');
    setIdAnterior(null);
    const id = borrador.idPedido;
    let guardo = false;
    try {
      const { pedido } = await api(id ? `/pedidos/${id}/lineas` : '/pedidos', {
        metodo: id ? 'PUT' : 'POST', cuerpo: cuerpoPedido(borrador, personal), token,
      });
      guardo = true;
      if (leerSesion()?.token !== token) return;
      guardarLocal(borradorDesdePedido(pedido));
      setGuardado(pedido);
      if (!confirmar) {
        setMensaje(`Pedido ${pedido.codigo} guardado. Sigue pendiente.`);
        return;
      }
      const { pedido: confirmado } = await api(`/pedidos/${pedido.id}/confirmar`, { metodo: 'POST', token });
      if (leerSesion()?.token !== token) return;
      borrarBorrador(usuario.id);
      setBorrador(borradorVacio());
      setGuardado(null);
      setClienteElegido(null);
      setCerrado({ pedido: confirmado, confirmadoAqui: true });
    } catch (err) {
      if (!guardo && id && err.status === 409 && err.tipo === 'ESTADO_INVALIDO') {
        guardarLocal({ ...borrador, idPedido: null });
        setGuardado(null);
        setIdAnterior(id);
      }
      setError(err);
    } finally {
      setOcupado(false);
    }
  }

  if (cargando) return <p className="vacio" role="status">Cargando pedido…</p>;
  if (soloLectura) {
    return (
      <DetallePedido pedido={cerrado.pedido} confirmadoAqui={cerrado.confirmadoAqui} personal={personal} alVolver={() => {
        setCerrado(null);
        router.replace('/pedido/');
      }} />
    );
  }

  return (
    <>
      <h1>Mi pedido</h1>
      <p className="subtitulo">Al confirmar se reservan los cupos de los lotes y se descuenta el stock.</p>
      {mensaje && <p className="aviso exito" role="status">{mensaje}</p>}
      {sinPersistencia && <p className="aviso advertencia" role="status">Esta pestaña no pudo conservar el borrador al salir de la página.</p>}
      {error && <p className="aviso error" role="alert">{error.message}</p>}
      {error && consultaUrl && (
        <div className="acciones">
          <button type="button" className="boton secundario" onClick={() => setRevision(revision + 1)}>Reintentar consulta</button>
          <Link className="boton secundario" href="/pedido/">Volver al borrador</Link>
        </div>
      )}
      {idAnterior && (
        <p>Puede <Link href={`/pedido/?id=${idAnterior}`}>consultar el pedido anterior</Link> o guardar estas líneas como un nuevo pedido.</p>
      )}
      {personal && (
        <SelectorCliente key={borrador.idPedido ?? 'nuevo'} token={token} idCliente={borrador.idCliente}
          cliente={cliente?.id === borrador.idCliente ? cliente : null} fijo={Boolean(borrador.idPedido)}
          ocupado={ocupado} error={campos.idCliente} alSeleccionar={(seleccionado) => {
            setClienteElegido(seleccionado);
            editar({ ...borrador, idCliente: seleccionado.id });
          }} />
      )}
      <section className="tarjeta">
        <h2>Productos y reservas</h2>
        {campos.lineas && <p className="error-campo">{campos.lineas}</p>}
        <LineasPedido lineas={lineas} campos={campos} ocupado={ocupado}
          alCambiar={(indice, cantidad) => editar({ ...borrador, lineas: borrador.lineas.map(
            (linea, i) => i === indice ? { ...linea, cantidad } : linea
          ) })}
          alQuitar={(indice) => {
            editar({ ...borrador, lineas: borrador.lineas.filter((_, i) => i !== indice) });
            if (precioCambiado) setError({ tipo: error.tipo, message: error.message });
          }} />
        <div className="acciones">
          <Link href="/catalogo/">Seguir en el catálogo</Link>
          <Link href="/lotes/">Ver lotes</Link>
        </div>
      </section>
      {borrador.idPedido && <p>Pedido guardado. <Link href={`/pedido/?id=${borrador.idPedido}`}>Consultar historial y estado</Link></p>}
      <div className="acciones">
        <button type="button" className="boton secundario" disabled={ocupado || lineas.length === 0}
          onClick={() => guardar(false)}>{precioCambiado ? 'Aceptar precios actuales' : 'Guardar pedido'}</button>
        <button type="button" className="boton principal" disabled={ocupado || precioCambiado || lineas.length === 0}
          onClick={() => guardar(true)}>Confirmar pedido y reserva</button>
        {ocupado && <span role="status">Procesando pedido…</span>}
      </div>
      {(lineas.length > 0 || borrador.idPedido || borrador.idCliente) && (
        <div className="acciones descarte-borrador">
          {personal && borrador.idPedido && (
            <button type="button" className="boton secundario" disabled={ocupado} onClick={() => {
              guardarLocal(borradorParaOtroCliente(borrador));
              setGuardado(null);
              setClienteElegido(null);
              setError(null);
              setMensaje('Las líneas pasaron a un pedido nuevo: elija el cliente y guarde o confirme.');
            }}>Usar las líneas con otro cliente</button>
          )}
          <button type="button" className="boton peligro" disabled={ocupado} onClick={() => {
            const codigo = borrador.idPedido ? (pedidoGuardado?.codigo ?? `#${borrador.idPedido}`) : null;
            borrarBorrador(usuario.id);
            setBorrador(borradorVacio());
            setGuardado(null);
            setClienteElegido(null);
            setError(null);
            setIdAnterior(null);
            setMensaje(mensajeDescarte(codigo));
          }}>Descartar borrador</button>
        </div>
      )}
      {pedidoGuardado && <HistorialPedido eventos={pedidoGuardado.historial} />}
    </>
  );
}

function useLineas(lineas, guardadas = []) {
  const datosGuardados = new Map(guardadas.map((linea) => [claveLinea(linea), linea]));
  const pendientes = lineas.filter((linea) => !datosGuardados.has(claveLinea(linea)));
  const claveProductos = [...new Set(pendientes.map(({ idProducto }) => idProducto))].sort().join(',');
  const consultaLotes = useConsulta(pendientes.some(({ idLoteAnimal }) => idLoteAnimal !== null) ? '/lotes' : null);
  const [productos, setProductos] = useState({});
  useEffect(() => {
    if (!claveProductos) return;
    let activa = true;
    Promise.allSettled(claveProductos.split(',').map((id) => api(`/productos/${id}`))).then((resultados) => {
      if (!activa) return;
      const encontrados = {};
      for (const resultado of resultados) {
        if (resultado.status === 'fulfilled') {
          const { producto } = resultado.value;
          encontrados[producto.id] = producto;
        }
      }
      setProductos((actuales) => ({ ...actuales, ...encontrados }));
    });
    return () => { activa = false; };
  }, [claveProductos]);

  const lotes = new Map((consultaLotes.datos?.lotes ?? []).map((lote) => [lote.id, lote]));
  return lineas.map((linea) => {
    const guardada = datosGuardados.get(claveLinea(linea));
    if (guardada) {
      return { ...guardada, cantidad: linea.cantidad, subtotal: linea.cantidad === guardada.cantidad ? guardada.subtotal : null };
    }
    const lote = lotes.get(linea.idLoteAnimal);
    const producto = lote?.producto ?? productos[linea.idProducto];
    return {
      ...linea,
      nombreProducto: producto?.nombre,
      unidadMedida: producto?.unidadMedida,
      fechaEntrega: lote?.fechaEntrega,
      precioUnitario: linea.idLoteAnimal === null ? producto?.precioUnitario : lote?.precioUnitario,
    };
  });
}

function DetallePedido({ pedido, confirmadoAqui, personal, alVolver }) {
  const seguimiento = personal ? `/panel/pedidos/?id=${pedido.id}` : `/mis-pedidos/?id=${pedido.id}`;
  return (
    <>
      <h1>Pedido {pedido.codigo}</h1>
      {confirmadoAqui && <p className="aviso exito" role="status">Pedido {pedido.codigo} confirmado.</p>}
      <section className="tarjeta">
        <p><strong>Estado</strong> · <EstadoPedido estado={pedido.estado} /></p>
        <p><strong>Cliente</strong> · {pedido.cliente.nombreORazonSocial}</p>
        <p><strong>Recojo</strong> · {pedido.fechaRecojo ? fechaCorta(pedido.fechaRecojo) : 'En tienda desde la confirmación'}</p>
        <LineasPedido lineas={pedido.lineas} editable={false} />
      </section>
      <HistorialPedido eventos={pedido.historial} />
      <div className="acciones">
        {/* HU007: el seguimiento, la cancelación y la reprogramación viven en P12 (cliente) y P13 (personal). */}
        <Link className="boton principal" href={seguimiento}>{personal ? 'Ir a la bandeja de pedidos' : 'Ver en mis pedidos'}</Link>
        <button type="button" className="boton secundario" onClick={alVolver}>Volver al borrador</button>
      </div>
    </>
  );
}
