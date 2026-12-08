import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import bcrypt from 'bcryptjs';
import { prepararBase } from './entorno.js';
import { crearRepositorios } from '../src/repository/index.js';
import { crearApp } from '../src/app.js';
import { levantar } from '../test/apoyo.js';
import { crearMockJsonPe } from '../test/mock/mock-json-pe.js';

let pool, api, mock, token, cliente, adminId;
const llamar = async (method, ruta, body, t = token) => {
  const r = await fetch(api.url + '/api' + ruta, {method,
    headers: {'Content-Type':'application/json', ...(t ? {Authorization:`Bearer ${t}`} : {})},
    body: body === undefined ? undefined : JSON.stringify(body)});
  return {status:r.status, data: await r.json()};
};
const bien = (r, status=200) => {assert.equal(r.status,status,JSON.stringify(r.data));return r.data;};
const pedido = async lineas => bien(await llamar('POST','/pedidos',{idCliente:cliente,lineas}),201).pedido;
const confirmar = p => llamar('POST',`/pedidos/${p.id}/confirmar`);
const fila = async (sql,args=[]) => (await pool.query(sql,args))[0][0];

before(async () => {
  pool = await prepararBase();
  mock = await levantar(crearMockJsonPe({demoraMs:1000}).servidor);
  const repos = crearRepositorios(pool);
  adminId = await repos.usuarios.crear({nombre:'Administrador de prueba',email:'admin@prueba.invalid',
    passwordHash:await bcrypt.hash('Pruebas2026',4),rol:'ADMIN'});
  const config = {origenFrontend:'http://localhost:3000',jsonPe:{baseUrl:mock.url+'/api',token:'token-de-prueba',timeoutMs:300,cacheMinutos:10},
    jwt:{secreto:'secreto-exclusivo-de-pruebas-mysql-2026',expiraEn:'1h'},limites:{consultasAnonimasPorMinuto:100,consultasPersonalPorMinuto:100,loginPorMinuto:100},
    diasVigenciaVerificacion:30,negocio:{maxLineasPedido:20}};
  api = await levantar(createServer(crearApp({config,repos,rondasBcrypt:4})));
  token = bien(await llamar('POST','/auth/login',{email:'admin@prueba.invalid',password:'Pruebas2026'},null)).token;
  cliente = bien(await llamar('POST','/clientes',{tipoDocumento:'DNI',numeroDocumento:'12345678',direccion:'Caserío de prueba sin datos reales',rubroPecuario:'AVICULTURA'}),201).cliente.id;
});
after(async()=>{await api?.cerrar();await mock?.cerrar();await pool?.end();});

