import datosBase from './datos.json' with { type: 'json' };
import {productoDesdeFila, disponibilidadDe} from '../../src/model/Producto.js';
import {loteDesdeFila} from '../../src/model/LoteAnimal.js';
import {existenciaDesdeFila, esVendible, sumarDias} from '../../src/model/Inventario.js';
import {codigoPedido,centimos} from '../../src/model/Pedido.js';
export const hoyEnLima=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'}).format(new Date());
const copia=x=>x==null?null:structuredClone(x);
const texto=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const duplicado=()=>Object.assign(new Error('uq_lote_producto_fecha'),{code:'ER_DUP_ENTRY',sqlMessage:'uq_lote_producto_fecha'});
export function iniciarComercio(e,hoy,datos=datosBase){
 const d=structuredClone(datos), mover=f=>f==null?null:sumarDias(hoy(),Math.round((Date.parse(f)-Date.parse(d.fechaBase))/86400000));
 e.categorias=d.categoria.map(c=>({id:c.id_categoria,nombre:c.nombre,descripcion:c.descripcion,tipoControl:c.tipo_control,orden:c.orden,activo:!!c.activo}));
 e.productos=d.producto.map(p=>{const c=e.categorias.find(c=>c.id===p.id_categoria);return productoDesdeFila({...p,nombre_categoria:c.nombre,tipo_control:c.tipoControl})});
 e.fichas=d.ficha_tecnica;
 e.lotes=d.lote_animal.map(l=>{const p=e.productos.find(p=>p.id===l.id_producto);return loteDesdeFila({...l,fecha_entrega:mover(l.fecha_entrega),nombre_producto:p.nombre,unidad_medida:p.unidadMedida,cantidad_minima_pedido:p.cantidadMinimaPedido})});
 e.existencias=d.existencia.map(x=>existenciaDesdeFila({...x,fecha_vencimiento:mover(x.fecha_vencimiento)}));
 e.movimientos=e.existencias.map(x=>({idExistencia:x.id,tipo:'ENTRADA',cantidad:x.cantidad,idPedido:null,idUsuario:null,fechaHora:new Date()}));
 e.pedidos=[];e.lineas=[];e.historial=[];e.siguientePedido=1;e.siguienteLinea=1;
}
export function comercio(e,hoy){
 const categoria=p=>e.categorias.find(c=>c.id===p.categoria.id);
 const activo=p=>p&&p.activo&&categoria(p)?.activo;
 const lote=id=>{const l=e.lotes.find(l=>l.id===id);return l?{...copia(l),cupoReservado:l.cupoTotal-l.cupoDisponible,fechaFutura:l.fechaEntrega>hoy(),vigente:l.estado==='ABIERTO'&&l.fechaEntrega>hoy()}:null};
 const vendibles=(id,ref,dias=15)=>e.existencias.filter(x=>x.idProducto===id&&x.cantidad>0&&esVendible(x,{tipoControl:e.productos.find(p=>p.id===id).categoria.tipoControl,hoy:hoy(),diasMinimos:dias,fechaReferencia:ref})).sort((a,b)=>(a.fechaVencimiento??'9999').localeCompare(b.fechaVencimiento??'9999')||a.id-b.id);
 const producto=(id,dias=15)=>{const p=e.productos.find(p=>p.id===id);if(!activo(p))return null;const ls=e.lotes.filter(l=>l.producto.id===id&&lote(l.id).vigente);const animal=p.categoria.tipoControl==='LOTE_ANIMAL';const cant=animal?ls.reduce((a,l)=>a+l.cupoDisponible,0):vendibles(id,null,dias).reduce((a,x)=>a+x.cantidad,0);const proxima=ls.filter(l=>l.cupoDisponible>=p.cantidadMinimaPedido).map(l=>l.fechaEntrega).sort()[0]??null;return {...copia(p),disponibilidad:disponibilidadDe(p.categoria.tipoControl,cant,p.cantidadMinimaPedido,proxima)}};
 const fechaRecojo=ids=>ids.map(id=>lote(id)?.fechaEntrega).filter(Boolean).sort()[0]??null;
 const duplicada=(idProducto,fecha,id)=>e.lotes.some(l=>l.id!==id&&l.producto.id===idProducto&&l.fechaEntrega===fecha&&l.estado!=='CANCELADO');
 return {
 categorias:{async listarActivas(){return e.categorias.filter(c=>c.activo).sort((a,b)=>a.orden-b.orden||a.nombre.localeCompare(b.nombre)).map(c=>({...copia(c),totalProductos:e.productos.filter(p=>p.activo&&p.categoria.id===c.id).length}))}},
 productos:{
 async listar({idCategoria,buscar,limite=12,desplazamiento=0,diasMinimosVencimiento=15}){const ps=e.productos.filter(p=>activo(p)&&(!idCategoria||p.categoria.id===idCategoria)&&(!buscar||texto(p.nombre+' '+p.descripcion).includes(texto(buscar)))).sort((a,b)=>categoria(a).orden-categoria(b).orden||a.nombre.localeCompare(b.nombre,'es'));return {productos:ps.slice(desplazamiento,desplazamiento+limite).map(p=>producto(p.id,diasMinimosVencimiento)),total:ps.length}},
 async buscarPorId(id,{diasMinimosVencimiento=15}={}){return producto(id,diasMinimosVencimiento)},
 async listarFicha(id){return e.fichas.filter(f=>f.id_producto===id).sort((a,b)=>a.orden-b.orden||a.id_ficha_tecnica-b.id_ficha_tecnica).map(({atributo,valor})=>({atributo,valor}))},
 async buscarParaPedido(ids){return ids.map(id=>producto(id)).filter(Boolean)}},
 lotes:{
 async listarAbiertos({idProducto}={}){return e.lotes.map(l=>lote(l.id)).filter(l=>l.vigente&&activo(e.productos.find(p=>p.id===l.producto.id))&&(!idProducto||l.producto.id===idProducto)).sort((a,b)=>a.fechaEntrega.localeCompare(b.fechaEntrega)||a.id-b.id)},
 async listarTodos({idProducto}={}){return e.lotes.map(l=>lote(l.id)).filter(l=>!idProducto||l.producto.id===idProducto).sort((a,b)=>b.fechaEntrega.localeCompare(a.fechaEntrega)||b.id-a.id).slice(0,200)},
 async buscarPorId(id){return lote(id)},async bloquear(id){return lote(id)},async buscarVarios(ids){return new Map(ids.map(id=>[id,lote(id)]).filter(([,l])=>l))},async fechaRecojo(ids){return fechaRecojo(ids)},
 async crear(x){if(x.fechaEntrega<=hoy())return null;if(duplicada(x.idProducto,x.fechaEntrega))throw duplicado();const p=producto(x.idProducto),id=Math.max(0,...e.lotes.map(l=>l.id))+1;e.lotes.push({...x,id,producto:{id:p.id,nombre:p.nombre,unidadMedida:p.unidadMedida,cantidadMinimaPedido:p.cantidadMinimaPedido},estado:'ABIERTO',cupoDisponible:x.cupoTotal});return id},
 async descontarCupo(id,cantidad,{precioUnitario}={}){const l=e.lotes.find(l=>l.id===id);if(!l||!lote(id).vigente||l.cupoDisponible<cantidad||(precioUnitario!==undefined&&l.precioUnitario!==precioUnitario))return false;l.cupoDisponible-=cantidad;return true},
 async cambiarCupoTotal(id,total){const l=e.lotes.find(l=>l.id===id);if(!l||l.estado==='CANCELADO'||total<l.cupoTotal-l.cupoDisponible)return false;l.cupoDisponible+=total-l.cupoTotal;l.cupoTotal=total;return true},
 async cambiarFecha(id,fecha){const l=e.lotes.find(l=>l.id===id);if(!l||l.estado==='CANCELADO'||l.cupoDisponible!==l.cupoTotal||fecha<=hoy())return false;if(duplicada(l.producto.id,fecha,id))throw duplicado();l.fechaEntrega=fecha;return true},
 async cambiarPrecio(id,precio){const l=e.lotes.find(l=>l.id===id);if(!l||l.estado==='CANCELADO')return false;l.precioUnitario=precio;return true},
 async cambiarEstado(id,de,a){const l=e.lotes.find(l=>l.id===id);if(!l||l.estado!==de||(a==='ABIERTO'&&l.fechaEntrega<=hoy()))return false;if(a!=='CANCELADO'&&duplicada(l.producto.id,l.fechaEntrega,id))throw duplicado();l.estado=a;return true}},
 existencias:{
 async stockPorProducto(ids,dias,{fechaReferencia=null}={}){return ids.map(id=>({idProducto:id,stockNoVencido:vendibles(id,null,0).reduce((s,x)=>s+x.cantidad,0),stockVendible:vendibles(id,fechaReferencia,dias).reduce((s,x)=>s+x.cantidad,0)}))},
 async bloquearVendibles(id,ref,dias){return copia(vendibles(id,ref,dias))},
 async descontar(id,cantidad){const x=e.existencias.find(x=>x.id===id);if(!x||x.cantidad<cantidad)return false;x.cantidad-=cantidad;return true},
 async registrarMovimiento(x){e.movimientos.push({...x,id:e.movimientos.length+1,fechaHora:new Date()})}},
 pedidos:{
 async crear(x){const id=e.siguientePedido++;e.pedidos.push({...x,id,codigo:codigoPedido(id),estado:'PENDIENTE',total:0,fechaRegistro:new Date(),fechaConfirmacion:null});return id},
 async insertarLineas(id,lineas){for(const l of lineas)e.lineas.push({id:e.siguienteLinea++,idPedido:id,idProducto:l.idProducto,idLoteAnimal:l.idLoteAnimal??null,cantidad:l.cantidad,precioUnitario:l.precioUnitario,subtotal:centimos(l.precioUnitario)*l.cantidad/100})},
 async borrarLineas(id){e.lineas=e.lineas.filter(l=>l.idPedido!==id)},
 async recalcularTotal(id){e.pedidos.find(p=>p.id===id).total=e.lineas.filter(l=>l.idPedido===id).reduce((a,l)=>a+centimos(l.subtotal),0)/100},
 async bloquear(id){return copia(e.pedidos.find(p=>p.id===id))},
 async buscarPorId(id){const p=e.pedidos.find(p=>p.id===id);if(!p)return null;const c=e.clientes.find(c=>c.id===p.idCliente);return {...copia(p),cliente:{id:c.id,tipoDocumento:c.tipoDocumento,numeroDocumento:c.numeroDocumento,nombreORazonSocial:c.nombreORazonSocial},fechaRecojo:fechaRecojo(e.lineas.filter(l=>l.idPedido===id).map(l=>l.idLoteAnimal))}},
 async listarLineas(id){return e.lineas.filter(l=>l.idPedido===id).map(l=>{const p=e.productos.find(p=>p.id===l.idProducto);return {...copia(l),nombreProducto:p.nombre,unidadMedida:p.unidadMedida,tipoControl:p.categoria.tipoControl,fechaEntrega:lote(l.idLoteAnimal)?.fechaEntrega??null}})},
 async listarHistorial(id){return copia(e.historial.filter(h=>h.idPedido===id).map(h=>({...h,usuario:e.usuarios.find(u=>u.id===h.idUsuario)?.nombre})))},
 async cambiarEstado(id,de,a){const p=e.pedidos.find(p=>p.id===id);if(!p||p.estado!==de)return false;p.estado=a;if(a==='CONFIRMADO')p.fechaConfirmacion=new Date();return true},
 async registrarHistorial(h){e.historial.push({estadoAnterior:null,idLoteOrigen:null,idLoteDestino:null,observacion:null,...h,fechaHora:new Date()})}}
 };
}
