'use client';

import { useEffect, useState } from 'react';
import AccesoRestringido from '@/components/AccesoRestringido';
import { api } from '@/lib/api';
import { fechaHora } from '@/lib/formato';

// RF14: métricas del servicio de verificación (vigilancia de RNF02 y de la cuota de json.pe)
export default function PanelBitacora() {
  return (
    <AccesoRestringido roles={['ADMIN']}>
      {(sesion) => <Bitacora token={sesion.token} />}
    </AccesoRestringido>
  );
}

function Bitacora({ token }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/consultas/bitacora', { token }).then(setDatos).catch((err) => setError(err.message));
  }, [token]);

  if (error) return <p className="aviso error" role="alert">{error}</p>;
  if (!datos) return <p className="vacio">Cargando…</p>;

  const { resumen, consultas } = datos;
  const tasa = resumen.total ? Math.round((resumen.exitosas / resumen.total) * 100) : null;

  return (
    <>
      <h1>Bitácora de verificaciones</h1>
      <p className="subtitulo">Últimas 24 horas. Meta RNF02: respuesta promedio menor a 2 500 ms.</p>
      <div className="indicadores">
        <Indicador titulo="Consultas" valor={resumen.total} />
        <Indicador titulo="Exitosas" valor={tasa === null ? '—' : `${tasa} %`} />
        <Indicador
          titulo="Tiempo promedio" valor={resumen.promedioMs === null ? '—' : `${resumen.promedioMs} ms`}
          alerta={resumen.promedioMs !== null && resumen.promedioMs >= 2500}
        />
        <Indicador titulo="Tiempo máximo" valor={resumen.maximoMs === null ? '—' : `${resumen.maximoMs} ms`} />
      </div>

      {consultas.length === 0 ? (
        <p className="vacio">Todavía no hay consultas registradas.</p>
      ) : (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th>Fecha y hora</th><th>Endpoint</th><th>Documento</th><th>HTTP</th>
                <th>Resultado</th><th>Duración</th><th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {consultas.map((c) => (
                <tr key={c.id}>
                  <td className="numero">{fechaHora(c.fechaHora)}</td>
                  <td>{c.endpoint}</td>
                  <td className="numero">{c.documento}</td>
                  <td className="numero">{c.codigoHttp ?? '—'}</td>
                  <td>
                    <span className={`insignia ${c.exito ? 'ok' : 'alerta'}`}>{c.exito ? 'Éxito' : c.tipoError}</span>
                  </td>
                  <td className="numero">{c.duracionMs ?? '—'} ms</td>
                  <td className="detalle">{c.mensaje}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
