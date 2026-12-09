'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { atributosRepetidos, atributosVacios, fichaSugerida, MAX_PARES_FICHA } from '@/lib/catalogoAdmin';

/**
 * Editor de la ficha técnica (pares atributo/valor, RF05, HU004). Propone los atributos que ya usa otro producto
 * activo de la misma categoría (dato, no esquema: RNF05) y advierte, sin bloquear, si alguno queda sin valor.
 */
export default function EditorFicha({ filas, alCambiar, errores = {}, idCategoria, excluirProducto = null }) {
  const referencia = useFichaReferencia(idCategoria, excluirProducto);
  const sugeridos = fichaSugerida(referencia?.ficha, filas);
  const repetidos = atributosRepetidos(filas);
  const vacios = atributosVacios(filas);

  const cambiar = (indice, campo) => (e) => alCambiar(filas.map((fila, i) => (i === indice ? { ...fila, [campo]: e.target.value } : fila)));
  const quitar = (indice) => alCambiar(filas.filter((_, i) => i !== indice));
  function mover(indice, paso) {
    const destino = indice + paso;
    if (destino < 0 || destino >= filas.length) return;
    const copia = [...filas];
    [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
    alCambiar(copia);
  }
  const conEspacio = (nuevas) => [...filas, ...nuevas].slice(0, MAX_PARES_FICHA);

  return (
    <fieldset className="editor-ficha">
      <legend>Ficha técnica</legend>
      {sugeridos.length > 0 && (
        <div className="aviso advertencia">
          <p>Otros productos de esta categoría ({referencia.nombre}) describen: {sugeridos.map(({ atributo }) => atributo).join(', ')}.</p>
          <button type="button" className="boton pequeno secundario" onClick={() => alCambiar(conEspacio(sugeridos))}>
            Agregar {sugeridos.length === 1 ? 'el atributo sugerido' : `los ${sugeridos.length} atributos sugeridos`}
          </button>
        </div>
      )}
      {filas.length === 0 && <p className="ayuda">La ficha está vacía. Agregue pares como «Presentación: saco de 40 kg».</p>}
      <ol className="filas-ficha">
        {filas.map((fila, indice) => {
          const error = errores[indice] ?? {};
          const errorAtributo = error.atributo || repetidos[indice];
          return (
            <li key={indice} className="fila-ficha">
              <div className={`campo${errorAtributo ? ' con-error' : ''}`}>
                <label htmlFor={`ficha-atributo-${indice}`}>Atributo {indice + 1}</label>
                <input id={`ficha-atributo-${indice}`} maxLength={60} value={fila.atributo} onChange={cambiar(indice, 'atributo')}
                  aria-invalid={errorAtributo ? true : undefined} />
                {errorAtributo && <p className="error-campo">{errorAtributo}</p>}
              </div>
              <div className={`campo${error.valor ? ' con-error' : ''}`}>
                <label htmlFor={`ficha-valor-${indice}`}>Valor</label>
                <input id={`ficha-valor-${indice}`} maxLength={255} value={fila.valor} onChange={cambiar(indice, 'valor')}
                  aria-invalid={error.valor ? true : undefined} />
                {error.valor && <p className="error-campo">{error.valor}</p>}
              </div>
              <div className="acciones">
                <button type="button" className="boton pequeno secundario" onClick={() => mover(indice, -1)} disabled={indice === 0}
                  aria-label={`Subir atributo ${indice + 1}`}>↑</button>
                <button type="button" className="boton pequeno secundario" onClick={() => mover(indice, 1)} disabled={indice === filas.length - 1}
                  aria-label={`Bajar atributo ${indice + 1}`}>↓</button>
                <button type="button" className="boton pequeno peligro" onClick={() => quitar(indice)}
                  aria-label={`Quitar atributo ${indice + 1}`}>Quitar</button>
              </div>
            </li>
          );
        })}
      </ol>
      {vacios.length > 0 && (
        <p className="aviso advertencia" role="status">
          Sin valor: {vacios.join(', ')}. Estos atributos no se guardarán hasta que les ponga un valor.
        </p>
      )}
      <div className="acciones">
        <button type="button" className="boton pequeno secundario" disabled={filas.length >= MAX_PARES_FICHA}
          onClick={() => alCambiar(conEspacio([{ atributo: '', valor: '' }]))}>Agregar atributo</button>
        <span className="ayuda">{filas.length} de {MAX_PARES_FICHA} pares.</span>
      </div>
    </fieldset>
  );
}

// Ficha de otro producto activo de la categoría (GET /api/productos?categoria=N y GET /api/productos/:id).
function useFichaReferencia(idCategoria, excluirProducto) {
  const [estado, setEstado] = useState(null);
  const clave = `${idCategoria}:${excluirProducto}`;
  useEffect(() => {
    if (!idCategoria) return;
    let activo = true;
    (async () => {
      try {
        const { productos } = await api(`/productos?categoria=${idCategoria}&porPagina=48`);
        const otro = productos.find(({ id }) => id !== excluirProducto);
        if (!otro) {
          if (activo) setEstado({ clave, ficha: [] });
          return;
        }
        const { producto } = await api(`/productos/${otro.id}`);
        if (activo) setEstado({ clave, nombre: producto.nombre, ficha: producto.fichaTecnica ?? [] });
      } catch {
        // La sugerencia es una ayuda: si falla, el editor sigue funcionando sin ella.
        if (activo) setEstado({ clave, ficha: [] });
      }
    })();
    return () => { activo = false; };
  }, [clave, idCategoria, excluirProducto]);
  return estado?.clave === clave ? estado : null;
}
