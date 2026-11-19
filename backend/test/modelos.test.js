import {test} from 'node:test';
import assert from 'node:assert/strict';
import {esFechaValida} from '../src/dto/LoteDTO.js';
import {validarLineas} from '../src/dto/PedidoDTO.js';
import {validarCambioUsuario} from '../src/dto/UsuarioDTO.js';
import {esVendible,repartirFefo} from '../src/model/Inventario.js';
import {escenario} from './apoyo/http.js';

test('PU: calendario bisiesto y fechas inexistentes',()=>{
 assert.equal(esFechaValida('2028-02-29'),true);
 for(const s of ['2026-02-30','2026-13-01','2026-02-29','2026-00-01'])assert.equal(esFechaValida(s),false);
});
test('PU: errores por índice, máximo de líneas y booleanos estrictos',()=>{
 for(const lineas of [[],Array.from({length:21},(_,i)=>({idProducto:i+1,cantidad:1}))])assert.throws(()=>validarLineas({lineas}),e=>!!e.campos.lineas);
 assert.throws(()=>validarLineas({lineas:[{idProducto:1,cantidad:2.5},{idProducto:1,cantidad:1}]}),e=>!!e.campos['lineas.0.cantidad']&&!!e.campos['lineas.1']);
 assert.throws(()=>validarCambioUsuario({activo:'1'}),e=>!!e.campos.activo);
});
test('PU: FEFO, límite15días y referencia de recojo',()=>{
 assert.deepEqual(repartirFefo(20,[{id:1,cantidad:15},{id:2,cantidad:50}]),[{idExistencia:1,cantidad:15},{idExistencia:2,cantidad:5}]);
 assert.equal(repartirFefo(70,[{id:1,cantidad:15},{id:2,cantidad:50}]),null);
 const o={tipoControl:'STOCK_CON_VENCIMIENTO',hoy:'2026-11-09'};
 assert.equal(esVendible({fechaVencimiento:'2026-11-23'},o),false);
 assert.equal(esVendible({fechaVencimiento:'2026-11-24'},o),true);
 assert.equal(esVendible({fechaVencimiento:'2026-11-24'},{...o,fechaReferencia:'2026-11-16'}),false);
 assert.equal(esVendible({fechaVencimiento:null},o),false);
});
test('PS: pedido ajeno no se expone y RUC no habido no confirma',async t=>{
 const {pedir,cuenta}=await escenario(t);const a=await cuenta('CLIENTE',{tipoDocumento:'RUC',numeroDocumento:'20552103816',estadoSunat:'ACTIVO',condicionSunat:'NO HABIDO'}),b=await cuenta('CLIENTE');
 const r=await pedir('/pedidos','POST',{lineas:[{idProducto:6,cantidad:1}]},a.token);assert.equal(r.status,201);
 assert.equal((await pedir('/pedidos/'+r.cuerpo.pedido.id,'GET',undefined,b.token)).status,404);
 const c=await pedir('/pedidos/'+r.cuerpo.pedido.id+'/confirmar','POST',undefined,a.token);assert.equal(c.status,409);assert.equal(c.cuerpo.tipo,'CLIENTE_NO_HABILITADO');
});
test('PS: rollback en memoria conserva todas las partidas y el pedido pendiente',async t=>{
 const {pedir,cuenta,repos}=await escenario(t);const a=await cuenta('CLIENTE');
 const r=await pedir('/pedidos','POST',{lineas:[{idProducto:1,idLoteAnimal:1,cantidad:25},{idProducto:3,cantidad:1}]},a.token);assert.equal(r.status,201);
 repos.estado.existencias.find(x=>x.id===1).cantidad=0;
 const antes=structuredClone({lotes:repos.estado.lotes,movimientos:repos.estado.movimientos,historial:repos.estado.historial});
 assert.equal((await pedir('/pedidos/'+r.cuerpo.pedido.id+'/confirmar','POST',undefined,a.token)).status,409);
 assert.deepEqual({lotes:repos.estado.lotes,movimientos:repos.estado.movimientos,historial:repos.estado.historial},antes);
 assert.equal(repos.estado.pedidos[0].estado,'PENDIENTE');
});
