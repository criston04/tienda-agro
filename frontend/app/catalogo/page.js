'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Campo from '@/components/Campo';
import Paginacion from '@/components/Paginacion';
import TarjetaProducto from '@/components/TarjetaProducto';
import { useConsulta } from '@/lib/useConsulta';

function filtrosUrl({ categoria, buscar, pagina }) {
  const params = new URLSearchParams();
  if (categoria) params.set('categoria', categoria);
  if (buscar) params.set('buscar', buscar);
  if (pagina && pagina !== '1') params.set('pagina', pagina);
  return params.toString();
}

export default function Catalogo() {
  return (
    <>
      <h1>Catálogo</h1>
      <p className="subtitulo">Encuentre animales de crianza, alimentos e insumos veterinarios.</p>
      <Suspense fallback={<p className="vacio">Cargando catálogo…</p>}>
        <CatalogoConFiltros />
      </Suspense>
    </>
  );
}

function CatalogoConFiltros() {
  const params = useSearchParams();
  const router = useRouter();
  const categoria = params.get('categoria') ?? '';
  const buscar = params.get('buscar') ?? '';
  const pagina = params.get('pagina') ?? '';
  const consulta = filtrosUrl({ categoria, buscar, pagina });
  const categorias = useConsulta('/categorias');
  const productos = useConsulta(consulta ? `/productos?${consulta}` : '/productos');

  function url(filtros) {
    const consulta = filtrosUrl(filtros);
    return consulta ? `/catalogo/?${consulta}` : '/catalogo/';
  }

  return (
    <>
      <Filtros
        key={JSON.stringify([categoria, buscar])} categoria={categoria} buscar={buscar}
        categorias={categorias.datos?.categorias ?? []} error={productos.error?.campos?.categoria}
        alFiltrar={(filtros) => router.push(url(filtros))}
      />
      {categorias.error && <p className="aviso error" role="alert">Categorías. {categorias.error.message}</p>}
      {productos.error && <p className="aviso error" role="alert">{productos.error.message}</p>}
      {productos.cargando && <p className="vacio" role="status">Cargando productos…</p>}
      {productos.datos && (
        <>
          <p className="subtitulo" role="status">{productos.datos.total} productos encontrados</p>
          {productos.datos.productos.length ? (
            <div className="rejilla-productos">
              {productos.datos.productos.map((producto) => <TarjetaProducto key={producto.id} producto={producto} />)}
            </div>
          ) : <p className="vacio">No hay productos para estos filtros en esta página.</p>}
          <Paginacion resultado={productos.datos} enlace={(numero) => url({ categoria, buscar, pagina: String(numero) })} />
        </>
      )}
    </>
  );
}

function Filtros({ categoria, buscar, categorias, error, alFiltrar }) {
  const [texto, setTexto] = useState(buscar);
  const [seleccion, setSeleccion] = useState(categoria);
  const seleccionConocida = categorias.some(({ id }) => String(id) === seleccion);
  return (
    <form className="tarjeta filtros" onSubmit={(evento) => {
      evento.preventDefault();
      alFiltrar({ categoria: seleccion, buscar: texto.trim() });
    }}>
      <Campo id="categoria" etiqueta="Categoría" value={seleccion} error={error} onChange={(e) => setSeleccion(e.target.value)}>
        <option value="">Todas las categorías</option>
        {seleccion && !seleccionConocida && <option value={seleccion}>Categoría seleccionada</option>}
        {categorias.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
      </Campo>
      <Campo id="buscar-producto" etiqueta="Buscar producto" type="search" maxLength={100}
        value={texto} onChange={(e) => setTexto(e.target.value)} />
      <button className="boton principal" type="submit">Buscar</button>
    </form>
  );
}
