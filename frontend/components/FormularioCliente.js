'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { RUBROS_PECUARIOS, rucHabilitado } from '@/lib/catalogos';

/**
 * Formulario de registro de cliente (RF01).
 *  - conCuenta = true:  autorregistro del criador (HU01) -> POST /auth/registro
 *  - conCuenta = false: registro en mostrador por el vendedor -> POST /clientes
 *
 * El botón "Verificar" consulta SUNAT/RENIEC a través del backend y muestra el resultado.
 * Si el servicio externo falla, se habilita el ingreso manual del nombre (RNF03).
 * El nombre oficial lo decide siempre el servidor; aquí solo se muestra.
 */
const INICIAL = {
  tipoDocumento: 'DNI', numeroDocumento: '', direccion: '', telefono: '', rubroPecuario: '',
  nombreManual: '', email: '', password: '',
};

export default function FormularioCliente({ conCuenta, token, onRegistrado }) {
  const [valores, setValores] = useState(INICIAL);
  const [errores, setErrores] = useState({});
  const [aviso, setAviso] = useState(null);
  const [verificacion, setVerificacion] = useState(null); // { datos } | null
  const [modoManual, setModoManual] = useState(false);
  const [documentoInexistente, setDocumentoInexistente] = useState(false);
  const [ocupado, setOcupado] = useState(null); // 'verificar' | 'enviar' | null

  const largo = valores.tipoDocumento === 'RUC' ? 11 : 8;

  function cambiar(campo, valor) {
    setValores((v) => ({ ...v, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: undefined }));
    if (campo === 'tipoDocumento' || campo === 'numeroDocumento') {
      setVerificacion(null);
      setModoManual(false);
      setDocumentoInexistente(false);
      setAviso(null);
    }
  }

  async function verificar() {
    setOcupado('verificar');
    setAviso(null);
    try {
      const campo = valores.tipoDocumento.toLowerCase();
      const r = await api(`/consultas/${campo}`, { metodo: 'POST', cuerpo: { [campo]: valores.numeroDocumento }, token });
      setVerificacion({ datos: r.datos });
      setModoManual(false);
      if (r.datos.direccion && !valores.direccion) cambiar('direccion', r.datos.direccion);
    } catch (err) {
      if (err.tipo === 'ENTRADA') {
        setErrores((e) => ({ ...e, numeroDocumento: err.message }));
      } else if (err.status === 404 && err.permiteRegistroManual === false) {
        setDocumentoInexistente(true);
        setErrores((e) => ({ ...e, numeroDocumento: err.message }));
      } else if (err.permiteRegistroManual) {
        setModoManual(true);
        setAviso({ tipo: 'advertencia', texto: err.message });
      } else {
        setAviso({ tipo: 'error', texto: err.message });
      }
    } finally {
      setOcupado(null);
    }
  }

  async function enviar(evento) {
    evento.preventDefault();
    setOcupado('enviar');
    setAviso(null);
    const cuerpo = { ...valores };
    if (!modoManual) delete cuerpo.nombreManual;
    if (!conCuenta) {
      delete cuerpo.email;
      delete cuerpo.password;
    }
    try {
      const r = conCuenta
        ? await api('/auth/registro', { metodo: 'POST', cuerpo })
        : await api('/clientes', { metodo: 'POST', cuerpo, token });
      setValores(INICIAL);
      setVerificacion(null);
      setModoManual(false);
      onRegistrado?.(r);
    } catch (err) {
      setErrores(err.campos || {});
      if (err.tipo === 'REQUIERE_REGISTRO_MANUAL') {
        setModoManual(true);
        setAviso({ tipo: 'advertencia', texto: err.message });
      } else {
        setAviso({ tipo: 'error', texto: err.message });
      }
    } finally {
      setOcupado(null);
    }
  }

  const puedeEnviar = (verificacion || modoManual) && !documentoInexistente && ocupado === null;
  const datos = verificacion?.datos;

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      <fieldset>
        <legend>Documento de identidad</legend>
        <div className="segmentado" role="radiogroup" aria-label="Tipo de documento">
          {['DNI', 'RUC'].map((tipo) => (
            <label key={tipo} className={valores.tipoDocumento === tipo ? 'activo' : ''}>
              <input
                type="radio" name="tipoDocumento" value={tipo}
                checked={valores.tipoDocumento === tipo}
                onChange={() => cambiar('tipoDocumento', tipo)}
              />
              {tipo === 'DNI' ? 'DNI (persona)' : 'RUC (negocio)'}
            </label>
          ))}
        </div>

        <Campo etiqueta={`Número de ${valores.tipoDocumento}`} error={errores.numeroDocumento} id="numeroDocumento">
          <div className="con-boton">
            <input
              id="numeroDocumento" inputMode="numeric" autoComplete="off" maxLength={largo}
              placeholder={valores.tipoDocumento === 'RUC' ? '11 dígitos' : '8 dígitos'}
              value={valores.numeroDocumento}
              onChange={(e) => cambiar('numeroDocumento', e.target.value.replace(/\D/g, ''))}
            />
            <button
              type="button" className="boton secundario" onClick={verificar}
              disabled={valores.numeroDocumento.length !== largo || ocupado !== null}
            >
              {ocupado === 'verificar' ? 'Verificando…' : 'Verificar'}
            </button>
          </div>
        </Campo>

        {datos && (
          <div className="verificado" role="status">
            <p className="verificado-titulo">
              Verificado en {valores.tipoDocumento === 'RUC' ? 'SUNAT' : 'RENIEC'}
            </p>
            <p className="verificado-nombre">{datos.nombreORazonSocial}</p>
            {valores.tipoDocumento === 'RUC' && (
              <>
                <p>
                  Estado: <strong>{datos.estado}</strong> · Condición: <strong>{datos.condicion}</strong>
                </p>
                {!rucHabilitado(datos.estado, datos.condicion) && (
                  <p className="nota-alerta">
                    Puede registrarse, pero no podrá confirmar pedidos con este RUC hasta que figure
                    como ACTIVO y HABIDO en SUNAT.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {modoManual && (
          <Campo
            etiqueta={valores.tipoDocumento === 'RUC' ? 'Razón social' : 'Nombres y apellidos'}
            ayuda="Escríbalo tal como figura en el documento. La tienda lo verificará más adelante."
            error={errores.nombreManual} id="nombreManual"
          >
            <input
              id="nombreManual" value={valores.nombreManual} maxLength={200}
              onChange={(e) => cambiar('nombreManual', e.target.value)}
            />
          </Campo>
        )}
      </fieldset>

      <fieldset>
        <legend>Datos de contacto</legend>
        <Campo
          etiqueta="Dirección" id="direccion" error={errores.direccion}
          ayuda={valores.tipoDocumento === 'RUC' ? 'Si la deja vacía se usa la dirección fiscal.' : 'Dirección del predio o de entrega.'}
        >
          <input
            id="direccion" value={valores.direccion} maxLength={255} autoComplete="street-address"
            onChange={(e) => cambiar('direccion', e.target.value)}
          />
        </Campo>
        <div className="dos-columnas">
          <Campo etiqueta="Teléfono (opcional)" id="telefono" error={errores.telefono}>
            <input
              id="telefono" inputMode="tel" value={valores.telefono} maxLength={16} autoComplete="tel"
              onChange={(e) => cambiar('telefono', e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Rubro pecuario" id="rubroPecuario" error={errores.rubroPecuario}>
            <select id="rubroPecuario" value={valores.rubroPecuario} onChange={(e) => cambiar('rubroPecuario', e.target.value)}>
              <option value="">Seleccione…</option>
              {RUBROS_PECUARIOS.map((r) => <option key={r.valor} value={r.valor}>{r.etiqueta}</option>)}
            </select>
          </Campo>
        </div>
      </fieldset>

      {conCuenta && (
        <fieldset>
          <legend>Su cuenta</legend>
          <div className="dos-columnas">
            <Campo etiqueta="Correo electrónico" id="email" error={errores.email}>
              <input
                id="email" type="email" value={valores.email} autoComplete="email"
                onChange={(e) => cambiar('email', e.target.value)}
              />
            </Campo>
            <Campo etiqueta="Contraseña" id="password" error={errores.password} ayuda="Mínimo 8 caracteres, con letras y números.">
              <input
                id="password" type="password" value={valores.password} autoComplete="new-password"
                onChange={(e) => cambiar('password', e.target.value)}
              />
            </Campo>
          </div>
        </fieldset>
      )}

      {aviso && <p className={`aviso ${aviso.tipo}`} role="alert">{aviso.texto}</p>}

      <button type="submit" className="boton principal" disabled={!puedeEnviar}>
        {ocupado === 'enviar' ? 'Registrando…' : conCuenta ? 'Crear mi cuenta' : 'Registrar cliente'}
      </button>
      {!verificacion && !modoManual && (
        <p className="ayuda centrada">Primero verifique el documento.</p>
      )}
    </form>
  );
}

function Campo({ etiqueta, id, error, ayuda, children }) {
  return (
    <div className={`campo${error ? ' con-error' : ''}`}>
      <label htmlFor={id}>{etiqueta}</label>
      {children}
      {ayuda && !error && <p className="ayuda">{ayuda}</p>}
      {error && <p className="error-campo">{error}</p>}
    </div>
  );
}
