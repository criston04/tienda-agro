/**
 * Entidad Cliente (productor o criador) del dominio pecuario.
 * Traduce entre la fila de MySQL (snake_case) y el objeto que usa la aplicación.
 */
export function clienteDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_cliente,
    idUsuario: fila.id_usuario ?? null,
    tipoDocumento: fila.tipo_documento,
    numeroDocumento: fila.numero_documento,
    nombreORazonSocial: fila.nombre_o_razon_social,
    estadoSunat: fila.estado_sunat ?? null,
    condicionSunat: fila.condicion_sunat ?? null,
    direccion: fila.direccion,
    ubigeo: fila.ubigeo ?? null,
    telefono: fila.telefono ?? null,
    rubroPecuario: fila.rubro_pecuario,
    origenDatos: fila.origen_datos,
    fechaRegistro: fila.fecha_registro,
    fechaUltimaVerificacion: fila.fecha_ultima_verif ?? null,
  };
}

/**
 * Un cliente debe reverificarse contra SUNAT/RENIEC si nunca se verificó (registro manual)
 * o si su última verificación supera el plazo de vigencia.
 */
export function requiereReverificacion(cliente, diasVigencia, ahora = new Date()) {
  if (!cliente.fechaUltimaVerificacion) return true;
  const transcurridoMs = ahora.getTime() - new Date(cliente.fechaUltimaVerificacion).getTime();
  return transcurridoMs > diasVigencia * 24 * 60 * 60 * 1000;
}

/**
 * Propuesta RN09: un cliente con RUC solo puede pasar un pedido de Pendiente a Confirmado
 * si su estado en SUNAT es ACTIVO y su condición es HABIDO.
 * Se deja aquí para que PedidoService la use cuando se implemente RF07/RN08.
 */
export function puedeConfirmarPedido(cliente) {
  if (cliente.tipoDocumento !== 'RUC') return true;
  return cliente.estadoSunat === 'ACTIVO' && cliente.condicionSunat === 'HABIDO';
}
