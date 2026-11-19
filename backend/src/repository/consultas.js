export const patronLike = (texto) => `%${texto.replace(/[!%_]/g, (caracter) => '!' + caracter)}%`;
export const marcadores = (valores) => valores.map(() => '?').join(', ');
export const afectaUnaFila = ([resultado]) => resultado.affectedRows === 1;

export function duplicadoDe(err, indice) {
  return err.code === 'ER_DUP_ENTRY' && (err.sqlMessage ?? err.message ?? '').includes(indice);
}
