import Link from 'next/link';

// Página 404 propia (Next la exporta como out/404.html; Apache la sirve con ErrorDocument 404).
// Reemplaza la página por omisión de Next, que estaba en inglés y con fondo oscuro.
export const metadata = {
  title: 'Página no encontrada · Tu Tienda Agropecuaria de Confianza',
};

export default function NoEncontrada() {
  return (
    <section className="tarjeta angosta no-encontrada" aria-labelledby="titulo-404">
      <p className="codigo-error" aria-hidden="true">404</p>
      <h1 id="titulo-404">No encontramos esta página</h1>
      <p className="subtitulo">
        La dirección no existe o cambió. Revise que esté bien escrita o siga desde una de estas opciones.
      </p>
      <div className="acciones">
        <Link className="boton principal" href="/">Ir al inicio</Link>
        <Link className="boton secundario" href="/catalogo/">Ver catálogo</Link>
        <Link className="boton secundario" href="/lotes/">Ver lotes de animales</Link>
      </div>
    </section>
  );
}
