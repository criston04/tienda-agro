'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Campo from '@/components/Campo';
import EstadoPedido from '@/components/EstadoPedido';
import Paginacion from '@/components/Paginacion';
import { fechaCorta, fechaHora, soles } from '@/lib/formato';
import { consultaPedidos, ESTADOS_PEDIDO, rutaPedidos } from '@/lib/pedidos';
import { useConsulta } from '@/lib/useConsulta';

/**
 * Lista de pedidos con filtros en la dirección (GET /api/pedidos, HU007). La usan P12 (cliente: solo
 * los suyos, lo impone el backend) y P13 (personal: bandeja con fechas y cliente).
 */
export default function ListaPedidos({ token, base, aplicados, personal }) {
  const router = useRouter();
  const [filtros, setFiltros] = useState({ estado: '', desde: '', hasta: '', ...aplicados, pagina: undefined });
  const { datos, error, cargando, recargar } = useConsulta(rutaPedidos(aplicados), token);
  const campos = error?.campos ?? {};
  const cambiar = (campo) => (e) => setFiltros({ ...filtros, [campo]: e.target.value });
  const conFiltros = Boolean(aplicados.estado || aplicados.desde || aplicados.hasta);

  function filtrar(e) {
    e.preventDefault();
    router.push(`${base}${consultaPedidos({ ...filtros, pagina: 1 })}`);
  }

  return (
    <>
      <form className="tarjeta filtros" onSubmit={filtrar} aria-label="Filtros de pedidos">
        <Campo id="filtro-estado" etiqueta="Estado" value={filtros.estado} onChange={cambiar('estado')} error={campos.estado}>
          <option value="">Todos</option>
          {Object.entries(ESTADOS_PEDIDO).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </Campo>
        {personal && (
          <>
            <Campo id="filtro-desde" etiqueta="Registrados desde" type="date" value={filtros.desde} onChange={cambiar('desde')} error={campos.desde} />
            <Campo id="filtro-hasta" etiqueta="Hasta" type="date" value={filtros.hasta} onChange={cambiar('hasta')} error={campos.hasta} />
          </>
        )}
        <button className="boton principal" type="submit">Filtrar</button>
        {conFiltros && <Link className="boton secundario" href={base}>Quitar filtros</Link>}
      </form>
      {error && (
        <div className="aviso error" role="alert">
          <p>{error.message}</p>
          {!error.campos || Object.keys(error.campos).length === 0
            ? <button type="button" className="boton pequeno secundario" onClick={recargar}>Reintentar</button>
            : null}
        </div>
      )}
      {cargando && <p className="vacio" role="status">Cargando pedidos…</p>}
      {datos && (datos.pedidos.length === 0 ? (
        <p className="vacio">{conFiltros ? 'No hay pedidos con estos filtros.'
          : personal ? 'Aún no hay pedidos registrados.' : 'Aún no tiene pedidos. Puede armar uno desde el catálogo o los lotes.'}</p>
      ) : (
        <>
          <p className="ayuda">{datos.total === 1 ? '1 pedido' : `${datos.total} pedidos`}, del más reciente al más antiguo.</p>
          <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Pedidos">
            <table className="tabla tabla-apilable">
              <thead>
                <tr><th>Pedido</th>{personal && <th>Cliente</th>}<th>Registro</th><th>Recojo</th><th>Estado</th><th>Total</th>
                  <th><span className="solo-lector">Acciones</span></th></tr>
              </thead>
              <tbody>
                {datos.pedidos.map((pedido) => (
                  <tr key={pedido.id}>
                    <td data-etiqueta="Pedido"><strong>{pedido.codigo}</strong></td>
                    {personal && <td data-etiqueta="Cliente">{pedido.cliente.nombreORazonSocial}</td>}
                    <td data-etiqueta="Registro" className="numero">{fechaHora(pedido.fechaRegistro)}</td>
                    <td data-etiqueta="Recojo" className="numero">{pedido.fechaRecojo ? fechaCorta(pedido.fechaRecojo) : 'En tienda'}</td>
                    <td data-etiqueta="Estado"><EstadoPedido estado={pedido.estado} /></td>
                    <td data-etiqueta="Total" className="numero">{soles(pedido.total)}</td>
                    <td className="celda-accion">
                      <Link className="boton pequeno secundario" href={`${base}${consultaPedidos({ ...aplicados, id: pedido.id })}`}
                        aria-label={`Ver detalle del pedido ${pedido.codigo}`}>Ver detalle</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion resultado={datos} enlace={(numero) => `${base}${consultaPedidos({ ...aplicados, pagina: numero })}`} />
        </>
      ))}
    </>
  );
}
