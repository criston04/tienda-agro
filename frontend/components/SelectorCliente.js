'use client';

import { useState } from 'react';
import Campo from '@/components/Campo';
import Paginacion from '@/components/Paginacion';
import { useConsulta } from '@/lib/useConsulta';

export default function SelectorCliente({ cliente, idCliente, fijo, token, ocupado, error, alSeleccionar }) {
  const [buscador, setBuscador] = useState(false);
  const [texto, setTexto] = useState('');
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const params = new URLSearchParams({ buscar, pagina });
  const consulta = useConsulta(buscador && !fijo ? `/clientes?${params}` : null, token);
  const detalle = useConsulta(idCliente && !cliente ? `/clientes/${idCliente}` : null, token);
  const seleccionado = cliente || detalle.datos?.cliente;

  return (
    <section className="tarjeta">
      <h2>Cliente del pedido</h2>
      {idCliente ? (
        <p>
          <strong>{seleccionado?.nombreORazonSocial ?? `Cliente #${idCliente}`}</strong>
          {seleccionado && <> · {seleccionado.tipoDocumento} {seleccionado.numeroDocumento}</>}
        </p>
      ) : <p>Seleccione el cliente a nombre de quien se registrará el pedido.</p>}
      {error && <p className="error-campo" role="alert">{error}</p>}
      {detalle.error && <p className="ayuda">{detalle.error.message}</p>}
      {!fijo && (
        <button className="boton secundario pequeno" type="button" disabled={ocupado} aria-expanded={buscador}
          onClick={() => setBuscador(!buscador)}>
          {buscador ? 'Cerrar búsqueda' : idCliente ? 'Cambiar cliente' : 'Buscar cliente'}
        </button>
      )}
      {buscador && !fijo && (
        <>
          <form className="filtros acciones" onSubmit={(e) => {
            e.preventDefault();
            setBuscar(texto.trim());
            setPagina(1);
          }}>
            <Campo id="pedido-buscar-cliente" etiqueta="Documento o nombre" type="search" maxLength={100}
              value={texto} onChange={(e) => setTexto(e.target.value)} disabled={ocupado} />
            <button className="boton secundario" type="submit" disabled={ocupado}>Buscar</button>
          </form>
          {consulta.cargando && <p role="status">Buscando clientes…</p>}
          {consulta.error && <p className="aviso error" role="alert">{consulta.error.message}</p>}
          {consulta.datos && (
            <>
              {consulta.datos.clientes.length === 0 ? <p>No hay clientes para esta búsqueda.</p> : (
                <ul className="lista-clientes">
                  {consulta.datos.clientes.map((item) => (
                    <li key={item.id}>
                      <span>{item.nombreORazonSocial} · {item.tipoDocumento} {item.numeroDocumento}</span>
                      <button type="button" className="boton secundario pequeno" disabled={ocupado}
                        aria-label={`Elegir a ${item.nombreORazonSocial}`} onClick={() => {
                          alSeleccionar(item);
                          setBuscador(false);
                        }}>Elegir</button>
                    </li>
                  ))}
                </ul>
              )}
              <Paginacion resultado={consulta.datos} alCambiar={setPagina} />
            </>
          )}
        </>
      )}
    </section>
  );
}
