'use client';

import { useState } from 'react';
import Campo from '@/components/Campo';
import { api } from '@/lib/api';
import { cuerpoAjuste, describirExistencia, saldoTrasAjuste } from '@/lib/inventario';

/**
 * Ajuste manual con motivo (POST /api/inventario/ajustes, solo ADMIN; RF12, RN02). El formulario solo se muestra
 * al ADMIN (V2 del diseño); el backend responde 403 a cualquier otro rol y 409 SIN_STOCK si el saldo quedaría negativo.
 */
export default function FormularioAjuste({ token, existencia, inicial = {}, alRegistrar, alCerrar }) {
  const [valores, setValores] = useState({ cantidad: inicial.cantidad ?? '', motivo: inicial.motivo ?? '' });
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const campos = error?.campos ?? {};
  const saldo = saldoTrasAjuste(existencia, valores.cantidad);
  const cambiar = (campo) => (e) => setValores({ ...valores, [campo]: e.target.value });

  async function ajustar(e) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const resultado = await api('/inventario/ajustes', {
        metodo: 'POST', cuerpo: cuerpoAjuste({ ...valores, idExistencia: existencia.id }), token,
      });
      alRegistrar(resultado);
    } catch (err) {
      setError(err);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="titulo-ajuste">
      <h2 id="titulo-ajuste">Ajustar existencia (solo administrador)</h2>
      <p>
        <strong>{existencia.producto?.nombre}</strong>, {describirExistencia(existencia)}.
        Saldo actual: <strong>{existencia.cantidad}</strong>{existencia.producto?.unidadMedida ? ` ${existencia.producto.unidadMedida}` : ''}.
      </p>
      <form className="formulario" onSubmit={ajustar}>
        <fieldset disabled={ocupado}>
          <div className="dos-columnas">
            <Campo id="ajuste-cantidad" etiqueta="Cantidad (negativa para restar)" type="number" required step={1}
              min={-99999} max={99999} inputMode="numeric" value={valores.cantidad}
              onChange={cambiar('cantidad')} error={campos.cantidad} />
            <Campo id="ajuste-motivo" etiqueta="Motivo" required minLength={5} maxLength={255}
              placeholder="Por ejemplo: merma por humedad en almacén" value={valores.motivo}
              onChange={cambiar('motivo')} error={campos.motivo} />
          </div>
          {saldo !== null && (
            <p className={saldo < 0 ? 'aviso advertencia' : 'ayuda'} role={saldo < 0 ? 'status' : undefined}>
              {saldo < 0
                ? `El ajuste dejaría el saldo en ${saldo}: el sistema no permite stock negativo (RN02).`
                : `Saldo resultante: ${saldo}.`}
            </p>
          )}
          {error && <p className="aviso error" role="alert">{campos.general || campos.idExistencia || error.message}</p>}
          <div className="acciones">
            <button type="submit" className="boton principal">Registrar ajuste</button>
            <button type="button" className="boton secundario" onClick={alCerrar}>Cerrar formulario</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
