import { loteDesdeFila } from '../model/LoteAnimal.js';
import { afectaUnaFila, marcadores } from './consultas.js';

const FUTURA = 'l.fecha_entrega > CURRENT_DATE';
const VIGENTE = `l.estado = 'ABIERTO' AND ${FUTURA}`;
const SELECT = `SELECT l.*, p.nombre AS nombre_producto, p.unidad_medida, p.cantidad_minima_pedido,
  (${VIGENTE}) AS vigente, (${FUTURA}) AS fecha_futura
  FROM lote_animal l JOIN producto p ON p.id_producto = l.id_producto`;
const paraOperar = fila => fila ? { ...loteDesdeFila(fila), fechaFutura: Boolean(fila.fecha_futura) } : null;

export function crearLoteAnimalRepository(ejecutor) {
  async function listar({ idProducto } = {}, abiertos) {
    const filtros = [];
    const valores = [];
    if (abiertos) filtros.push(VIGENTE, 'p.activo = 1', 'c.activo = 1');
    if (idProducto != null) {
      filtros.push('l.id_producto = ?');
      valores.push(idProducto);
    }
    const categoria = abiertos ? 'JOIN categoria c ON c.id_categoria = p.id_categoria' : '';
    const donde = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
    const orden = abiertos ? 'l.fecha_entrega, l.id_lote_animal' : 'l.fecha_entrega DESC, l.id_lote_animal DESC LIMIT 200';
    const [filas] = await ejecutor.execute(`${SELECT} ${categoria} ${donde} ORDER BY ${orden}`, valores);
    return filas.map(loteDesdeFila);
  }

  return {
    listarAbiertos: (filtro) => listar(filtro, true),
    listarTodos: (filtro) => listar(filtro, false),
    async buscarPorId(id) {
      const [[fila]] = await ejecutor.execute(`${SELECT} WHERE l.id_lote_animal = ?`, [id]);
      return loteDesdeFila(fila);
    },
    async buscarVarios(ids) {
      if (!ids.length) return new Map();
      const [filas] = await ejecutor.execute(
        `${SELECT} WHERE l.id_lote_animal IN (${marcadores(ids)})`, ids,
      );
      return new Map(filas.map(fila => [fila.id_lote_animal, paraOperar(fila)]));
    },
    async bloquear(id) {
      const [[fila]] = await ejecutor.execute(`${SELECT} WHERE l.id_lote_animal = ? FOR UPDATE OF l`, [id]);
      return paraOperar(fila);
    },
    async crear({ idProducto, fechaEntrega, cupoTotal, precioUnitario, idUsuario = null }) {
      const [resultado] = await ejecutor.execute(
        `INSERT INTO lote_animal (id_producto, fecha_entrega, cupo_total, cupo_disponible,
                                  precio_unitario, id_usuario_registro)
         SELECT ?, CAST(? AS DATE), ?, ?, ?, ? FROM DUAL WHERE CAST(? AS DATE) > CURRENT_DATE`,
        [idProducto, fechaEntrega, cupoTotal, cupoTotal, precioUnitario, idUsuario, fechaEntrega],
      );
      return resultado.affectedRows === 1 ? resultado.insertId : null;
    },
    async descontarCupo(id, cantidad, { precioUnitario } = {}) {
      const filtroPrecio = precioUnitario === undefined ? '' : 'AND precio_unitario = ?';
      const valores = [cantidad, id, cantidad];
      if (precioUnitario !== undefined) valores.push(precioUnitario);
      return afectaUnaFila(await ejecutor.execute(
        `UPDATE lote_animal SET cupo_disponible = cupo_disponible - ?
          WHERE id_lote_animal = ? AND cupo_disponible >= ? AND fecha_entrega > CURRENT_DATE
            AND estado = 'ABIERTO' ${filtroPrecio}`, valores,
      ));
    },
    // RN04, RN05: bloquea en orden de id (el mismo de /confirmar) y mide el plazo con el reloj de MySQL.
    async bloquearParaCambio(ids, horasPlazo) {
      if (!ids.length) return new Map();
      const [filas] = await ejecutor.execute(
        `SELECT l.*, p.nombre AS nombre_producto, p.unidad_medida, p.cantidad_minima_pedido,
                (${VIGENTE}) AS vigente, (${FUTURA}) AS fecha_futura,
                (NOW() <= TIMESTAMP(l.fecha_entrega) - INTERVAL ? HOUR) AS dentro_plazo
           FROM lote_animal l JOIN producto p ON p.id_producto = l.id_producto
          WHERE l.id_lote_animal IN (${marcadores(ids)}) ORDER BY l.id_lote_animal FOR UPDATE OF l`,
        [horasPlazo, ...ids],
      );
      return new Map(filas.map(fila => [fila.id_lote_animal,
        { ...paraOperar(fila), dentroDelPlazo: Boolean(fila.dentro_plazo) }]));
    },
    // RN04: devuelve cupos; chk_lote_cupo_tope es la red de seguridad contra una devolución doble.
    async devolverCupo(id, cantidad) {
      return afectaUnaFila(await ejecutor.execute(
        `UPDATE lote_animal SET cupo_disponible = cupo_disponible + ?
          WHERE id_lote_animal = ? AND cupo_disponible + ? <= cupo_total`,
        [cantidad, id, cantidad],
      ));
    },
    async fechaRecojo(ids) {
      if (!ids.length) return null;
      const [[{ fecha_recojo }]] = await ejecutor.execute(
        `SELECT MIN(fecha_entrega) AS fecha_recojo FROM lote_animal
          WHERE id_lote_animal IN (${marcadores(ids)}) FOR UPDATE`, ids,
      );
      return fecha_recojo;
    },
    async cambiarCupoTotal(id, cupoTotal) {
      return afectaUnaFila(await ejecutor.execute(
        `UPDATE lote_animal SET cupo_disponible = cupo_disponible + (? - cupo_total), cupo_total = ?
          WHERE id_lote_animal = ? AND estado <> 'CANCELADO' AND cupo_disponible + (? - cupo_total) >= 0`,
        [cupoTotal, cupoTotal, id, cupoTotal],
      ));
    },
    async cambiarFecha(id, fechaEntrega) {
      return afectaUnaFila(await ejecutor.execute(
        `UPDATE lote_animal SET fecha_entrega = ?
          WHERE id_lote_animal = ? AND estado <> 'CANCELADO' AND cupo_disponible = cupo_total
            AND CAST(? AS DATE) > CURRENT_DATE`,
        [fechaEntrega, id, fechaEntrega],
      ));
    },
    async cambiarPrecio(id, precioUnitario) {
      return afectaUnaFila(await ejecutor.execute(
        "UPDATE lote_animal SET precio_unitario = ? WHERE id_lote_animal = ? AND estado <> 'CANCELADO'",
        [precioUnitario, id],
      ));
    },
    async cambiarEstado(id, de, a) {
      const guarda = a === 'ABIERTO' ? 'AND fecha_entrega > CURRENT_DATE' : '';
      return afectaUnaFila(await ejecutor.execute(
        `UPDATE lote_animal SET estado = ? WHERE id_lote_animal = ? AND estado = ? ${guarda}`, [a, id, de],
      ));
    },
  };
}
