'use client';

import Link from 'next/link';
import { useState } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import Campo from '@/components/Campo';
import { fechaCorta, soles } from '@/lib/formato';
import { nivelVencimiento, textoVencimiento } from '@/lib/inventario';
import {
  anchoBarra, diaCorto, porcentajeReservado, rutaMetricas, serieDiaria, textoPeriodo, ticketPromedio,
} from '@/lib/metricas';
import { useConsulta } from '@/lib/useConsulta';

// P16: panel de métricas del administrador (RF14, HU015). Gráficos con CSS, sin librerías.
export default function PanelMetricas() {
  return (
    <AccesoRestringido roles={['ADMIN']}>
      {(sesion) => <Metricas key={sesion.usuario.id} token={sesion.token} />}
    </AccesoRestringido>
  );
}

function Metricas({ token }) {
  const [filtros, setFiltros] = useState({ desde: '', hasta: '' });
  const [aplicados, setAplicados] = useState({ desde: '', hasta: '' });
  const { datos, error, cargando, recargar } = useConsulta(rutaMetricas(aplicados), token);
  const campos = error?.campos ?? {};
  const cambiar = (campo) => (e) => setFiltros({ ...filtros, [campo]: e.target.value });
  const conFiltros = Boolean(aplicados.desde || aplicados.hasta);

  return (
    <>
      <div className="titulo-seccion">
        <h1>Métricas</h1>
        <button type="button" className="boton secundario" onClick={recargar} disabled={cargando}>Actualizar</button>
      </div>
      <p className="subtitulo">Ventas del periodo, inventario crítico y lotes más demandados. Sin fechas, el periodo va del primer día del mes a hoy.</p>
      <form className="tarjeta filtros" aria-label="Periodo" onSubmit={(e) => { e.preventDefault(); setAplicados(filtros); }}>
        <Campo id="metricas-desde" etiqueta="Desde" type="date" value={filtros.desde} onChange={cambiar('desde')} error={campos.desde} />
        <Campo id="metricas-hasta" etiqueta="Hasta" type="date" value={filtros.hasta} onChange={cambiar('hasta')} error={campos.hasta} />
        <button className="boton principal" type="submit">Ver periodo</button>
        {conFiltros && (
          <button className="boton secundario" type="button" onClick={() => {
            setFiltros({ desde: '', hasta: '' });
            setAplicados({ desde: '', hasta: '' });
          }}>Mes actual</button>
        )}
      </form>
      {error && (
        <div className="aviso error" role="alert">
          <p>{error.message}</p>
          {Object.keys(campos).length === 0 && <button type="button" className="boton pequeno secundario" onClick={recargar}>Reintentar</button>}
        </div>
      )}
      {cargando && <p className="vacio" role="status">Calculando métricas…</p>}
      {datos && <Resumen datos={datos} />}
    </>
  );
}