test('T12: 12 tablas reales, zona Lima y búsqueda sin tildes',async()=>{
  assert.equal(Number((await fila('SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=DATABASE()')).n),12);
  assert.equal((await fila('SELECT @@session.time_zone tz')).tz,'-05:00');
  const r=bien(await llamar('GET','/productos?buscar=maiz'));
  assert.equal(r.total,2); assert.equal(typeof r.productos[0].precioUnitario,'number');
});
test('T12: RN07 y asociación producto/lote se validan por HTTP',async()=>{
  assert.equal((await llamar('POST','/pedidos',{idCliente:cliente,lineas:[{idProducto:1,idLoteAnimal:1,cantidad:24}]})).status,409);
  assert.equal((await llamar('POST','/pedidos',{idCliente:cliente,lineas:[{idProducto:3,idLoteAnimal:1,cantidad:1}]})).status,409);
  assert.equal((await llamar('POST','/pedidos',{idCliente:cliente,lineas:[{idProducto:1,cantidad:25}]})).status,409);
});
test('T12: pedido mixto usa vencimiento desde fecha de recojo y no duplica descuento',async()=>{
  const p=await pedido([{idProducto:1,idLoteAnimal:1,cantidad:100},{idProducto:3,cantidad:2},{idProducto:12,cantidad:1}]);
  const confirmado=bien(await confirmar(p)).pedido;
  assert.equal(confirmado.estado,'CONFIRMADO');
  assert.match(confirmado.fechaRecojo,/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(Number((await fila('SELECT cantidad FROM existencia WHERE id_existencia=14')).cantidad),5);
  assert.equal(Number((await fila('SELECT cantidad FROM existencia WHERE id_existencia=15')).cantidad),23);
  assert.equal((await confirmar(p)).status,409);
  assert.equal(Number((await fila("SELECT COUNT(*) n FROM historial_pedido WHERE id_pedido=? AND evento='CAMBIO_ESTADO'",[p.id])).n),1);
});
test('T12: FEFO divide 20 unidades entre partidas de 15 y 50',async()=>{
  const p=await pedido([{idProducto:9,cantidad:20}]); bien(await confirmar(p));
  assert.equal(Number((await fila('SELECT cantidad FROM existencia WHERE id_existencia=8')).cantidad),0);
  assert.equal(Number((await fila('SELECT cantidad FROM existencia WHERE id_existencia=9')).cantidad),45);
});
test('T12: error tardío revierte cupo, stock, kárdex e historial',async()=>{
  const p=await pedido([{idProducto:1,idLoteAnimal:1,cantidad:25},{idProducto:3,cantidad:1}]);
  const antes=await fila('SELECT cupo_disponible cupo FROM lote_animal WHERE id_lote_animal=1');
  // La falta ocurre después de guardar el borrador: simula otra venta.
  await pool.query('UPDATE existencia SET cantidad=0 WHERE id_existencia=1');
  const r=await confirmar(p); assert.equal(r.status,409,JSON.stringify(r.data));
  assert.deepEqual(await fila('SELECT cupo_disponible cupo FROM lote_animal WHERE id_lote_animal=1'),antes);
  assert.equal((await fila('SELECT estado FROM pedido WHERE id_pedido=?',[p.id])).estado,'PENDIENTE');
  assert.equal(Number((await fila('SELECT COUNT(*) n FROM movimiento_inventario WHERE id_pedido=?',[p.id])).n),0);
  await pool.query('UPDATE existencia SET cantidad=58 WHERE id_existencia=1');
});
test('T12: precio cambiado produce conflicto sin descuentos',async()=>{
  const p=await pedido([{idProducto:7,cantidad:1}]);
  await pool.query('UPDATE producto SET precio_unitario=85 WHERE id_producto=7');
  const r=await confirmar(p); assert.equal(r.status,409); assert.equal(r.data.tipo,'PRECIO_CAMBIADO');
  assert.equal(Number((await fila('SELECT cantidad FROM existencia WHERE id_existencia=5')).cantidad),40);
  await pool.query('UPDATE producto SET precio_unitario=84 WHERE id_producto=7');
});
test('T12: CHECK y FK compuesta rechazan escrituras imposibles',async()=>{
  await assert.rejects(pool.query('UPDATE lote_animal SET cupo_disponible=-1 WHERE id_lote_animal=1'),e=>e.errno===3819);
  await assert.rejects(pool.query('UPDATE existencia SET cantidad=-1 WHERE id_existencia=1'),e=>e.errno===3819);
  const p=await pedido([{idProducto:6,cantidad:1}]);
  await assert.rejects(pool.query('UPDATE detalle_pedido SET id_lote_animal=1 WHERE id_pedido=?',[p.id]),e=>e.errno===1452);
});
test('T12: 16 confirmaciones simultáneas, 250 cupos, exactamente 10 éxitos',async()=>{
  const fecha=(await fila('SELECT DATE_FORMAT(CURRENT_DATE + INTERVAL 31 DAY,\'%Y-%m-%d\') fecha')).fecha;
  const lote=bien(await llamar('POST','/lotes',{idProducto:1,fechaEntrega:fecha,cupoTotal:250,precioUnitario:3.2}),201).lote;
  const borradores=await Promise.all(Array.from({length:16},()=>pedido([{idProducto:1,idLoteAnimal:lote.id,cantidad:25}])));
  const resultados=await Promise.all(borradores.map(confirmar));
  assert.equal(resultados.filter(r=>r.status===200).length,10,JSON.stringify(resultados.map(r=>r.data.tipo)));
  assert.ok(resultados.filter(r=>r.status!==200).every(r=>r.status===409));
  assert.equal(Number((await fila('SELECT cupo_disponible n FROM lote_animal WHERE id_lote_animal=?',[lote.id])).n),0);
});
test('T12: 8 pedidos simultáneos de 20, stock50, exactamente 2 éxitos',async()=>{
  await pool.query('UPDATE existencia SET cantidad=50 WHERE id_existencia=4');
  // Ajuste de fixture con movimiento para conservar el cuadre.
  await pool.query("INSERT INTO movimiento_inventario(id_existencia,tipo,cantidad,motivo,id_usuario) VALUES(4,'AJUSTE',-70,'Preparación de prueba concurrente',?)",[adminId]);
  const ps=await Promise.all(Array.from({length:8},()=>pedido([{idProducto:6,cantidad:20}])));
  const rs=await Promise.all(ps.map(confirmar));
  assert.equal(rs.filter(r=>r.status===200).length,2,JSON.stringify(rs.map(r=>r.data.tipo)));
  assert.ok(rs.filter(r=>r.status!==200).every(r=>r.status===409));
  const q=await fila('SELECT e.cantidad stock,SUM(m.cantidad) kardex FROM existencia e JOIN movimiento_inventario m USING(id_existencia) WHERE e.id_existencia=4 GROUP BY e.id_existencia');
  assert.equal(Number(q.stock),10);assert.equal(Number(q.kardex),10);
});
test('T12: cambios concurrentes de ADMIN conservan al menos uno activo',async()=>{
  const u=bien(await llamar('POST','/usuarios',{nombre:'Segundo administrador',email:'admin2@prueba.invalid',password:'Pruebas2026',rol:'ADMIN'}),201).usuario;
  const token2=bien(await llamar('POST','/auth/login',{email:u.email,password:'Pruebas2026'})).token;
  const rs=await Promise.all([llamar('PATCH',`/usuarios/${adminId}`,{rol:'VENDEDOR'},token),llamar('PATCH',`/usuarios/${u.id}`,{rol:'VENDEDOR'},token2)]);
  assert.equal(rs.filter(r=>r.status===200).length,1,JSON.stringify(rs));
  assert.equal(rs.filter(r=>r.status===409).length,1,JSON.stringify(rs));
  assert.equal(Number((await fila("SELECT COUNT(*) n FROM usuario WHERE rol='ADMIN' AND activo=1")).n),1);
});
