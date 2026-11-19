export default function Campo({ id, etiqueta, error, children, ...atributos }) {
  const accesibilidad = error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};

  return (
    <div className={`campo${error ? ' con-error' : ''}`}>
      <label htmlFor={id}>{etiqueta}</label>
      {children
        ? <select id={id} {...atributos} {...accesibilidad}>{children}</select>
        : <input id={id} {...atributos} {...accesibilidad} />}
      {error && <p id={`${id}-error`} className="error-campo">{error}</p>}
    </div>
  );
}