function Resumen({ datos }) {
  const { periodo, ventas, inventarioCritico, lotesMasDemandados } = datos;
  const ticket = ticketPromedio(ventas);
  const serie = serieDiaria(periodo, ventas.porDia);
  const maximo = Math.max(0, ...serie.map(({ importe }) => importe));
  const criticos = inventarioCritico.bajoMinimo.length + inventarioCritico.porVencer.length;
  const cadaCuanto = Math.max(1, Math.ceil(serie.length / 12)); // etiquetas del eje sin amontonarse

  return (
    <>
      <h2 className="periodo">Periodo {textoPeriodo(periodo)}</h2>
      <div className="indicadores">
        <Indicador titulo="Pedidos vendidos" valor={ventas.pedidos} />
        <Indicador titulo="Importe vendido" valor={soles(ventas.importe)} />
        <Indicador titulo="Ticket promedio" valor={ticket === null ? '—' : soles(ticket)} />
        <Indicador titulo="Productos bajo stock mínimo" valor={inventarioCritico.bajoMinimo.length} alerta={inventarioCritico.bajoMinimo.length > 0} />
        <Indicador titulo="Existencias por vencer" valor={inventarioCritico.porVencer.length} alerta={inventarioCritico.porVencer.length > 0} />
      </div>
      <p className="ayuda">Ventas: pedidos confirmados en el periodo que no se cancelaron (en despacho y entregados también cuentan).</p>

      <section className="tarjeta" aria-labelledby="titulo-ventas-dia">
        <h2 id="titulo-ventas-dia">Ventas por día</h2>
        {ventas.pedidos === 0 ? <p className="vacio">No hubo ventas en este periodo.</p> : (
          <>
            <div className="grafico-barras" role="img" aria-label={`Importe vendido por día ${textoPeriodo(periodo)}; máximo ${soles(maximo)}.`}>
              {serie.map((dia, indice) => (
                <div key={dia.fecha} className="columna-barra" title={`${fechaCorta(dia.fecha)}: ${soles(dia.importe)} (${dia.pedidos} pedidos)`}>
                  <span className="pista-vertical">
                    {dia.importe > 0 && serie.length <= 31 && <span className="valor-barra">S/ {Math.round(dia.importe)}</span>}
                    <span className="barra-metrica vertical" style={{ height: `${anchoBarra(dia.importe, maximo) * 0.88}%` }} /></span>{/* 12 % libre para la etiqueta */}
                  <span className="eje">{indice % cadaCuanto === 0 ? diaCorto(dia.fecha) : ''}</span>
                </div>
              ))}
            </div>
            <details className="datos-grafico">
              <summary>Ver los datos del gráfico</summary>
              <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Ventas por día">
                <table className="tabla">
                  <thead><tr><th>Día</th><th>Pedidos</th><th>Importe</th></tr></thead>
                  <tbody>
                    {ventas.porDia.map((dia) => (
                      <tr key={dia.fecha}><td className="numero">{fechaCorta(dia.fecha)}</td><td className="numero">{dia.pedidos}</td><td className="numero">{soles(dia.importe)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </section>

      <div className="rejilla-dos">
        <section className="tarjeta" aria-labelledby="titulo-lotes">
          <h2 id="titulo-lotes">Lotes más demandados</h2>
          <p className="ayuda">Lotes con reservas y entrega desde el inicio del periodo, por unidades reservadas.</p>
          {lotesMasDemandados.length === 0 ? <p className="vacio">No hay lotes con reservas.</p> : (
            <ul className="lista-barras">
              {lotesMasDemandados.map((lote) => {
                const porcentaje = porcentajeReservado(lote);
                return (
                  <li key={lote.idLote}>
                    <div className="lista-barras-texto">
                      <span><strong>{lote.producto.nombre}</strong> · entrega {fechaCorta(lote.fechaEntrega)}</span>
                      <span className="numero">{lote.reservado} de {lote.cupoTotal} ({porcentaje} %)</span>
                    </div>
                    <span className="pista-barra" role="presentation"><span className="barra-metrica" style={{ width: `${porcentaje}%` }} /></span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="tarjeta" aria-labelledby="titulo-criticos">
          <h2 id="titulo-criticos">Inventario crítico {criticos > 0 && <span className="insignia alerta">{criticos}</span>}</h2>
          {criticos === 0 ? <p className="vacio">Sin productos bajo mínimo ni existencias por vencer.</p> : (
            <>
              {inventarioCritico.bajoMinimo.length > 0 && (
                <>
                  <h3>Bajo stock mínimo</h3>
                  <ul className="lista-barras">
                    {inventarioCritico.bajoMinimo.map((alerta) => (
                      <li key={alerta.idProducto}>
                        <div className="lista-barras-texto">
                          <span>{alerta.nombre}</span>
                          <span className="numero">{alerta.stockVendible} de {alerta.stockMinimo}</span>
                        </div>
                        <span className="pista-barra" role="presentation">
                          <span className="barra-metrica critica" style={{ width: `${anchoBarra(alerta.stockVendible, alerta.stockMinimo)}%` }} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {inventarioCritico.porVencer.length > 0 && (
                <>
                  <h3>Vencidas o por vencer</h3>
                  <ul className="lista-simple">
                    {inventarioCritico.porVencer.map((alerta) => (
                      <li key={alerta.idExistencia}>
                        <span>{alerta.producto.nombre} · lote {alerta.loteFabricante} · saldo {alerta.cantidad}</span>
                        <span className={`insignia ${nivelVencimiento(alerta.diasParaVencer) === 'vencido' ? 'alerta' : 'aviso-suave'}`}>
                          {textoVencimiento(alerta.diasParaVencer)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <Link className="boton pequeno secundario" href="/panel/inventario/">Ir al inventario</Link>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function Indicador({ titulo, valor, alerta }) {
  return (
    <div className={`indicador${alerta ? ' alerta' : ''}`}>
      <span>{titulo}</span>
      <strong>{valor}</strong>
    </div>
  );
}
