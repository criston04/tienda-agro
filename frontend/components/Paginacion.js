import Link from 'next/link';

export default function Paginacion({ resultado, alCambiar, enlace }) {
  const { pagina, total, porPagina } = resultado;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (paginas === 1 && pagina === 1) return null;

  function control(destino, texto, habilitado) {
    const clase = 'boton pequeno secundario';
    return enlace && habilitado
      ? <Link className={clase} href={enlace(destino)}>{texto}</Link>
      : <button className={clase} type="button" disabled={!habilitado} onClick={() => alCambiar?.(destino)}>{texto}</button>;
  }

  return (
    <nav className="paginacion" aria-label="Páginas">
      {control(Math.min(pagina - 1, paginas), 'Anterior', pagina > 1)}
      <span>Página {pagina} de {paginas}</span>
      {control(pagina + 1, 'Siguiente', pagina < paginas)}
    </nav>
  );
}
