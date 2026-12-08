import {test} from 'node:test';
import assert from 'node:assert/strict';
import {esFechaValida} from '../src/dto/LoteDTO.js';
import {validarCancelacion,validarFiltroPedidos,validarLineas,validarObservacion,validarReprogramacion} from '../src/dto/PedidoDTO.js';
import {dentroDelPlazo} from '../src/model/Pedido.js';
import {validarCambioUsuario} from '../src/dto/UsuarioDTO.js';
import {esVendible,repartirFefo} from '../src/model/Inventario.js';
import {validarAjuste,validarEntrada} from '../src/dto/InventarioDTO.js';
import {validarCategoria,validarFicha,validarProducto} from '../src/dto/ProductoDTO.js';
import {validarPeriodo,validarRangoPeriodo} from '../src/dto/MetricaDTO.js';
import {importeValido} from '../src/dto/validacion.js';
import {normalizarNombre} from '../src/model/Categoria.js';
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

test('PU-S4-1: plazo de 48 h para cancelar o reprogramar (RN04, RN05), con bordes',()=>{
 const t=h=>new Date(h);
 assert.equal(dentroDelPlazo('2026-11-12',t('2026-11-09T23:59:59-05:00'),48),true);
 assert.equal(dentroDelPlazo('2026-11-11',t('2026-11-09T00:00:01-05:00'),48),false);
 assert.equal(dentroDelPlazo('2026-11-11',t('2026-11-09T00:00:00-05:00'),48),true);
 assert.equal(dentroDelPlazo('2026-11-10',t('2026-11-09T08:00:00-05:00'),48),false);
});
test('PU-S4-2: filtros, motivo y reprogramación acumulan todos los errores',()=>{
 assert.throws(()=>validarFiltroPedidos({estado:'XYZ',cliente:'0',desde:'2026-13-01',hasta:'ayer'}),e=>e.status===400&&['estado','cliente','desde','hasta'].every(k=>!!e.campos[k]));
 assert.throws(()=>validarFiltroPedidos({desde:'2026-11-10',hasta:'2026-11-09'}),e=>e.campos.hasta==='La fecha final debe ser igual o posterior a la inicial.');
 assert.deepEqual(validarFiltroPedidos({estado:'CONFIRMADO',porPagina:'500'}),{estado:'CONFIRMADO',idCliente:null,desde:undefined,hasta:undefined,pagina:1,porPagina:100});
 assert.throws(()=>validarCancelacion({motivo:'x'.repeat(256)}),e=>e.campos.motivo==='El motivo admite hasta 255 caracteres.');
 assert.throws(()=>validarCancelacion({motivo:12}),e=>e.campos.motivo==='Ingrese el motivo como texto.');
 assert.deepEqual(validarCancelacion({motivo:'   '}),{motivo:null});
 assert.deepEqual(validarCancelacion(undefined),{motivo:null});
 assert.deepEqual(validarObservacion({observacion:' Recogió el hijo '}),{observacion:'Recogió el hijo'});
 assert.throws(()=>validarReprogramacion({}),e=>!!e.campos.idDetalle&&!!e.campos.idLoteDestino);
});

test('PU-S5-1: entrada, ajuste, ficha, producto y periodo validan todo a la vez (HU011, HU015, RNF04)',()=>{
 assert.deepEqual(validarEntrada({idProducto:6,cantidad:1}),{idProducto:6,loteFabricante:'SIN-LOTE',fechaVencimiento:null,cantidad:1,motivo:null});
 assert.equal(validarEntrada({idProducto:12,loteFabricante:' ad-1127 ',fechaVencimiento:'2027-11-09',cantidad:99999}).loteFabricante,'AD-1127');
 for(const cantidad of [0,100000,2.5,'3'])assert.throws(()=>validarEntrada({idProducto:6,cantidad}),e=>!!e.campos.cantidad);
 assert.throws(()=>validarEntrada({idProducto:6,cantidad:1,loteFabricante:'A'.repeat(41)}),e=>!!e.campos.loteFabricante);
 assert.throws(()=>validarAjuste({idExistencia:1,cantidad:0,motivo:'Merm'}),e=>!!e.campos.cantidad&&!!e.campos.motivo);
 assert.deepEqual(validarAjuste({idExistencia:1,cantidad:-3,motivo:' Merma '}),{idExistencia:1,cantidad:-3,motivo:'Merma'});
 const par=i=>({atributo:'Atributo '+i,valor:'v'});
 assert.throws(()=>validarFicha({fichaTecnica:Array.from({length:31},(_,i)=>par(i))}),e=>!!e.campos.fichaTecnica);
 assert.equal(validarFicha({fichaTecnica:Array.from({length:30},(_,i)=>par(i))}).fichaTecnica.length,30);
 assert.throws(()=>validarFicha({fichaTecnica:[{atributo:'Presentación',valor:'a'},{atributo:' PRESENTACION ',valor:'b'},{atributo:'x',valor:''}]}),
  e=>['fichaTecnica.1.atributo','fichaTecnica.2.atributo','fichaTecnica.2.valor'].every(k=>!!e.campos[k]));
 assert.equal(normalizarNombre(' Maíz Amarillo '),'maiz amarillo');
 // Corrección tras la revisión: misma comparación que utf8mb4_spanish_ci (ancho completo y ligaduras iguales; ñ distinta).
 assert.equal(normalizarNombre('Ｐｅｓｏ'),normalizarNombre('Peso'));
 assert.equal(normalizarNombre('Perﬁl'),normalizarNombre('Perfil'));
 assert.notEqual(normalizarNombre('Año'),normalizarNombre('Ano'));
 assert.equal(normalizarNombre('AÑO'),normalizarNombre('año'));
 assert.throws(()=>validarFicha({fichaTecnica:[{atributo:'Peso',valor:'1'},{atributo:'Ｐｅｓｏ',valor:'2'}]}),
  e=>e.campos['fichaTecnica.1.atributo']==='Este atributo ya está en la ficha.');
 assert.equal(validarFicha({fichaTecnica:[{atributo:'Año',valor:'2026'},{atributo:'Ano',valor:'x'}]}).fichaTecnica.length,2);
 assert.equal(importeValido(99999.99),true);assert.equal(importeValido(0.1+0.2),true);assert.equal(importeValido(1.005),false);assert.equal(importeValido(100000),false);
 assert.throws(()=>validarProducto({}),e=>['idCategoria','nombre','descripcion','precioUnitario','unidadMedida'].every(k=>!!e.campos[k]));
 assert.deepEqual(validarProducto({activo:false},{parcial:true}),{activo:false});
 assert.throws(()=>validarProducto({activo:'no'},{parcial:true}),e=>!!e.campos.activo);
 assert.throws(()=>validarCategoria({},{parcial:true}),e=>e.campos.general==='Indique al menos un cambio.');
 assert.deepEqual(validarPeriodo({}),{desde:null,hasta:null});
 assert.throws(()=>validarRangoPeriodo({desde:'2026-01-01',hasta:'2027-01-02'}),e=>!!e.campos.desde);
 assert.doesNotThrow(()=>validarRangoPeriodo({desde:'2026-01-01',hasta:'2027-01-01'}));
});
