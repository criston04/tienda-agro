/**
 * Entidad Usuario: credenciales y rol de acceso (RF02, RF13).
 * Roles tomados de los actores del informe: Cliente/Productor, Vendedor, Administrador.
 */
export const ROLES = ['CLIENTE', 'VENDEDOR', 'ADMIN'];

export function usuarioDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_usuario,
    nombre: fila.nombre,
    email: fila.email,
    passwordHash: fila.password_hash,
    rol: fila.rol,
    activo: Boolean(fila.activo),
    fechaRegistro: fila.fecha_registro,
  };
}

// Lo único que puede salir hacia el navegador: nunca el hash de la contraseña
export function usuarioPublico(usuario) {
  return { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol };
}

export function usuarioAdministrable(usuario) {
  return { ...usuarioPublico(usuario), activo: usuario.activo, fechaRegistro: usuario.fechaRegistro };
}
