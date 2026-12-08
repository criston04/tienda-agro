import { exigirCamposValidos } from '../dto/validacion.js';
import { ErrorAplicacion } from '../middleware/errores.js';
import { productoAdministrable, productoPublico } from '../model/Producto.js';
import { duplicadoDe } from '../repository/consultas.js';

const conflicto = (tipo, mensaje) => new ErrorAplicacion(409, tipo, mensaje);
const productoNoEncontrado = () => new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe el producto solicitado.');
const DUPLICADOS = {
  uq_categoria_nombre: 'Ya existe una categoría con ese nombre.',
  uq_producto_nombre: 'Ya existe un producto con ese nombre.',
  // RF05: red de seguridad si la colación iguala dos atributos que el DTO no detectó como repetidos.
  uq_ficha_atributo: 'Hay atributos repetidos en la ficha técnica (MySQL los considera iguales).',
};

// Un 1062 de nombre (la colación spanish_ci no distingue tildes ni mayúsculas) es un 409, no un 500.
async function sinDuplicar(operacion) {
  try {
    return await operacion();
  } catch (err) {
    const indice = Object.keys(DUPLICADOS).find((nombre) => duplicadoDe(err, nombre));
    if (indice) throw conflicto('DUPLICADO', DUPLICADOS[indice]);
    throw err;
  }
}

// D8 del plan: lo inactivo solo lo ve el ADMIN, para poder reactivarlo.
function exigirAdmin(actor) {
  if (!actor) throw new ErrorAplicacion(401, 'NO_AUTENTICADO', 'Debe iniciar sesión para continuar.');
  if (actor.rol !== 'ADMIN') throw new ErrorAplicacion(403, 'SIN_PERMISO', 'Su usuario no tiene permiso para realizar esta acción.');
}

export function crearProductoService({ repos, diasMinimosVencimiento = 15 }) {
  const opciones = { diasMinimosVencimiento, incluirInactivos: true };
  const administrable = async (ejecutor, id) => {
    const producto = await ejecutor.productos.buscarPorId(id, opciones);
    return { ...productoAdministrable(producto), fichaTecnica: await ejecutor.productos.listarFicha(id) };
  };

  return {
    async listarCategorias({ alcance } = {}, actor) {
      if (alcance !== 'todos') return repos.categorias.listarActivas();
      exigirAdmin(actor);
      return repos.categorias.listar({ incluirInactivas: true });
    },
    async listarProductos({ pagina, porPagina, alcance, ...filtros }, actor) {
      const todos = alcance === 'todos';
      if (todos) exigirAdmin(actor);
      const { productos, total } = await repos.productos.listar({
        ...filtros, limite: porPagina, desplazamiento: (pagina - 1) * porPagina, diasMinimosVencimiento,
        incluirInactivos: todos,
      });
      return { productos: productos.map(todos ? productoAdministrable : productoPublico), total, pagina, porPagina };
    },
    async obtenerProducto(id, { alcance } = {}, actor) {
      const todos = alcance === 'todos';
      if (todos) exigirAdmin(actor);
      const producto = await repos.productos.buscarPorId(id, { diasMinimosVencimiento, incluirInactivos: todos });
      if (!producto) throw productoNoEncontrado();
      const vista = todos ? productoAdministrable : productoPublico;
      return { ...vista(producto), fichaTecnica: await repos.productos.listarFicha(id) };
    },

    // RNF05: una familia nueva de productos se crea desde el panel, sin tocar el esquema.
    async crearCategoria(entrada) {
      const id = await sinDuplicar(() => repos.categorias.crear(entrada));
      return repos.categorias.buscarPorId(id);
    },
    async actualizarCategoria(id, cambios) {
      return sinDuplicar(() => repos.transaccion(async (tx) => {
        const categoria = await tx.categorias.bloquear(id);
        if (!categoria) throw new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe la categoría solicitada.');
        // RN03: el tipo de control decide las reglas de sus productos; no cambia si ya tiene productos.
        if (cambios.tipoControl !== undefined && cambios.tipoControl !== categoria.tipoControl
          && await tx.categorias.contarProductos(id) > 0) {
          throw conflicto('CATEGORIA_CON_PRODUCTOS', 'La categoría tiene productos: no se puede cambiar su tipo de control.');
        }
        await tx.categorias.actualizar(id, cambios);
        return tx.categorias.buscarPorId(id);
      }));
    },
    async crearProducto({ fichaTecnica = [], ...entrada }) {
      return sinDuplicar(() => repos.transaccion(async (tx) => {
        // FOR SHARE: la categoría no cambia de tipo de control mientras se le agrega el producto.
        const categoria = await tx.categorias.bloquear(entrada.idCategoria, { compartido: true });
        if (!categoria?.activo) exigirCamposValidos({ idCategoria: 'Seleccione una categoría válida.' });
        const id = await tx.productos.crear(entrada);
        await tx.productos.reemplazarFicha(id, fichaTecnica);
        return administrable(tx, id);
      }));
    },
    async actualizarProducto(id, cambios) {
      return sinDuplicar(() => repos.transaccion(async (tx) => {
        const producto = await tx.productos.bloquear(id);
        if (!producto) throw productoNoEncontrado();
        // RN01, RN03, RN04: el producto solo se mueve a una categoría activa con su mismo tipo de control.
        if (cambios.idCategoria !== undefined && cambios.idCategoria !== producto.categoria.id) {
          const destino = await tx.categorias.bloquear(cambios.idCategoria, { compartido: true });
          if (!destino?.activo || destino.tipoControl !== producto.categoria.tipoControl) {
            throw conflicto('CATEGORIA_NO_COMPATIBLE',
              'Solo puede mover el producto a una categoría activa del mismo tipo de control.');
          }
        }
        await tx.productos.actualizar(id, cambios);
        return administrable(tx, id);
      }));
    },
    // RF05: la ficha técnica se reemplaza completa en una transacción.
    async reemplazarFicha(id, { fichaTecnica }) {
      return sinDuplicar(() => repos.transaccion(async (tx) => {
        if (!await tx.productos.bloquear(id)) throw productoNoEncontrado();
        await tx.productos.reemplazarFicha(id, fichaTecnica);
        const { fichaTecnica: ficha, ...producto } = await administrable(tx, id);
        return { producto, fichaTecnica: ficha };
      }));
    },
  };
}
