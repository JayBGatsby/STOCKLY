const $ = (id) => document.getElementById(id);
const money = n => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(Number(n)||0);
const number = n => new Intl.NumberFormat('es-MX').format(Number(n)||0);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const nowISO = () => new Date().toISOString();
const dateLabel = d => new Intl.DateTimeFormat('es-MX',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(d));
const icons = ['◈','▣','⌁','✦','◇','▤','◉','⬡'];
const palette = ['#9b8cff','#58cbd8','#5bd6ad','#ffb66e','#ed8ba9','#79a7f7'];
const seed = {
  settings:{store:'Northstar Store',admin:'Brayan García',theme:'dark'},
  categories:[{id:'cat-tech',name:'Tecnología'},{id:'cat-audio',name:'Audio'},{id:'cat-office',name:'Oficina'},{id:'cat-access',name:'Accesorios'}],
  products:[
    {id:'p1',name:'Audífonos Studio Pro',sku:'AUD-001',barcode:'',categoryId:'cat-audio',price:890,stock:24,minStock:8,createdAt:nowISO()},
    {id:'p2',name:'Teclado mecánico RGB',sku:'TEC-014',barcode:'',categoryId:'cat-tech',price:1250,stock:4,minStock:6,createdAt:nowISO()},
    {id:'p3',name:'Mouse inalámbrico',sku:'MOU-008',barcode:'',categoryId:'cat-tech',price:430,stock:32,minStock:10,createdAt:nowISO()},
    {id:'p4',name:'Soporte ergonómico',sku:'SOP-021',barcode:'',categoryId:'cat-office',price:680,stock:0,minStock:5,createdAt:nowISO()},
    {id:'p5',name:'Hub USB-C 7 en 1',sku:'HUB-007',barcode:'',categoryId:'cat-access',price:540,stock:12,minStock:5,createdAt:nowISO()},
    {id:'p6',name:'Bocina portátil',sku:'BOC-003',barcode:'',categoryId:'cat-audio',price:720,stock:3,minStock:6,createdAt:nowISO()},
    {id:'p7',name:'Webcam Full HD',sku:'WEB-002',barcode:'',categoryId:'cat-tech',price:990,stock:17,minStock:5,createdAt:nowISO()},
    {id:'p8',name:'Organizador de cables',sku:'ORG-010',barcode:'',categoryId:'cat-access',price:95,stock:48,minStock:12,createdAt:nowISO()}
  ],
  movements:[
    {id:'m1',productId:'p1',type:'in',qty:12,note:'Reposición de proveedor',createdAt:new Date(Date.now()-1000*60*28).toISOString()},
    {id:'m2',productId:'p2',type:'out',qty:2,note:'Venta en mostrador',createdAt:new Date(Date.now()-1000*60*95).toISOString()},
    {id:'m3',productId:'p5',type:'in',qty:8,note:'Compra de mercancía',createdAt:new Date(Date.now()-1000*60*60*4).toISOString()},
    {id:'m4',productId:'p6',type:'out',qty:3,note:'Pedido #1042',createdAt:new Date(Date.now()-1000*60*60*22).toISOString()},
    {id:'m5',productId:'p3',type:'in',qty:15,note:'Inventario inicial',createdAt:new Date(Date.now()-1000*60*60*30).toISOString()}
  ]
};
let state = loadState();
let dataMode = 'demo';
let currentView = 'dashboard';
let barcodeScanner = null;
let barcodeScannerRunning = false;
let barcodeScanLocked = false;
let scannedProductId = null;
let pendingBarcodeCode = null;
function loadState(){try{const raw=localStorage.getItem('stockly-v1');if(raw)return {...seed,...JSON.parse(raw)}}catch(e){}return structuredClone(seed)}
function saveState(){localStorage.setItem('stockly-v1',JSON.stringify(state))}
async function syncApi(){
  try{
    const res=await fetch('/api/data',{headers:{'Accept':'application/json'}});
    if(!res.ok){const info=await res.json().catch(()=>({}));throw new Error(info.error||'API no disponible')}
    const remote=await res.json();
    if(remote&&Array.isArray(remote.products)&&Array.isArray(remote.categories)&&Array.isArray(remote.movements)){
      state={...state,...remote};dataMode='cloud';saveState();$('connectionText').textContent='Conectado a Cloudflare D1. Tus datos se almacenan en la nube.';$('connectionLabel').textContent='Cloudflare D1';$('connectionDot').style.background='var(--green)';$('demoNote').classList.add('hidden');renderAll();
    }
  }catch(e){
    dataMode='demo';$('connectionLabel').textContent='Demo local';$('connectionDot').style.background='var(--orange)';
    const message=String(e?.message||'');
    $('connectionText').textContent=message.includes('migración')?'No se conectó D1: falta aplicar la migración de códigos de barras.':'Modo demostración: almacenamiento local de este navegador.';
    if(message.includes('migración'))toast(message,'error');
  }
}
async function persistRemote(method,body){if(dataMode!=='cloud')return true;try{const r=await fetch('/api/data',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok){const x=await r.json().catch(()=>({}));throw new Error(x.error||'No se pudo guardar en la nube')}const data=await r.json();if(data.state){state={...state,...data.state};saveState();renderAll()}return true}catch(e){toast(e.message,'error');return false}}
async function commitMovement(movement){
  const p=product(movement.productId);
  if(!p)throw new Error('Producto no encontrado.');
  if(!Number.isInteger(Number(movement.qty))||Number(movement.qty)<1)throw new Error('La cantidad debe ser un número entero mayor que cero.');
  const qty=Number(movement.qty);
  if(movement.type==='out'&&qty>p.stock)throw new Error(`Stock insuficiente. Solo hay ${p.stock} unidades disponibles.`);
  if(dataMode==='cloud'){
    const response=await fetch('/api/data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'addMovement',movement:{...movement,qty}})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'No se pudo guardar el movimiento en la nube.');
    if(result.state)state={...state,...result.state};
  }else{
    p.stock+=movement.type==='in'?qty:-qty;
    state.movements.unshift({...movement,qty});
    saveState();
  }
  renderAll();
  return product(movement.productId);
}
function normalizeBarcode(value){return String(value??'').trim().replace(/\s+/g,'').toUpperCase()}
function findByBarcode(code){const value=normalizeBarcode(code);return state.products.find(p=>normalizeBarcode(p.barcode)===value)||state.products.find(p=>normalizeBarcode(p.sku)===value)||null}
function catName(id){return state.categories.find(c=>c.id===id)?.name||'Sin categoría'}
function product(id){return state.products.find(p=>p.id===id)}
function stockStatus(p){if(p.stock<=0)return 'out';if(p.stock<=p.minStock)return 'low';return 'ok'}
function statusHTML(p){const s=stockStatus(p);return `<span class="status ${s}">${s==='ok'?'Disponible':s==='low'?'Stock bajo':'Agotado'}</span>`}
function productIcon(p){const c=state.categories.findIndex(x=>x.id===p.categoryId);return icons[(c<0?0:c)%icons.length]}
function renderAll(){renderDashboard();renderProducts();renderMovements();renderCategories();renderReports();$('storeName').textContent=state.settings.store;$('settingStore').value=state.settings.store;$('settingAdmin').value=state.settings.admin;$('navProductCount').textContent=state.products.length;$('connectionLabel').textContent=dataMode==='cloud'?'Cloudflare D1':'Demo local';$('connectionText').textContent=dataMode==='cloud'?'Conectado a Cloudflare D1. Tus datos se almacenan en la nube.':'Modo demostración: almacenamiento local de este navegador.';$('connectionDot').style.background=dataMode==='cloud'?'var(--green)':'var(--orange)';document.body.classList.toggle('light',state.settings.theme==='light');document.querySelectorAll('[data-theme]').forEach(b=>b.classList.toggle('selected',b.dataset.theme===state.settings.theme))}
function renderDashboard(){const units=state.products.reduce((a,p)=>a+p.stock,0),value=state.products.reduce((a,p)=>a+p.stock*p.price,0),low=state.products.filter(p=>stockStatus(p)!=='ok').length;$('statProducts').textContent=number(state.products.length);$('statUnits').textContent=number(units);$('statValue').textContent=money(value);$('statLow').textContent=number(low);$('categoryTotal').textContent=number(state.products.length);
 const lowProducts=state.products.filter(p=>stockStatus(p)!=='ok').sort((a,b)=>a.stock-b.stock).slice(0,5);$('lowStockRows').innerHTML=lowProducts.length?lowProducts.map(p=>`<tr><td><div class="product-cell"><span class="product-thumb">${productIcon(p)}</span>${esc(p.name)}</div></td><td class="sku">${esc(p.sku||'—')}</td><td><div class="stock-meter"><b>${p.stock}</b><i style="--fill:${Math.min(100,p.stock/Math.max(1,p.minStock)*100)}%;--meter:${stockStatus(p)==='out'?'var(--red)':'var(--orange)'}"></i></div></td><td>${statusHTML(p)}</td></tr>`).join(''):'<tr><td colspan="4" class="empty-state">No hay productos con stock bajo. ¡Todo en orden!</td></tr>';
 const recent=[...state.movements].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,5);$('recentActivity').innerHTML=recent.length?recent.map(m=>{const p=product(m.productId);return `<div class="activity-item"><span class="activity-icon ${m.type}">${m.type==='in'?'↙':'↗'}</span><div class="activity-copy"><strong>${esc(p?.name||'Producto eliminado')}</strong><small>${m.type==='in'?'Entrada':'Salida'} · ${dateLabel(m.createdAt)}</small></div><span class="activity-qty ${m.type}">${m.type==='in'?'+':'−'}${m.qty}</span></div>`}).join(''):'<div class="empty-state">Todavía no hay movimientos registrados.</div>';
 renderChart();renderDonut();}
