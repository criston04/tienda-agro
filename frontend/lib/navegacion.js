/**
 * Enlaces del personal por rol (RNF01: es comodidad de interfaz; cada ruta del backend exige su rol).
 * Se agrupan en «Panel» en el encabezado y se repiten como accesos en la portada.
 */
const PANEL = [
  { href: '/panel/pedidos/', texto: 'Pedidos', descripcion: 'Bandeja, despacho y entrega', roles: ['VENDEDOR', 'ADMIN'] },
  { href: '/panel/clientes/', texto: 'Clientes', descripcion: 'Registro y verificación con DNI o RUC', roles: ['VENDEDOR', 'ADMIN'] },
  { href: '/panel/inventario/', texto: 'Inventario', descripcion: 'Existencias, entradas, alertas y kárdex', roles: ['VENDEDOR', 'ADMIN'] },
  { href: '/panel/catalogo/', texto: 'Catálogo (admin)', descripcion: 'Categorías, productos y fichas técnicas', roles: ['ADMIN'] },
  { href: '/panel/lotes/', texto: 'Gestionar lotes', descripcion: 'Programación de lotes de animales', roles: ['ADMIN'] },
  { href: '/panel/metricas/', texto: 'Métricas', descripcion: 'Ventas, inventario crítico y lotes', roles: ['ADMIN'] },
  { href: '/panel/usuarios/', texto: 'Usuarios', descripcion: 'Cuentas del personal', roles: ['ADMIN'] },
  { href: '/panel/bitacora/', texto: 'Bitácora', descripcion: 'Consultas a json.pe', roles: ['ADMIN'] },
];

export const enlacesPanel = (rol) => PANEL.filter(({ roles }) => roles.includes(rol));
