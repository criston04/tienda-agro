export default function FichaTecnica({ ficha }) {
  return (
    <section className="tarjeta">
      <h2 id="ficha-tecnica">Ficha técnica</h2>
      {ficha.length ? (
        <table className="tabla ficha-tecnica" aria-labelledby="ficha-tecnica">
          <tbody>
            {ficha.map(({ atributo, valor }, indice) => (
              <tr key={indice}><th scope="row">{atributo}</th><td>{valor}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p className="subtitulo">Este producto aún no tiene ficha técnica.</p>}
    </section>
  );
}