function renderChart(){const period=Number($('chartPeriod')?.value||7),labels=period===7?['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']:['1–5','6–10','11–15','16–20','21–25','26–30'];const buckets=labels.map(()=>({in:0,out:0}));const today=new Date();state.movements.forEach(m=>{const d=new Date(m.createdAt);let idx;if(period===7){const diff=(today.getDay()+6)%7;const daysAgo=Math.floor((new Date(today.getFullYear(),today.getMonth(),today.getDate())-new Date(d.getFullYear(),d.getMonth(),d.getDate()))/86400000);idx=(diff-daysAgo+7)%7;if(daysAgo<0||daysAgo>6)return}else{idx=Math.min(5,Math.floor((d.getDate()-1)/5));if(d.getMonth()!==today.getMonth()||d.getFullYear()!==today.getFullYear())return}buckets[idx][m.type]+=m.qty});const max=Math.max(10,...buckets.flatMap(x=>[x.in,x.out]));$('activityChart').innerHTML=buckets.map(x=>`<div class="bar-group"><div class="bar in" title="Entradas: ${x.in}" style="height:${Math.max(2,x.in/max*100)}%"></div><div class="bar out" title="Salidas: ${x.out}" style="height:${Math.max(2,x.out/max*100)}%"></div></div>`).join('');$('chartLabels').innerHTML=labels.map(x=>`<span>${x}</span>`).join('')}
function renderDonut(){const counts=state.categories.map(c=>({name:c.name,count:state.products.filter(p=>p.categoryId===c.id).length})).filter(x=>x.count);const total=state.products.length;let cursor=0;const colors=counts.map((c,i)=>{const start=cursor;cursor+=total?c.count/total*100:0;return `${palette[i%palette.length]} ${start}% ${cursor}%`});$('categoryDonut').style.background=counts.length?`conic-gradient(${colors.join(',')})`:'conic-gradient(var(--surface-3) 0 100%)';$('categoryLegend').innerHTML=counts.length?counts.slice(0,4).map((c,i)=>`<div class="legend-row"><i class="legend-dot" style="background:${palette[i%palette.length]}"></i><span>${esc(c.name)}</span><b>${c.count}</b></div>`).join(''):'<span class="muted">Sin categorías con productos</span>'}
function renderProducts(){const q=($('productSearch')?.value||'').toLowerCase(),cat=$('categoryFilter')?.value||'all',filter=$('stockFilter')?.value||'all';const list=state.products.filter(p=>(p.name.toLowerCase().includes(q)||(p.sku||'').toLowerCase().includes(q)||(p.barcode||'').toLowerCase().includes(q))&&(cat==='all'||p.categoryId===cat)&&(filter==='all'||(filter==='low'&&stockStatus(p)==='low')||(filter==='out'&&stockStatus(p)==='out')||(filter==='ok'&&stockStatus(p)==='ok')));$('categoryFilter').innerHTML='<option value="all">Todas las categorías</option>'+state.categories.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');$('categoryFilter').value=cat;$('productsRows').innerHTML=list.length?list.map(p=>`<tr><td><div class="product-cell"><span class="product-thumb">${productIcon(p)}</span>${esc(p.name)}</div></td><td class="sku">${esc(p.sku||'—')}</td><td class="sku barcode-cell">${esc(p.barcode||'—')}</td><td>${esc(catName(p.categoryId))}</td><td>${money(p.price)}</td><td><div class="stock-meter"><b>${p.stock}</b><i style="--fill:${Math.min(100,p.stock/Math.max(1,p.minStock)*100)}%;--meter:${stockStatus(p)==='ok'?'var(--green)':'var(--orange)'}"></i></div></td><td>${statusHTML(p)}</td><td><div class="row-actions"><button class="row-action" data-edit-product="${p.id}" title="Editar">✎</button><button class="row-action" data-delete-product="${p.id}" title="Eliminar">×</button></div></td></tr>`).join(''):'<tr><td colspan="8" class="empty-state">No encontramos productos. Prueba con otra búsqueda o registra uno nuevo.</td></tr>';$('productsCount').textContent=`${list.length} de ${state.products.length} productos`;fillSelects()}
function renderMovements(){const q=($('movementSearch')?.value||'').toLowerCase(),type=$('movementTypeFilter')?.value||'all';const list=[...state.movements].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).filter(m=>(type==='all'||m.type===type)&&(product(m.productId)?.name||'').toLowerCase().includes(q));$('movementsRows').innerHTML=list.length?list.map(m=>{const p=product(m.productId);return `<tr><td><span class="status ${m.type==='in'?'ok':'low'}">${m.type==='in'?'Entrada':'Salida'}</span></td><td><div class="product-cell">${esc(p?.name||'Producto eliminado')}</div></td><td>${dateLabel(m.createdAt)}</td><td><b style="color:${m.type==='in'?'var(--green)':'var(--orange)'}">${m.type==='in'?'+':'−'}${m.qty}</b></td><td>${esc(m.note||'—')}</td></tr>`}).join(''):'<tr><td colspan="5" class="empty-state">No hay movimientos que coincidan con tu búsqueda.</td></tr>';$('movementCount').textContent=`${list.length} movimientos`}
function renderCategories(){const el=$('categoryCards');el.innerHTML=state.categories.length?state.categories.map((c,i)=>{const items=state.products.filter(p=>p.categoryId===c.id),units=items.reduce((a,p)=>a+p.stock,0);return `<article class="category-card"><div class="category-card-top"><span class="category-symbol" style="color:${palette[i%palette.length]};background:${palette[i%palette.length]}18">${icons[i%icons.length]}</span><button class="dots-btn" data-delete-category="${c.id}" title="Eliminar categoría">···</button></div><h3>${esc(c.name)}</h3><p>${items.length} productos registrados</p><div class="category-card-bottom"><span>${number(units)} unidades</span><span>${money(items.reduce((a,p)=>a+p.stock*p.price,0))}</span></div></article>`}).join(''):'<div class="panel empty-state">Todavía no hay categorías. Crea una para organizar tus productos.</div>';fillSelects()}
function renderReports(){const units=state.products.reduce((a,p)=>a+p.stock,0),value=state.products.reduce((a,p)=>a+p.stock*p.price,0);$('reportCost').textContent=money(value);$('reportUnits').textContent=number(units);$('reportOut').textContent=state.products.filter(p=>p.stock===0).length;$('reportMoves').textContent=state.movements.length;const max=Math.max(1,...state.categories.map(c=>state.products.filter(p=>p.categoryId===c.id).reduce((a,p)=>a+p.stock*p.price,0)));$('reportCategoryRows').innerHTML=state.categories.map(c=>{const items=state.products.filter(p=>p.categoryId===c.id),val=items.reduce((a,p)=>a+p.stock*p.price,0);return `<div class="report-row"><span>${esc(c.name)}</span><span>${items.length} productos</span><div class="report-bar"><i style="width:${val/max*100}%"></i></div><strong>${money(val)}</strong></div>`}).join('')||'<div class="empty-state">Sin categorías para mostrar.</div>'}
function fillSelects(){if($('productCategory'))$('productCategory').innerHTML=state.categories.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');if($('movementProduct'))$('movementProduct').innerHTML=state.products.map(p=>`<option value="${p.id}">${esc(p.name)} · ${p.stock} disponibles</option>`).join('')}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function toast(message,type='success'){const el=document.createElement('div');el.className='toast';el.innerHTML=`<span>${type==='error'?'!':'✓'}</span>${esc(message)}`;$('toastRegion').append(el);setTimeout(()=>el.remove(),3500)}
function go(view){currentView=view;document.querySelectorAll('.page-view').forEach(x=>x.classList.toggle('active',x.id===`view-${view}`));document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.view===view));$('crumb').textContent=({dashboard:'Resumen',products:'Productos',movements:'Movimientos',categories:'Categorías',reports:'Reportes',settings:'Configuración'})[view];history.replaceState(null,'',`#${view}`);$('sidebar').classList.remove('open');renderAll()}
function openModal(type,edit=null,options={}){$('modalBackdrop').classList.add('open');$('productForm').classList.toggle('hidden',type!=='product');$('categoryForm').classList.toggle('hidden',type!=='category');$('movementForm').classList.toggle('hidden',type!=='movement');$('modalTitle').textContent=type==='product'?(edit?'Editar producto':'Nuevo producto'):type==='category'?'Nueva categoría':'Registrar movimiento';if(type==='product'){fillSelects();$('productForm').reset();$('productId').value=edit?.id||'';$('productName').value=edit?.name||'';$('productSku').value=edit?.sku||'';$('productBarcode').value=edit?.barcode||options.barcode||'';$('productCategory').value=edit?.categoryId||state.categories[0]?.id||'';$('productPrice').value=edit?.price??'';$('productStock').value=edit?.stock??'';$('productStock').disabled=!!edit;$('productMin').value=edit?.minStock??5}if(type==='category')$('categoryForm').reset();if(type==='movement'){fillSelects();$('movementForm').reset();$('movementQty').value=1}}
function closeModal(){$('modalBackdrop').classList.remove('open')}
function exportCSV(){const rows=[['Producto','SKU','Código de barras','Categoría','Precio de costo','Existencias','Stock mínimo','Estado'],...state.products.map(p=>[p.name,p.sku,p.barcode||'',catName(p.categoryId),p.price,p.stock,p.minStock,stockStatus(p)])];download('stockly-productos.csv',rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n'),'text/csv;charset=utf-8;')}
function download(name,content,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
function backup(){download('stockly-respaldo.json',JSON.stringify(state,null,2),'application/json')}
function exportReport(){const lines=['REPORTE STOCKLY',`Fecha: ${new Date().toLocaleString('es-MX')}`,`Negocio: ${state.settings.store}`,`Productos: ${state.products.length}`,`Unidades: ${state.products.reduce((a,p)=>a+p.stock,0)}`,`Valor estimado: ${money(state.products.reduce((a,p)=>a+p.stock*p.price,0))}`,'','PRODUCTOS','Nombre | SKU | Categoría | Precio | Stock | Mínimo',...state.products.map(p=>`${p.name} | ${p.sku} | ${catName(p.categoryId)} | ${p.price} | ${p.stock} | ${p.minStock}`)];download('stockly-reporte.txt',lines.join('\n'),'text/plain;charset=utf-8')}
function setScanStatus(message,type='info'){$('scanStatus').textContent=message;$('scanStatus').classList.toggle('error',type==='error');$('scanStatus').classList.toggle('success',type==='success')}
async function stopBarcodeCamera(){if(barcodeScanner&&barcodeScannerRunning){try{await barcodeScanner.stop()}catch(e){console.warn('No se pudo detener la cámara:',e)}barcodeScannerRunning=false}$('startScanBtn').disabled=false;$('stopScanBtn').disabled=true}
async function startBarcodeCamera(){
  if(!window.Html5Qrcode){setScanStatus('No se pudo cargar el lector de códigos. Comprueba tu conexión e inténtalo de nuevo.','error');return}
  if(barcodeScannerRunning)return;
  try{
    setScanStatus('Solicitando acceso a la cámara…');
    $('startScanBtn').disabled=true;
    const F=window.Html5QrcodeSupportedFormats||{};
    const formats=['EAN_13','EAN_8','UPC_A','UPC_E','CODE_128','CODE_39','ITF','QR_CODE'].map(k=>F[k]).filter(v=>v!==undefined);
    if(!barcodeScanner)barcodeScanner=new Html5Qrcode('barcodeReader',formats.length?{formatsToSupport:formats,verbose:false}:{verbose:false});
    await barcodeScanner.start({facingMode:'environment'},{fps:10,aspectRatio:1.333},decoded=>handleScannedBarcode(decoded),()=>{});
    barcodeScannerRunning=true;
    $('startScanBtn').disabled=true;$('stopScanBtn').disabled=false;
    setScanStatus('Cámara activa. Centra el código de barras dentro de la imagen.','success');
  }catch(error){
    barcodeScannerRunning=false;$('startScanBtn').disabled=false;$('stopScanBtn').disabled=true;
    const detail=String(error?.message||error);
    setScanStatus(detail.toLowerCase().includes('permission')||detail.toLowerCase().includes('notallowed')?'No hay permiso para usar la cámara. Autorízalo desde el navegador.':`No se pudo iniciar la cámara: ${detail}`,'error');
  }
}
async function openBarcodeScanner(){
  $('scanBackdrop').classList.add('open');$('scanBackdrop').setAttribute('aria-hidden','false');
  $('scanCameraPanel').classList.remove('hidden');$('scanFoundPanel').classList.add('hidden');$('scanUnknownPanel').classList.add('hidden');$('manualBarcode').value='';
  setScanStatus('Pulsa “Activar cámara” y permite el acceso a la cámara.');
  $('scanModeLabel').textContent=dataMode==='cloud'?'Datos sincronizados con D1':'Modo demostración local';
  await startBarcodeCamera();
}
async function closeBarcodeScanner(){await stopBarcodeCamera();$('scanBackdrop').classList.remove('open');$('scanBackdrop').setAttribute('aria-hidden','true');barcodeScanLocked=false;}
async function handleScannedBarcode(rawCode){
  if(barcodeScanLocked)return;
  const code=normalizeBarcode(rawCode);if(!code)return;
  barcodeScanLocked=true;await stopBarcodeCamera();
  const p=findByBarcode(code);
  if(!p){
    pendingBarcodeCode=code;$('scanCameraPanel').classList.add('hidden');$('scanFoundPanel').classList.add('hidden');$('scanUnknownPanel').classList.remove('hidden');
    $('unknownBarcodeValue').textContent=code;
    $('scanExistingProduct').innerHTML=state.products.map(item=>`<option value="${esc(item.id)}">${esc(item.name)} · stock ${item.stock}</option>`).join('');
    $('linkBarcodeBtn').disabled=!state.products.length;
    return;
  }
  scannedProductId=p.id;
  // If the code matched the SKU, associate it as the product barcode for future scans.
  if(!p.barcode&&normalizeBarcode(p.sku)===code){p.barcode=code;saveState();persistRemote('POST',{action:'upsertProduct',product:p});}
  $('scanCameraPanel').classList.add('hidden');$('scanFoundPanel').classList.remove('hidden');
  $('scanProductName').textContent=p.name;$('scanProductMeta').textContent=`Código ${code} · ${catName(p.categoryId)}`;$('scanProductStock').textContent=`Stock actual: ${number(p.stock)}`;
  $('scanMovementType').value='in';$('scanMovementQty').value=1;$('scanMovementNote').value='Movimiento por escáner';
}
async function linkScannedBarcodeToProduct(){
  const p=product($('scanExistingProduct').value),code=pendingBarcodeCode;
  if(!p||!code){toast('Selecciona un producto válido.','error');return}
  const duplicate=state.products.find(item=>item.id!==p.id&&normalizeBarcode(item.barcode)===code);
  if(duplicate){toast(`Ese código ya está vinculado a ${duplicate.name}.`,'error');return}
  const previous=p.barcode;p.barcode=code;saveState();
  const saved=await persistRemote('POST',{action:'upsertProduct',product:p});
  if(!saved){p.barcode=previous;saveState();return}
  scannedProductId=p.id;$('scanUnknownPanel').classList.add('hidden');$('scanFoundPanel').classList.remove('hidden');
  $('scanProductName').textContent=p.name;$('scanProductMeta').textContent=`Código ${code} · ${catName(p.categoryId)}`;$('scanProductStock').textContent=`Stock actual: ${number(p.stock)}`;
  $('scanMovementType').value='in';$('scanMovementQty').value=1;$('scanMovementNote').value='Movimiento por escáner';barcodeScanLocked=false;
  toast(`Código vinculado a ${p.name}.`);
}
function createProductFromScannedCode(){const code=pendingBarcodeCode;closeBarcodeScanner().then(()=>{openModal('product',null,{barcode:code});$('productStock').value=0;$('productName').focus();toast(`Completa los datos del producto y sus existencias iniciales.`)})}
async function registerScanMovement(e){
  e.preventDefault();const p=product(scannedProductId),type=$('scanMovementType').value,qty=Number($('scanMovementQty').value);
  if(!p){toast('El producto ya no está disponible.','error');return}
  if(!Number.isInteger(qty)||qty<1){toast('Ingresa una cantidad entera mayor que cero.','error');return}
  const btn=$('confirmScanMovement');btn.disabled=true;
  const movement={id:uid(),productId:p.id,type,qty,note:$('scanMovementNote').value.trim()||'Movimiento por escáner',createdAt:nowISO()};
  try{
    const updated=await commitMovement(movement);
    $('scanProductStock').textContent=`Stock actual: ${number(updated.stock)}`;
    $('scanMovementQty').value=1;$('scanMovementNote').value='Movimiento por escáner';
    toast(type==='in'?`${qty} unidad(es) agregada(s) a ${updated.name}.`:`${qty} unidad(es) descontada(s) de ${updated.name}.`);
    barcodeScanLocked=false;
  }catch(error){toast(error.message,'error')}
  finally{btn.disabled=false}
}
function bindScannerEvents(){
  $('topScanBtn').addEventListener('click',openBarcodeScanner);$('productsScanBtn').addEventListener('click',openBarcodeScanner);
  $('closeScan').addEventListener('click',closeBarcodeScanner);$('startScanBtn').addEventListener('click',startBarcodeCamera);$('stopScanBtn').addEventListener('click',stopBarcodeCamera);
  $('scanAgainBtn').addEventListener('click',async()=>{barcodeScanLocked=false;$('scanFoundPanel').classList.add('hidden');$('scanCameraPanel').classList.remove('hidden');$('manualBarcode').value='';await startBarcodeCamera()});
  $('manualBarcodeBtn').addEventListener('click',()=>handleScannedBarcode($('manualBarcode').value));
  $('linkBarcodeBtn').addEventListener('click',linkScannedBarcodeToProduct);$('createBarcodeProductBtn').addEventListener('click',createProductFromScannedCode);
  $('unknownScanAgainBtn').addEventListener('click',async()=>{pendingBarcodeCode=null;barcodeScanLocked=false;$('scanUnknownPanel').classList.add('hidden');$('scanCameraPanel').classList.remove('hidden');$('manualBarcode').value='';await startBarcodeCamera()});
  $('manualBarcode').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();handleScannedBarcode($('manualBarcode').value)}});
  $('scanMovementForm').addEventListener('submit',registerScanMovement);
  $('scanBackdrop').addEventListener('click',e=>{if(e.target===$('scanBackdrop'))closeBarcodeScanner()});
}
function bindEvents(){bindScannerEvents();document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.view)));document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.go)));document.querySelectorAll('[data-open-modal]').forEach(b=>b.addEventListener('click',()=>openModal(b.dataset.openModal)));$('mobileMenu').addEventListener('click',()=>$('sidebar').classList.toggle('open'));$('closeModal').addEventListener('click',closeModal);$('cancelModal').addEventListener('click',closeModal);document.querySelectorAll('.modal-cancel').forEach(b=>b.addEventListener('click',closeModal));$('modalBackdrop').addEventListener('click',e=>{if(e.target===$('modalBackdrop'))closeModal()});document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();if($('scanBackdrop').classList.contains('open'))closeBarcodeScanner()}});
 $('productForm').addEventListener('submit',e=>{e.preventDefault();const id=$('productId').value,old=product(id),p={id:id||uid(),name:$('productName').value.trim(),sku:$('productSku').value.trim(),barcode:normalizeBarcode($('productBarcode').value),categoryId:$('productCategory').value,price:Number($('productPrice').value),stock:old?old.stock:Number($('productStock').value),minStock:Number($('productMin').value),createdAt:old?.createdAt||nowISO()};if(!p.name||!p.categoryId)return;const duplicate=p.barcode&&state.products.find(x=>x.id!==p.id&&normalizeBarcode(x.barcode)===p.barcode);if(duplicate){toast(`Ese código ya pertenece a “${duplicate.name}”.`,'error');return}if(old){state.products=state.products.map(x=>x.id===id?p:x);toast('Producto actualizado correctamente')}else{state.products.unshift(p);toast('Producto agregado al inventario')}saveState();persistRemote('POST',{action:'upsertProduct',product:p});closeModal();renderAll()});
 $('categoryForm').addEventListener('submit',e=>{e.preventDefault();const name=$('categoryName').value.trim();if(!name)return;if(state.categories.some(c=>c.name.toLowerCase()===name.toLowerCase())){toast('Esa categoría ya existe','error');return}const c={id:uid(),name};state.categories.push(c);saveState();persistRemote('POST',{action:'addCategory',category:c});closeModal();renderAll();toast('Categoría creada')});
 $('movementForm').addEventListener('submit',async e=>{e.preventDefault();const p=product($('movementProduct').value),type=$('movementType').value,qty=Number($('movementQty').value);if(!p||qty<1)return;const m={id:uid(),productId:p.id,type,qty,note:$('movementNote').value.trim(),createdAt:nowISO()};try{await commitMovement(m);closeModal();toast(type==='in'?'Entrada registrada':'Salida registrada')}catch(err){toast(err.message,'error')}});
 $('productsRows').addEventListener('click',e=>{const edit=e.target.closest('[data-edit-product]'),del=e.target.closest('[data-delete-product]');if(edit)openModal('product',product(edit.dataset.editProduct));if(del){const p=product(del.dataset.deleteProduct);if(confirm(`¿Eliminar “${p.name}”? Los movimientos históricos se conservarán.`)){state.products=state.products.filter(x=>x.id!==p.id);saveState();persistRemote('POST',{action:'deleteProduct',id:p.id});renderAll();toast('Producto eliminado')}}});
 $('categoryCards').addEventListener('click',e=>{const b=e.target.closest('[data-delete-category]');if(!b)return;const id=b.dataset.deleteCategory;if(state.products.some(p=>p.categoryId===id)){toast('Mueve los productos a otra categoría antes de eliminarla','error');return}const c=state.categories.find(x=>x.id===id);if(confirm(`¿Eliminar la categoría “${c.name}”?`)){state.categories=state.categories.filter(x=>x.id!==id);saveState();persistRemote('POST',{action:'deleteCategory',id});renderAll();toast('Categoría eliminada')}});
 ['productSearch','categoryFilter','stockFilter'].forEach(id=>$(id).addEventListener(id==='productSearch'?'input':'change',renderProducts));['movementSearch','movementTypeFilter'].forEach(id=>$(id).addEventListener(id==='movementSearch'?'input':'change',renderMovements));$('chartPeriod').addEventListener('change',renderChart);$('exportBtn').addEventListener('click',exportReport);$('productsExport').addEventListener('click',exportCSV);$('reportExport').addEventListener('click',exportReport);$('backupBtn').addEventListener('click',backup);$('restoreBtn').addEventListener('click',()=>$('restoreFile').click());$('restoreFile').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(!Array.isArray(data.products)||!Array.isArray(data.categories)||!Array.isArray(data.movements))throw new Error();state={...state,...data};saveState();renderAll();toast('Respaldo restaurado')}catch(err){toast('El archivo no es un respaldo STOCKLY válido','error')}e.target.value=''});
 $('saveSettings').addEventListener('click',()=>{state.settings.store=$('settingStore').value.trim()||'Mi negocio';state.settings.admin=$('settingAdmin').value.trim()||'Administrador';saveState();persistRemote('POST',{action:'saveSettings',settings:state.settings});renderAll();toast('Configuración guardada')});document.querySelectorAll('[data-theme]').forEach(b=>b.addEventListener('click',()=>{state.settings.theme=b.dataset.theme;saveState();renderAll()}));$('themeBtn').addEventListener('click',()=>{state.settings.theme=state.settings.theme==='dark'?'light':'dark';saveState();renderAll()});$('dismissDemo').addEventListener('click',()=>$('demoNote').classList.add('hidden'));$('helpBtn').addEventListener('click',()=>toast('Centro de ayuda: próximamente'));$('notificationsBtn').addEventListener('click',()=>toast(`${state.products.filter(p=>stockStatus(p)!=='ok').length} productos requieren atención`));}
function init(){bindEvents();renderAll();const initial=location.hash.replace('#','');if(['dashboard','products','movements','categories','reports','settings'].includes(initial))go(initial);syncApi()}
init();
