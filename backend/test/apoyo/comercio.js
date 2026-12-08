import datosBase from './datos.json' with { type: 'json' };
import {productoDesdeFila, disponibilidadDe} from '../../src/model/Producto.js';
import {loteDesdeFila} from '../../src/model/LoteAnimal.js';
import {existenciaDesdeFila, esVendible, sumarDias, diasEntre} from '../../src/model/Inventario.js';
import {normalizarNombre} from '../../src/model/Categoria.js';
import {codigoPedido,centimos,dentroDelPlazo} from '../../src/model/Pedido.js';
export const fechaEnLima=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'}).format(d);
export const hoyEnLima=()=>fechaEnLima(new Date());
export const horaEnLima=()=>new Intl.DateTimeFormat('en-GB',{timeZone:'America/Lima',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date());
const copia=x=>x==null?null:structuredClone(x);
const texto=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const duplicado=(indice='uq_lote_producto_fecha')=>Object.assign(new Error(indice),{code:'ER_DUP_ENTRY',sqlMessage:indice});
const errorMysql=(errno,mensaje)=>Object.assign(new Error(mensaje),{errno});
export function iniciarComercio(e,hoy,datos=datosBase,ahora=()=>new Date()){
 const d=structuredClone(datos), mover=f=>f==null?null:sumarDias(hoy(),Math.round((Date.parse(f)-Date.parse(d.fechaBase))/86400000));
 e.categorias=d.categoria.map(c=>({id:c.id_categoria,nombre:c.nombre,descripcion:c.descripcion,tipoControl:c.tipo_control,orden:c.orden,activo:!!c.activo}));
 e.productos=d.producto.map(p=>{const c=e.categorias.find(c=>c.id===p.id_categoria);return productoDesdeFila({...p,nombre_categoria:c.nombre,tipo_control:c.tipoControl})});
 e.fichas=d.ficha_tecnica;
 e.lotes=d.lote_animal.map(l=>{const p=e.productos.find(p=>p.id===l.id_producto);return loteDesdeFila({...l,fecha_entrega:mover(l.fecha_entrega),nombre_producto:p.nombre,unidad_medida:p.unidadMedida,cantidad_minima_pedido:p.cantidadMinimaPedido})});
 e.existencias=d.existencia.map(x=>existenciaDesdeFila({...x,fecha_vencimiento:mover(x.fecha_vencimiento)}));
 e.movimientos=e.existencias.map((x,i)=>({id:i+1,idExistencia:x.id,tipo:'ENTRADA',cantidad:x.cantidad,motivo:'Carga inicial de datos de ejemplo',idPedido:null,idUsuario:null,fechaHora:ahora()}));
 e.pedidos=[];e.lineas=[];e.historial=[];e.siguientePedido=1;e.siguienteLinea=1;
}
export function comercio(e,hoy,ahora=()=>new Date()){
 const categoria=p=>e.categorias.find(c=>c.id===p.categoria.id);
 const activo=p=>p&&p.activo&&categoria(p)?.activo;
 const lote=id=>{const l=e.lotes.find(l=>l.id===id);return l?{...copia(l),cupoReservado:l.cupoTotal-l.cupoDisponible,fechaFutura:l.fechaEntrega>hoy(),vigente:l.estado==='ABIERTO'&&l.fechaEntrega>hoy()}:null};
 const vendibles=(id,ref,dias=15)=>e.existencias.filter(x=>x.idProducto===id&&x.cantidad>0&&esVendible(x,{tipoControl:e.productos.find(p=>p.id===id).categoria.tipoControl,hoy:hoy(),diasMinimos:dias,fechaReferencia:ref})).sort((a,b)=>(a.fechaVencimiento??'9999').localeCompare(b.fechaVencimiento??'9999')||a.id-b.id);
 const producto=(id,dias=15,todos=false)=>{const p=e.productos.find(p=>p.id===id);if(!p||(!todos&&!activo(p)))return null;const ls=e.lotes.filter(l=>l.producto.id===id&&lote(l.id).vigente);const animal=p.categoria.tipoControl==='LOTE_ANIMAL';const cant=animal?ls.reduce((a,l)=>a+l.cupoDisponible,0):vendibles(id,null,dias).reduce((a,x)=>a+x.cantidad,0);const proxima=ls.filter(l=>l.cupoDisponible>=p.cantidadMinimaPedido).map(l=>l.fechaEntrega).sort()[0]??null;return {...copia(p),disponibilidad:disponibilidadDe(p.categoria.tipoControl,cant,p.cantidadMinimaPedido,proxima)}};
 const fechaRecojo=ids=>ids.map(id=>lote(id)?.fechaEntrega).filter(Boolean).sort()[0]??null;
 const vistaPedido=p=>{const c=e.clientes.find(c=>c.id===p.idCliente);return {...copia(p),cliente:{id:c.id,tipoDocumento:c.tipoDocumento,numeroDocumento:c.numeroDocumento,nombreORazonSocial:c.nombreORazonSocial},fechaRecojo:fechaRecojo(e.lineas.filter(l=>l.idPedido===p.id).map(l=>l.idLoteAnimal))}};
 // Neto de SALIDA y DEVOLUCION del pedido por existencia (negativo = aún fuera del almacén).
 const netoPedido=idPedido=>{const neto=new Map();for(const m of e.movimientos)if(m.idPedido===idPedido&&(m.tipo==='SALIDA'||m.tipo==='DEVOLUCION'))neto.set(m.idExistencia,(neto.get(m.idExistencia)??0)+m.cantidad);return neto};
 // Mismos CHECK que movimiento_inventario (signo, pedido, motivo del ajuste, usuario): violarlos es un 3819.
 const movimiento=x=>{const m={motivo:null,idPedido:null,idUsuario:null,...x};const signo=m.tipo==='SALIDA'?m.cantidad<0:m.tipo==='AJUSTE'?m.cantidad!==0:m.cantidad>0;if(!signo||(['SALIDA','DEVOLUCION'].includes(m.tipo))!==(m.idPedido!=null)||(m.tipo==='AJUSTE'&&String(m.motivo??'').trim().length<5)||(m.tipo!=='ENTRADA'&&m.idUsuario==null))throw errorMysql(3819,'chk_movimiento');const id=e.movimientos.length+1;e.movimientos.push({...m,id,fechaHora:ahora()});return id};
 const nombreUnico=(lista,nombre,id,indice)=>{if(lista.some(x=>x.id!==id&&normalizarNombre(x.nombre)===normalizarNombre(nombre)))throw duplicado(indice)};
 const tipoDe=idProducto=>e.productos.find(p=>p.id===idProducto).categoria.tipoControl;
 const vistaExistencia=(x,dias=15)=>{const p=e.productos.find(p=>p.id===x.idProducto);return {...copia(x),producto:{id:p.id,nombre:p.nombre,unidadMedida:p.unidadMedida,tipoControl:p.categoria.tipoControl},diasParaVencer:x.fechaVencimiento==null?null:diasEntre(hoy(),x.fechaVencimiento),vendible:esVendible(x,{tipoControl:p.categoria.tipoControl,hoy:hoy(),diasMinimos:dias})}};
 const vistaMovimiento=m=>{const x=e.existencias.find(x=>x.id===m.idExistencia),p=e.productos.find(p=>p.id===x.idProducto);return {...copia(m),existencia:{id:x.id,loteFabricante:x.loteFabricante,fechaVencimiento:x.fechaVencimiento},producto:{id:p.id,nombre:p.nombre},codigoPedido:m.idPedido==null?null:codigoPedido(m.idPedido),usuario:e.usuarios.find(u=>u.id===m.idUsuario)?.nombre??null}};
 const ordenNombre=(a,b)=>a.nombre.localeCompare(b.nombre,'es',{sensitivity:'base'});
 const duplicada=(idProducto,fecha,id)=>e.lotes.some(l=>l.id!==id&&l.producto.id===idProducto&&l.fechaEntrega===fecha&&l.estado!=='CANCELADO');
 return {
 categorias:{
 async listar({incluirInactivas=false}={}){return e.categorias.filter(c=>incluirInactivas||c.activo).sort((a,b)=>a.orden-b.orden||a.nombre.localeCompare(b.nombre)||a.id-b.id).map(c=>{const {activo,...resto}=copia(c);return {...resto,...(incluirInactivas&&{activo}),totalProductos:e.productos.filter(p=>(incluirInactivas||p.activo)&&p.categoria.id===c.id).length}})},
 async listarActivas(){return this.listar()},
 async buscarPorId(id){const c=e.categorias.find(c=>c.id===id);return c?{...copia(c),totalProductos:e.productos.filter(p=>p.categoria.id===id).length}:null},
 async bloquear(id){return copia(e.categorias.find(c=>c.id===id)??null)},
 async crear({nombre,descripcion=null,tipoControl,orden=0}){nombreUnico(e.categorias,nombre,null,'uq_categoria_nombre');const id=Math.max(0,...e.categorias.map(c=>c.id))+1;e.categorias.push({id,nombre,descripcion,tipoControl,orden,activo:true});return id},
 // Como el JOIN de MySQL: los productos leen nombre y tipo de su categoría.
 async actualizar(id,cambios){const c=e.categorias.find(c=>c.id===id);if(!c)return false;if(cambios.nombre!==undefined)nombreUnico(e.categorias,cambios.nombre,id,'uq_categoria_nombre');for(const k of ['nombre','descripcion','tipoControl','orden','activo'])if(cambios[k]!==undefined)c[k]=cambios[k];for(const p of e.productos)if(p.categoria.id===id)Object.assign(p.categoria,{nombre:c.nombre,tipoControl:c.tipoControl});return true},
 async contarProductos(id){return e.productos.filter(p=>p.categoria.id===id).length}},
 productos:{
 async listar({idCategoria,buscar,limite=12,desplazamiento=0,diasMinimosVencimiento=15,incluirInactivos=false}){const ps=e.productos.filter(p=>(incluirInactivos||activo(p))&&(!idCategoria||p.categoria.id===idCategoria)&&(!buscar||texto(p.nombre+' '+p.descripcion).includes(texto(buscar)))).sort((a,b)=>categoria(a).orden-categoria(b).orden||a.nombre.localeCompare(b.nombre,'es'));return {productos:ps.slice(desplazamiento,desplazamiento+limite).map(p=>producto(p.id,diasMinimosVencimiento,incluirInactivos)),total:ps.length}},
 async buscarPorId(id,{diasMinimosVencimiento=15,incluirInactivos=false}={}){return producto(id,diasMinimosVencimiento,incluirInactivos)},
 async listarFicha(id){return e.fichas.filter(f=>f.id_producto===id).sort((a,b)=>a.orden-b.orden||a.id_ficha_tecnica-b.id_ficha_tecnica).map(({atributo,valor})=>({atributo,valor}))},
 async buscarParaPedido(ids){return ids.map(id=>producto(id)).filter(Boolean)},
 async bloquear(id){return copia(e.productos.find(p=>p.id===id)??null)},
 async crear(x){nombreUnico(e.productos,x.nombre,null,'uq_producto_nombre');const c=e.categorias.find(c=>c.id===x.idCategoria);if(!c)throw errorMysql(1452,'fk_producto_categoria');const id=Math.max(0,...e.productos.map(p=>p.id))+1;e.productos.push(productoDesdeFila({id_producto:id,id_categoria:c.id,nombre_categoria:c.nombre,tipo_control:c.tipoControl,nombre:x.nombre,descripcion:x.descripcion,imagen_url:x.imagenUrl??null,precio_unitario:x.precioUnitario,unidad_medida:x.unidadMedida,cantidad_minima_pedido:x.cantidadMinimaPedido??1,stock_minimo:x.stockMinimo??0,activo:1}));return id},
 async actualizar(id,cambios){const p=e.productos.find(p=>p.id===id);if(cambios.nombre!==undefined)nombreUnico(e.productos,cambios.nombre,id,'uq_producto_nombre');for(const k of ['nombre','descripcion','imagenUrl','precioUnitario','unidadMedida','cantidadMinimaPedido','stockMinimo','activo'])if(cambios[k]!==undefined)p[k]=cambios[k];if(cambios.idCategoria!==undefined){const c=e.categorias.find(c=>c.id===cambios.idCategoria);if(!c)throw errorMysql(1452,'fk_producto_categoria');p.categoria={id:c.id,nombre:c.nombre,tipoControl:c.tipoControl}}},
 // uq_ficha_atributo con la colación spanish_ci: «Presentación» y «presentacion» chocan.
 async reemplazarFicha(id,ficha){const vistos=new Set();for(const {atributo} of ficha){const k=normalizarNombre(atributo);if(vistos.has(k))throw duplicado('uq_ficha_atributo');vistos.add(k)}let sig=Math.max(0,...e.fichas.map(f=>f.id_ficha_tecnica));e.fichas=e.fichas.filter(f=>f.id_producto!==id).concat(ficha.map(({atributo,valor},i)=>({id_ficha_tecnica:++sig,id_producto:id,atributo,valor,orden:i+1})))}},
 lotes:{
 async listarAbiertos({idProducto}={}){return e.lotes.map(l=>lote(l.id)).filter(l=>l.vigente&&activo(e.productos.find(p=>p.id===l.producto.id))&&(!idProducto||l.producto.id===idProducto)).sort((a,b)=>a.fechaEntrega.localeCompare(b.fechaEntrega)||a.id-b.id)},
 async listarTodos({idProducto}={}){return e.lotes.map(l=>lote(l.id)).filter(l=>!idProducto||l.producto.id===idProducto).sort((a,b)=>b.fechaEntrega.localeCompare(a.fechaEntrega)||b.id-a.id).slice(0,200)},
 async buscarPorId(id){return lote(id)},async bloquear(id){return lote(id)},
 async bloquearParaCambio(ids,horas){return new Map(ids.map(id=>[id,lote(id)]).filter(([,l])=>l).map(([id,l])=>[id,{...l,dentroDelPlazo:dentroDelPlazo(l.fechaEntrega,ahora(),horas)}]))},
 async devolverCupo(id,cantidad){const l=e.lotes.find(l=>l.id===id);if(!l||l.cupoDisponible+cantidad>l.cupoTotal)return false;l.cupoDisponible+=cantidad;return true},async buscarVarios(ids){return new Map(ids.map(id=>[id,lote(id)]).filter(([,l])=>l))},async fechaRecojo(ids){return fechaRecojo(ids)},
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
 async registrarMovimiento(x){return movimiento(x)},
 async listar({idProducto=null,soloConSaldo=true,diasMinimos=15}={}){return e.existencias.filter(x=>(idProducto==null||x.idProducto===idProducto)&&(!soloConSaldo||x.cantidad>0)).map(x=>vistaExistencia(x,diasMinimos)).sort((a,b)=>ordenNombre(a.producto,b.producto)||a.idProducto-b.idProducto||(a.fechaVencimiento??'9999').localeCompare(b.fechaVencimiento??'9999')||a.id-b.id)},
 async buscarPorId(id,{diasMinimos=15}={}){const x=e.existencias.find(x=>x.id===id);return x?vistaExistencia(x,diasMinimos):null},
 // uq_existencia_lote: mismo producto, lote y vencimiento (NULL = 9999-12-31) suma a la misma fila.
 async sumarOCrear({idProducto,loteFabricante,fechaVencimiento,cantidad}){const x=e.existencias.find(x=>x.idProducto===idProducto&&normalizarNombre(x.loteFabricante)===normalizarNombre(loteFabricante)&&(x.fechaVencimiento??'9999-12-31')===(fechaVencimiento??'9999-12-31'));if(x){x.cantidad+=cantidad;return x.id}const id=Math.max(0,...e.existencias.map(x=>x.id))+1;e.existencias.push({id,idProducto,loteFabricante,fechaVencimiento:fechaVencimiento??null,cantidad,fechaRegistro:ahora()});return id},
 async ajustar(id,cantidad){const x=e.existencias.find(x=>x.id===id);if(!x||x.cantidad+cantidad<0)return false;x.cantidad+=cantidad;return true},
 async buscarMovimiento(id){const m=e.movimientos.find(m=>m.id===id);return m?vistaMovimiento(m):null},
 async listarMovimientos({idProducto,idExistencia,tipo,desde,hasta,limite=50,desplazamiento=0}){const ms=e.movimientos.filter(m=>(idProducto==null||e.existencias.find(x=>x.id===m.idExistencia).idProducto===idProducto)&&(idExistencia==null||m.idExistencia===idExistencia)&&(tipo==null||m.tipo===tipo)&&(desde==null||fechaEnLima(m.fechaHora)>=desde)&&(hasta==null||fechaEnLima(m.fechaHora)<=hasta)).sort((a,b)=>b.id-a.id);return {movimientos:ms.slice(desplazamiento,desplazamiento+limite).map(vistaMovimiento),total:ms.length}},
 async porVencer(dias){const limite=sumarDias(hoy(),dias);return e.existencias.filter(x=>x.cantidad>0&&x.fechaVencimiento!=null&&x.fechaVencimiento<limite).sort((a,b)=>a.fechaVencimiento.localeCompare(b.fechaVencimiento)||a.id-b.id).map(x=>({idExistencia:x.id,producto:{id:x.idProducto,nombre:e.productos.find(p=>p.id===x.idProducto).nombre},loteFabricante:x.loteFabricante,fechaVencimiento:x.fechaVencimiento,diasParaVencer:diasEntre(hoy(),x.fechaVencimiento),cantidad:x.cantidad}))},
 async bajoMinimo(dias){return e.productos.filter(p=>activo(p)&&p.categoria.tipoControl!=='LOTE_ANIMAL').map(p=>({idProducto:p.id,nombre:p.nombre,unidadMedida:p.unidadMedida,stockVendible:vendibles(p.id,null,dias).reduce((s,x)=>s+x.cantidad,0),stockMinimo:p.stockMinimo})).filter(a=>a.stockVendible<a.stockMinimo).sort((a,b)=>ordenNombre(a,b)||a.idProducto-b.idProducto)},
 async devolverSalidas({idPedido,idUsuario,motivo}){const salio=new Map();for(const m of e.movimientos)if(m.idPedido===idPedido&&m.tipo==='SALIDA')salio.set(m.idExistencia,(salio.get(m.idExistencia)??0)-m.cantidad);for(const [idExistencia,cantidad] of salio){e.existencias.find(x=>x.id===idExistencia).cantidad+=cantidad;movimiento({idExistencia,tipo:'DEVOLUCION',cantidad,motivo,idPedido,idUsuario})}return salio.size},
 async salidasPorVencer(idPedido,ref,dias){const ref2=ref&&ref>hoy()?ref:hoy(),limite=sumarDias(ref2,dias);return [...netoPedido(idPedido)].filter(([,n])=>n<0).map(([id,n])=>({x:e.existencias.find(x=>x.id===id),n})).filter(({x})=>x.fechaVencimiento!=null&&x.fechaVencimiento<limite).sort((a,b)=>a.x.id-b.x.id).map(({x,n})=>({idProducto:x.idProducto,idExistencia:x.id,loteFabricante:x.loteFabricante,fechaVencimiento:x.fechaVencimiento,cantidad:-n}))}},
 pedidos:{
 async crear(x){const id=e.siguientePedido++;e.pedidos.push({...x,id,codigo:codigoPedido(id),estado:'PENDIENTE',total:0,fechaRegistro:ahora(),fechaConfirmacion:null});return id},
 async insertarLineas(id,lineas){for(const l of lineas)e.lineas.push({id:e.siguienteLinea++,idPedido:id,idProducto:l.idProducto,idLoteAnimal:l.idLoteAnimal??null,cantidad:l.cantidad,precioUnitario:l.precioUnitario,subtotal:centimos(l.precioUnitario)*l.cantidad/100})},
 async borrarLineas(id){e.lineas=e.lineas.filter(l=>l.idPedido!==id)},
 async recalcularTotal(id){e.pedidos.find(p=>p.id===id).total=e.lineas.filter(l=>l.idPedido===id).reduce((a,l)=>a+centimos(l.subtotal),0)/100},
 async bloquear(id){return copia(e.pedidos.find(p=>p.id===id))},
 async buscarPorId(id){const p=e.pedidos.find(p=>p.id===id);return p?vistaPedido(p):null},
 async listar({idCliente,estado,desde,hasta,limite=20,desplazamiento=0}){const ps=e.pedidos.filter(p=>(idCliente==null||p.idCliente===idCliente)&&(estado==null||p.estado===estado)&&(desde==null||fechaEnLima(p.fechaRegistro)>=desde)&&(hasta==null||fechaEnLima(p.fechaRegistro)<=hasta)).sort((a,b)=>b.fechaRegistro-a.fechaRegistro||b.id-a.id);return {pedidos:ps.slice(desplazamiento,desplazamiento+limite).map(vistaPedido),total:ps.length}},
 async cambiarLoteLinea(idDetalle,idPedido,idLote){const l=e.lineas.find(l=>l.id===idDetalle&&l.idPedido===idPedido);if(!l)return false;const destino=e.lotes.find(x=>x.id===idLote);if(!destino||destino.producto.id!==l.idProducto)throw errorMysql(1452,'fk_detalle_lote');if(e.lineas.some(x=>x!==l&&x.idPedido===idPedido&&x.idProducto===l.idProducto&&x.idLoteAnimal===idLote))throw duplicado('uq_detalle_linea');l.idLoteAnimal=idLote;return true},
 async listarLineas(id){return e.lineas.filter(l=>l.idPedido===id).map(l=>{const p=e.productos.find(p=>p.id===l.idProducto);return {...copia(l),nombreProducto:p.nombre,unidadMedida:p.unidadMedida,tipoControl:p.categoria.tipoControl,fechaEntrega:lote(l.idLoteAnimal)?.fechaEntrega??null}})},
 async listarHistorial(id){return copia(e.historial.filter(h=>h.idPedido===id).map(h=>({...h,usuario:e.usuarios.find(u=>u.id===h.idUsuario)?.nombre})))},
 async cambiarEstado(id,de,a){const p=e.pedidos.find(p=>p.id===id);if(!p||p.estado!==de)return false;p.estado=a;if(a==='CONFIRMADO')p.fechaConfirmacion=ahora();return true},
 async registrarHistorial(h){e.historial.push({estadoAnterior:null,idLoteOrigen:null,idLoteDestino:null,observacion:null,...h,fechaHora:ahora()})}},
 metricas:{
 async periodo(desde,hasta){return {desde:desde??hoy().slice(0,8)+'01',hasta:hasta??hoy()}},
 async ventasPorDia(desde,hasta){const dias=new Map();for(const p of e.pedidos){if(p.estado==='CANCELADO'||!p.fechaConfirmacion)continue;const f=fechaEnLima(p.fechaConfirmacion);if(f<desde||f>hasta)continue;const d=dias.get(f)??{fecha:f,pedidos:0,centimos:0};d.pedidos++;d.centimos+=centimos(p.total);dias.set(f,d)}return [...dias.values()].sort((a,b)=>a.fecha.localeCompare(b.fecha)).map(({centimos:c,...d})=>({...d,importe:c/100}))},
 async lotesMasDemandados(desde,limite){return e.lotes.filter(l=>l.estado!=='CANCELADO'&&l.cupoDisponible<l.cupoTotal&&l.fechaEntrega>=desde).map(l=>({idLote:l.id,producto:{id:l.producto.id,nombre:l.producto.nombre},fechaEntrega:l.fechaEntrega,reservado:l.cupoTotal-l.cupoDisponible,cupoTotal:l.cupoTotal})).sort((a,b)=>b.reservado-a.reservado||a.fechaEntrega.localeCompare(b.fechaEntrega)||a.idLote-b.idLote).slice(0,limite)}}
 };
}
