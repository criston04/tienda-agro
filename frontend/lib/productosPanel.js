'use client';

import { useEffect, useState } from 'react';
import { api } from './api';

const POR_PAGINA = 48; // máximo que admite GET /api/productos

/**
 * Todos los productos (todas las páginas) de GET /api/productos. Con `todos` (solo ADMIN, alcance=todos)
 * incluye los inactivos y trae stockMinimo y activo; sin él, el catálogo público (lo que ve el VENDEDOR).
 */
export async function todosLosProductos({ token, todos = false, categoria = null } = {}) {
  const ruta = (pagina) => {
    const params = new URLSearchParams({ porPagina: String(POR_PAGINA), pagina: String(pagina) });
    if (categoria) params.set('categoria', String(categoria));
    if (todos) params.set('alcance', 'todos');
    return `/productos?${params}`;
  };
  const primera = await api(ruta(1), { token: todos ? token : undefined });
  const paginas = Math.ceil(primera.total / primera.porPagina);
  const restantes = await Promise.all(
    Array.from({ length: Math.max(0, paginas - 1) }, (_, i) => api(ruta(i + 2), { token: todos ? token : undefined })),
  );
  return [primera, ...restantes].flatMap(({ productos }) => productos);
}

// Lista de productos para los selectores del panel; `revision` permite volver a leerla tras un cambio.
export function useProductosPanel({ token, todos = false, categoria = null, revision = 0 } = {}) {
  const [estado, setEstado] = useState(null);
  const clave = `${todos}:${categoria}:${revision}:${token}`;
  useEffect(() => {
    let activo = true;
    todosLosProductos({ token, todos, categoria }).then(
      (productos) => { if (activo) setEstado({ clave, productos }); },
      (error) => { if (activo) setEstado({ clave, error }); },
    );
    return () => { activo = false; };
  }, [clave, token, todos, categoria]);
  const vigente = estado?.clave === clave;
  return {
    productos: vigente ? estado.productos ?? null : null,
    error: vigente ? estado.error ?? null : null,
    cargando: !vigente,
  };
}
