/**
 * Cuentas del personal para la EXPOSICIÓN con MySQL (despliegue/demo.ps1).
 * Crea admin@demo.pe (ADMIN) y vendedor@demo.pe (VENDEDOR), o, si ya existen, las reactiva con su rol
 * y les asigna una clave NUEVA generada al azar en cada arranque. Las claves solo se muestran en la
 * consola (como «npm run demo»): no se escriben en archivos ni en registros.
 *
 * Uso (lo llama demo.ps1 con las variables DB_* de la base de demostración):
 *   node scripts/cuentas-demo.js --demo
 * El argumento --demo evita crear estas cuentas por error en la base de producción.
 */
import { randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';

export const CUENTAS_DEMO = [
  { nombre: 'Administrador Demo', email: 'admin@demo.pe', rol: 'ADMIN' },
  { nombre: 'Vendedor Demo', email: 'vendedor@demo.pe', rol: 'VENDEDOR' },
];

// Sin caracteres que se confundan al dictarlos (0/O, 1/l/I). Cumple la política de AuthDTO: letras y números.
const LETRAS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
const DIGITOS = '23456789';

export function generarClaveDemo(azar = randomInt) {
  const tomar = (alfabeto, n) => Array.from({ length: n }, () => alfabeto[azar(alfabeto.length)]).join('');
  return `${tomar(LETRAS, 4)}-${tomar(DIGITOS, 4)}-${tomar(LETRAS, 2)}`;
}

export async function prepararCuentasDemo({ repos, generarClave = generarClaveDemo, rondasBcrypt = 10 }) {
  const resultado = [];
  for (const cuenta of CUENTAS_DEMO) {
    const clave = generarClave();
    const passwordHash = await bcrypt.hash(clave, rondasBcrypt);
    const existente = await repos.usuarios.buscarPorEmail(cuenta.email);
    if (existente) {
      await repos.usuarios.cambiarPassword(existente.id, passwordHash);
      await repos.usuarios.actualizar(existente.id, { rol: cuenta.rol, activo: true });
      resultado.push({ ...cuenta, clave, accion: 'clave renovada' });
    } else {
      await repos.usuarios.crear({ ...cuenta, passwordHash });
      resultado.push({ ...cuenta, clave, accion: 'creada' });
    }
  }
  return resultado;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv.includes('--demo')) {
    console.error('Uso: node scripts/cuentas-demo.js --demo   (solo para la base de demostración)');
    process.exit(2);
  }
  const { config } = await import('../src/config/env.js');
  const { crearPool } = await import('../src/repository/db.js');
  const { crearRepositorios } = await import('../src/repository/index.js');
  const pool = crearPool(config.db);
  try {
    const cuentas = await prepararCuentasDemo({ repos: crearRepositorios(pool) });
    for (const { email, rol, clave, accion } of cuentas) {
      console.log(`[demo] ${rol.padEnd(8)} ${email.padEnd(18)} clave ${clave}   (${accion})`);
    }
  } catch (err) {
    console.error(`No se pudieron preparar las cuentas de demostración: ${err.code ?? err.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
