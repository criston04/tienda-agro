'use client';

import Link from 'next/link';
import { useState } from 'react';
import Campo from '@/components/Campo';
import EstadoPedido from '@/components/EstadoPedido';
import HistorialPedido from '@/components/HistorialPedido';
import LineasPedido from '@/components/LineasPedido';
import { api } from '@/lib/api';
import { fechaCorta, fechaHora, soles } from '@/lib/formato';
import {
  accionesDisponibles, detallesError, HORAS_PLAZO_CAMBIOS, limitePedido, lineasConLote, lotesDestino, textoCancelacion, textoLimite,
} from '@/lib/pedidos';
import { leerSesion } from '@/lib/sesion';
import { useConsulta } from '@/lib/useConsulta';

/**
 * Detalle de un pedido con sus acciones (P12 y P13): cancelar (HU008), reprogramar (HU009),
 * despachar y entregar (HU007, RN08). Los errores del backend se muestran tal como llegan.
 */
export default function DetallePedidoGestion({ id, sesion, volver }) {
  const { token, usuario } = sesion;
  const personal = usuario.rol !== 'CLIENTE';
  const consulta = useConsulta(`/pedidos/${id}`, token);
  const [actual, setActual] = useState(null);
  const [abierta, setAbierta] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const pedido = actual ?? consulta.datos?.pedido;
  const conReprogramacion = Boolean(pedido?.historial?.some(({ evento }) => evento === 'REPROGRAMACION'));
  const lotesAbiertos = useConsulta(conReprogramacion ? '/lotes' : null);

  const enlaceVolver = <p><Link href={volver}>Volver a la lista de pedidos</Link></p>;
  if (consulta.error && !actual) {
    return (
      <>
        {enlaceVolver}
        <p className="aviso error" role="alert">{consulta.error.message}</p>
        <button type="button" className="boton secundario" onClick={consulta.recargar}>Reintentar</button>
      </>
    );
  }
  if (!pedido) return <>{enlaceVolver}<p className="vacio" role="status">Cargando pedido…</p></>;

  const acciones = accionesDisponibles(pedido, usuario.rol);
  const limite = pedido.estado === 'CONFIRMADO' ? limitePedido(pedido) : null;
  const fechasLote = Object.fromEntries([
    ...(lotesAbiertos.datos?.lotes ?? []).map((lote) => [lote.id, lote.fechaEntrega]),
    ...lineasConLote(pedido).map((linea) => [linea.idLoteAnimal, linea.fechaEntrega]),
  ]);
  const campos = error?.campos ?? {};
  const detalles = detallesError(error);
  const hayAcciones = acciones.cancelar || acciones.reprogramar || acciones.despachar || acciones.entregar;
  // Verificación final: con un formulario de acción abierto, el error se muestra junto a él y no al
  // inicio de la página, donde quedaba fuera de la vista tras pulsar el botón.
  const avisoError = error && (
    <div className="aviso error" role="alert">
      <p>{error.message}</p>
      {detalles.length > 0 && <ul>{detalles.map((texto) => <li key={texto}>{texto}</li>)}</ul>}
    </div>
  );

  function abrir(nombre) {
    setAbierta(abierta === nombre ? null : nombre);
    setError(null);
    setMensaje('');
  }

  async function ejecutar(accion, cuerpo, textoExito) {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    setMensaje('');
    try {
      const { pedido: nuevo } = await api(`/pedidos/${pedido.id}/${accion}`, { metodo: 'POST', cuerpo, token });
      if (leerSesion()?.token !== token) return;
      setActual(nuevo);
      setAbierta(null);
      setMensaje(textoExito(nuevo));
    } catch (err) {
      setError(err);
      // Si otro usuario cambió el pedido, se vuelve a leer para mostrar su estado real.
      if (err.tipo === 'ESTADO_INVALIDO' || err.status === 404) {
        setActual(null);
        setAbierta(null);
        consulta.recargar();
      }
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      {enlaceVolver}
      <div className="titulo-seccion">
        <h1>Pedido {pedido.codigo}</h1>
        <EstadoPedido estado={pedido.estado} />
      </div>
      {mensaje && <p className="aviso exito" role="status">{mensaje}</p>}
      {error && !abierta && avisoError}
      <section className="tarjeta">
        <dl className="datos-pedido">
          <div><dt>Cliente</dt><dd>{pedido.cliente.nombreORazonSocial}
            {personal && pedido.cliente.numeroDocumento && <small className="secundario">{pedido.cliente.tipoDocumento} {pedido.cliente.numeroDocumento}</small>}</dd></div>
          <div><dt>Registro</dt><dd>{fechaHora(pedido.fechaRegistro)}</dd></div>
          <div><dt>Confirmación</dt><dd>{pedido.fechaConfirmacion ? fechaHora(pedido.fechaConfirmacion) : '—'}</dd></div>
          <div><dt>Recojo</dt><dd>{pedido.fechaRecojo ? fechaCorta(pedido.fechaRecojo)
            : pedido.estado === 'CANCELADO' ? '—' : 'En tienda desde la confirmación'}</dd></div>
        </dl>
        {limite && !acciones.fueraDePlazo && (
          <p className="ayuda">Puede cancelar o reprogramar las reservas hasta el {textoLimite(limite)} ({HORAS_PLAZO_CAMBIOS} horas antes de la entrega).</p>
        )}
        {acciones.fueraDePlazo && (
          <p className="aviso advertencia">El plazo para cancelar o reprogramar ({HORAS_PLAZO_CAMBIOS} horas antes de la entrega) ya venció para alguna reserva: el sistema rechazará esos cambios{usuario.rol === 'ADMIN' ? ', salvo la cancelación por el administrador con motivo' : ''}.</p>
        )}
        <LineasPedido lineas={pedido.lineas} campos={campos} editable={false} />
      </section>

      {pedido.estado === 'PENDIENTE' && (
        <p className="aviso advertencia">Este pedido sigue pendiente: aún no reserva cupos ni descuenta stock. <Link href={`/pedido/?id=${pedido.id}`}>Editarlo o confirmarlo en «Mi pedido»</Link>.</p>
      )}

      {hayAcciones && (
        <section className="tarjeta acciones-pedido" aria-label="Acciones del pedido">
          <h2>Acciones</h2>
          <div className="acciones">
            {acciones.despachar && <button type="button" className="boton principal" disabled={ocupado} aria-expanded={abierta === 'despachar'} onClick={() => abrir('despachar')}>Pasar a despacho</button>}
            {acciones.entregar && <button type="button" className="boton principal" disabled={ocupado} aria-expanded={abierta === 'entregar'} onClick={() => abrir('entregar')}>Registrar entrega</button>}
            {acciones.reprogramar && <button type="button" className="boton secundario" disabled={ocupado} aria-expanded={abierta === 'reprogramar'} onClick={() => abrir('reprogramar')}>Reprogramar reserva</button>}
            {acciones.cancelar && <button type="button" className="boton peligro" disabled={ocupado} aria-expanded={abierta === 'cancelar'} onClick={() => abrir('cancelar')}>Cancelar pedido</button>}
          </div>

          {(abierta === 'despachar' || abierta === 'entregar') && (
            <FormularioTransicion key={abierta} accion={abierta} ocupado={ocupado} error={campos.observacion}
              alCerrar={() => abrir(null)}
              alEnviar={(observacion) => ejecutar(abierta, { observacion }, (nuevo) => (
                abierta === 'despachar' ? `Pedido ${nuevo.codigo} en despacho.` : `Pedido ${nuevo.codigo} entregado al cliente.`
              ))} />
          )}
          {abierta === 'cancelar' && (
            <FormularioCancelacion conReservas={pedido.estado === 'CONFIRMADO'} ocupado={ocupado} error={campos.motivo}
              motivoObligatorio={usuario.rol === 'ADMIN' && acciones.fueraDePlazo}
              alCerrar={() => abrir(null)}
              alEnviar={(motivo) => ejecutar('cancelar', { motivo }, () => textoCancelacion(pedido))} />
          )}
          {abierta === 'reprogramar' && (
            <FormularioReprogramacion pedido={pedido} personal={personal} ocupado={ocupado} campos={campos}
              alCerrar={() => abrir(null)}
              alEnviar={(cuerpo, destino) => ejecutar('reprogramar', cuerpo, () => (
                `Reserva trasladada al lote del ${fechaCorta(destino.fechaEntrega)}. Se conservan el precio pactado y el total del pedido.`
              ))} />
          )}
          {error && abierta && avisoError}
        </section>
      )}

      <HistorialPedido eventos={pedido.historial} fechasLote={fechasLote} />
    </>
  );
}

function FormularioTransicion({ accion, ocupado, error, alEnviar, alCerrar }) {
  const [observacion, setObservacion] = useState('');
  const despacho = accion === 'despachar';
  return (
    <form className="formulario formulario-accion" onSubmit={(e) => { e.preventDefault(); alEnviar(observacion.trim() || null); }}>
      <fieldset disabled={ocupado}>
        <legend>{despacho ? 'Pasar el pedido a despacho' : 'Registrar la entrega al cliente'}</legend>
        <Campo id="observacion" etiqueta="Observación (opcional)" maxLength={255} value={observacion}
          onChange={(e) => setObservacion(e.target.value)} error={error}
          placeholder={despacho ? 'Ej.: sale en la camioneta de la tarde' : 'Ej.: recogió el titular'} />
        <div className="acciones">
          <button type="submit" className="boton principal">{despacho ? 'Confirmar despacho' : 'Confirmar entrega'}</button>
          <button type="button" className="boton secundario" onClick={alCerrar}>Volver</button>
        </div>
      </fieldset>
    </form>
  );
}

function FormularioCancelacion({ conReservas, motivoObligatorio, ocupado, error, alEnviar, alCerrar }) {
  const [motivo, setMotivo] = useState('');
  return (
    <form className="formulario formulario-accion" onSubmit={(e) => { e.preventDefault(); alEnviar(motivo.trim() || null); }}>
      <fieldset disabled={ocupado}>
        <legend>Cancelar el pedido</legend>
        <p className="ayuda">{motivoObligatorio
          ? 'Cancelación fuera de plazo (solo el administrador): las reservas vuelven a sus lotes y el stock retirado regresa al almacén. El motivo queda en el historial.'
          : conReservas
            ? `Las reservas vuelven a sus lotes y el stock retirado regresa al almacén. Solo se admite hasta ${HORAS_PLAZO_CAMBIOS} horas antes de la entrega.`
            : 'El pedido pendiente se anula; todavía no tiene cupos ni stock reservados.'}</p>
        <Campo id="motivo" etiqueta={motivoObligatorio ? 'Motivo (obligatorio)' : 'Motivo (opcional)'} maxLength={255} value={motivo}
          required={motivoObligatorio}
          onChange={(e) => setMotivo(e.target.value)} error={error} placeholder="Ej.: cambio de planes en la granja" />
        <div className="acciones">
          <button type="submit" className="boton peligro">Confirmar cancelación</button>
          <button type="button" className="boton secundario" onClick={alCerrar}>No cancelar</button>
        </div>
      </fieldset>
    </form>
  );
}

function FormularioReprogramacion({ pedido, personal, ocupado, campos, alEnviar, alCerrar }) {
  const reservas = lineasConLote(pedido);
  const [idDetalle, setIdDetalle] = useState(reservas.length === 1 ? String(reservas[0].id) : '');
  const [idLoteDestino, setIdLoteDestino] = useState('');
  const linea = reservas.find((item) => String(item.id) === idDetalle);
  const lotes = useConsulta(linea ? `/lotes?producto=${linea.idProducto}` : null);
  const destinos = linea && lotes.datos
    ? lotesDestino(lotes.datos.lotes, linea, pedido.lineas, { soloHastaPrecioPactado: !personal })
    : [];
  const destino = destinos.find((lote) => String(lote.id) === idLoteDestino);

  function enviar(e) {
    e.preventDefault();
    alEnviar({ idDetalle: Number(idDetalle) || null, idLoteDestino: Number(idLoteDestino) || null }, destino);
  }

  return (
    <form className="formulario formulario-accion" onSubmit={enviar}>
      <fieldset disabled={ocupado}>
        <legend>Reprogramar una reserva</legend>
        <p className="ayuda">La reserva pasa a otro lote del mismo producto con cupo suficiente. Se conserva el precio pactado.
          {!personal && ' Solo se ofrecen lotes con precio igual o menor al pactado; para otro lote, consulte al personal de la tienda.'}</p>
        <Campo id="reprogramar-linea" etiqueta="Reserva que desea mover" value={idDetalle} required error={campos.idDetalle}
          onChange={(e) => { setIdDetalle(e.target.value); setIdLoteDestino(''); }}>
          <option value="">Elija una reserva</option>
          {reservas.map((item) => (
            <option key={item.id} value={item.id}>
              {item.nombreProducto} · {item.cantidad} {item.unidadMedida} · entrega {fechaCorta(item.fechaEntrega)}
            </option>
          ))}
        </Campo>
        {linea && lotes.cargando && <p role="status" className="ayuda">Buscando lotes con cupo…</p>}
        {linea && lotes.error && <p className="aviso error" role="alert">{lotes.error.message}</p>}
        {linea && lotes.datos && destinos.length === 0 && (
          <p className="aviso advertencia">No hay otro lote vigente de {linea.nombreProducto} con cupo para {linea.cantidad} {linea.unidadMedida}.</p>
        )}
        {linea && destinos.length > 0 && (
          <Campo id="reprogramar-destino" etiqueta="Lote de destino" value={idLoteDestino} required error={campos.idLoteDestino}
            onChange={(e) => setIdLoteDestino(e.target.value)}>
            <option value="">Elija el nuevo lote</option>
            {destinos.map((lote) => (
              <option key={lote.id} value={lote.id}>
                Entrega {fechaCorta(lote.fechaEntrega)} · {lote.cupoDisponible} cupos libres · precio actual {soles(lote.precioUnitario)}
              </option>
            ))}
          </Campo>
        )}
        <div className="acciones">
          <button type="submit" className="boton principal" disabled={!destino}>Confirmar reprogramación</button>
          <button type="button" className="boton secundario" onClick={alCerrar}>Volver</button>
        </div>
      </fieldset>
    </form>
  );
}
