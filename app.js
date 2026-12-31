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
// connecting: comprobando la API; cloud: D1 es la fuente de verdad;
// offline: modo local de demostración; unauthorized/error: bloquear escrituras ambiguas.
let dataMode = 'connecting';
let syncPromise = null;
let connectionMessage = 'Comprobando la conexión con Cloudflare D1…';
let currentView = 'dashboard';
let barcodeScanner = null;
let barcodeScannerRunning = false;
let barcodeScanLocked = false;
let scannedProductId = null;
let pendingBarcodeCode = null;

function loadState(){
  try{
    const raw=localStorage.getItem('stockly-v1');
    if(raw){
      const cached=JSON.parse(raw);
      return {...structuredClone(seed),...cached,settings:{...seed.settings,...(cached.settings||{})}};
    }
  }catch(e){console.warn('No se pudo leer el respaldo local de STOCKLY:',e)}
  return structuredClone(seed);
}
function saveState(){
  try{localStorage.setItem('stockly-v1',JSON.stringify(state));}
  catch(e){console.warn('No se pudo guardar la copia local de STOCKLY:',e);}
}
function setConnectionStatus(mode,message){
  dataMode=mode;
  connectionMessage=message;
  updateConnectionUI();
}
function updateConnectionUI(){
  const labels={connecting:'Conectando…',cloud:'Cloudflare D1',offline:'Demo local',unauthorized:'Access requerido',error:'Error de conexión'};
  const colors={connecting:'var(--orange)',cloud:'var(--green)',offline:'var(--orange)',unauthorized:'var(--red)',error:'var(--red)'};
  if($('connectionLabel'))$('connectionLabel').textContent=labels[dataMode]||'Estado desconocido';
  if($('connectionText'))$('connectionText').textContent=connectionMessage;
  if($('connectionDot'))$('connectionDot').style.background=colors[dataMode]||'var(--orange)';
  if($('demoNote'))$('demoNote').classList.toggle('hidden',dataMode!=='offline');
}
function validRemoteState(value){
  return !!value&&Array.isArray(value.categories)&&Array.isArray(value.products)&&Array.isArray(value.movements);
}
function apiErrorMessage(status,info={}){
  if(status===401||status===403)return 'Tu sesión de Cloudflare Access no está autorizada. Inicia sesión en Cloudflare Access y vuelve a cargar STOCKLY.';
  if(status===503&&String(info.error||'').includes('binding'))return 'Cloudflare no tiene disponible el binding D1 llamado DB en este deployment. Revisa la configuración del entorno Production.';
  return info.error||`La API respondió con el código ${status}. No se confirmó el guardado.`;
}
async function syncApi(){
  try{
    const res=await fetch('/api/data',{headers:{'Accept':'application/json'},cache:'no-store',credentials:'same-origin'});
    const remote=await res.json().catch(()=>({}));
    if(!res.ok){
      const message=apiErrorMessage(res.status,remote);
      if(res.status===401||res.status===403)setConnectionStatus('unauthorized',message);
      else setConnectionStatus('offline',`${message} Se conserva el respaldo local; los cambios realizados ahora serán únicamente locales y no llegarán a D1.`);
      return;
    }
    if(!validRemoteState(remote))throw new Error('La API respondió, pero los datos recibidos no tienen el formato esperado.');
    // D1 reemplaza los datos locales en las colecciones sincronizadas.
    // settings se mantiene local porque el endpoint actual devuelve valores fijos y no los persiste.
    state={...state,categories:remote.categories,products:remote.products,movements:remote.movements,settings:state.settings};
    setConnectionStatus('cloud','Conectado a Cloudflare D1. Los productos, categorías y movimientos se leen y guardan en la nube.');
    saveState();
    renderAll();
  }catch(e){
    console.warn('No fue posible sincronizar con Cloudflare D1:',e);
    setConnectionStatus('offline','No hay conexión con la base de datos. STOCKLY está en modo demostración: los cambios se guardarán solo en este navegador y no se enviarán a D1.');
    renderAll();
  }
}

async function waitForSync(){
  if(syncPromise)await syncPromise;
  if(dataMode==='connecting')throw new Error('STOCKLY todavía está comprobando la conexión. Inténtalo de nuevo en unos segundos.');
}
// Envía primero al servidor. Solo reemplaza el estado de la interfaz cuando D1 confirma
// la operación y devuelve el estado actualizado. En modo offline se usa almacenamiento
// local explícitamente identificado como demostración, nunca como guardado en la nube.
async function saveMutation(body,applyLocal){
  await waitForSync();
  if(dataMode==='unauthorized')throw new Error('No se guardó ningún cambio. Inicia sesión mediante Cloudflare Access y vuelve a cargar STOCKLY.');
  if(dataMode==='error')throw new Error(connectionMessage||'La conexión con D1 presentó un error. Recarga STOCKLY antes de volver a intentarlo.');
  if(dataMode==='cloud'){
    let response;
    try{
      response=await fetch('/api/data',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'same-origin'});
    }catch(e){
      setConnectionStatus('error','Se perdió la conexión al enviar el cambio. No se actualizó la interfaz; recarga STOCKLY para comprobar si el servidor alcanzó a guardar la operación.');
      throw new Error('No se pudo confirmar la operación con Cloudflare D1. No se aplicó el cambio en pantalla. Recarga STOCKLY antes de volver a intentarlo.');
    }
    const result=await response.json().catch(()=>({}));
    if(!response.ok){
      const message=apiErrorMessage(response.status,result);
      if(response.status===401||response.status===403)setConnectionStatus('unauthorized',message);
      else if(response.status>=500)setConnectionStatus('error',message+' Recarga STOCKLY antes de volver a intentarlo.');
      throw new Error(message);
    }
    if(!validRemoteState(result.state)){
      setConnectionStatus('error','La API aceptó la solicitud, pero no devolvió el estado actualizado de D1. Recarga STOCKLY para verificar los datos antes de continuar.');
      throw new Error('El servidor no devolvió una confirmación de estado válida. Recarga STOCKLY antes de continuar.');
    }
    state={...state,categories:result.state.categories,products:result.state.products,movements:result.state.movements,settings:state.settings};
    saveState();
    renderAll();
    return 'cloud';
  }
  if(dataMode==='offline'){
    if(typeof applyLocal!=='function')throw new Error('Esta operación no está disponible en modo demostración.');
    applyLocal();
    saveState();
    renderAll();
    return 'local';
  }
  throw new Error('No se puede guardar porque la conexión con Cloudflare D1 no está confirmada. Recarga STOCKLY.');
}
function showMutationSuccess(message,mode){
  if(mode==='cloud')toast(message);
  else toast(`${message} Guardado solo en este navegador; no se envió a Cloudflare D1.`,'local');
}
async function commitMovement(movement){
  await waitForSync();
  const p=product(movement.productId);
  if(!p)throw new Error('Producto no encontrado.');
  if(!Number.isInteger(Number(movement.qty))||Number(movement.qty)<1)throw new Error('La cantidad debe ser un número entero mayor que cero.');
  const qty=Number(movement.qty);
  if(movement.type==='out'&&qty>p.stock)throw new Error(`Stock insuficiente. Solo hay ${p.stock} unidades disponibles.`);
  const normalized={...movement,qty};
  const mode=await saveMutation({action:'addMovement',movement:normalized},()=>{
    const localProduct=product(normalized.productId);
    if(!localProduct)throw new Error('Producto no encontrado.');
    if(normalized.type==='out'&&qty>localProduct.stock)throw new Error(`Stock insuficiente. Solo hay ${localProduct.stock} unidades disponibles.`);
    localProduct.stock+=normalized.type==='in'?qty:-qty;
    state.movements.unshift(normalized);
  });
  return {product:product(movement.productId),mode};
}
function normalizeBarcode(value){return String(value??'').trim().replace(/\s+/g,'').toUpperCase()}
function findByBarcode(code){const value=normalizeBarcode(code);return state.products.find(p=>normalizeBarcode(p.barcode)===value)||state.products.find(p=>normalizeBarcode(p.sku)===value)||null}
function catName(id){return state.categories.find(c=>c.id===id)?.name||'Sin categoría'}
function product(id){return state.products.find(p=>p.id===id)}
function stockStatus(p){if(p.stock<=0)return 'out';if(p.stock<=p.minStock)return 'low';return 'ok'}
function statusHTML(p){const s=stockStatus(p);return `<span class="status ${s}">${s==='ok'?'Disponible':s==='low'?'Stock bajo':'Agotado'}</span>`}
function productIcon(p){const c=state.categories.findIndex(x=>x.id===p.categoryId);return icons[(c<0?0:c)%icons.length]}
function renderAll(){renderDashboard();renderProducts();renderMovements();renderCategories();renderReports();$('storeName').textContent=state.settings.store;$('settingStore').value=state.settings.store;$('settingAdmin').value=state.settings.admin;$('navProductCount').textContent=state.products.length;updateConnectionUI();document.body.classList.toggle('light',state.settings.theme==='light');document.querySelectorAll('[data-theme]').forEach(b=>b.classList.toggle('selected',b.dataset.theme===state.settings.theme))}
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
function toast(message,type='success'){const el=document.createElement('div');el.className='toast';el.innerHTML=`<span>${type==='error'?'!':type==='local'?'i':'✓'}</span>${esc(message)}`;$('toastRegion').append(el);setTimeout(()=>el.remove(),4500)}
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
  $('scanModeLabel').textContent=dataMode==='cloud'?'Datos sincronizados con D1':dataMode==='connecting'?'Comprobando conexión…':'Modo demostración local';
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
  // Si el código coincide con el SKU, intenta asociarlo como código de barras.
  if(!p.barcode&&normalizeBarcode(p.sku)===code){
    try{
      const mode=await saveMutation({action:'upsertProduct',product:{...p,barcode:code}},()=>{const localProduct=product(p.id);if(localProduct)localProduct.barcode=code;});
      showMutationSuccess('Código asociado al producto.',mode);
    }catch(error){toast(error.message,'error');}
  }
  const current=product(scannedProductId)||p;
  $('scanCameraPanel').classList.add('hidden');$('scanFoundPanel').classList.remove('hidden');
  $('scanProductName').textContent=current.name;$('scanProductMeta').textContent=`Código ${code} · ${catName(current.categoryId)}`;$('scanProductStock').textContent=`Stock actual: ${number(current.stock)}`;
  $('scanMovementType').value='in';$('scanMovementQty').value=1;$('scanMovementNote').value='Movimiento por escáner';
}
async function linkScannedBarcodeToProduct(){
  try{
    await waitForSync();
    const p=product($('scanExistingProduct').value),code=pendingBarcodeCode;
    if(!p||!code){toast('Selecciona un producto válido.','error');return}
    const duplicate=state.products.find(item=>item.id!==p.id&&normalizeBarcode(item.barcode)===code);
    if(duplicate){toast(`Ese código ya está vinculado a ${duplicate.name}.`,'error');return}
    const mode=await saveMutation({action:'upsertProduct',product:{...p,barcode:code}},()=>{const localProduct=product(p.id);if(localProduct)localProduct.barcode=code;});
    scannedProductId=p.id;$('scanUnknownPanel').classList.add('hidden');$('scanFoundPanel').classList.remove('hidden');
    $('scanProductName').textContent=p.name;$('scanProductMeta').textContent=`Código ${code} · ${catName(p.categoryId)}`;$('scanProductStock').textContent=`Stock actual: ${number(p.stock)}`;
    $('scanMovementType').value='in';$('scanMovementQty').value=1;$('scanMovementNote').value='Movimiento por escáner';barcodeScanLocked=false;
    showMutationSuccess(`Código vinculado a ${p.name}.`,mode);
  }catch(error){toast(error.message,'error');}
}
function createProductFromScannedCode(){const code=pendingBarcodeCode;closeBarcodeScanner().then(()=>{openModal('product',null,{barcode:code});$('productStock').value=0;$('productName').focus();toast('Completa los datos del producto y sus existencias iniciales.')})}
async function registerScanMovement(e){
  e.preventDefault();
  const p=product(scannedProductId),type=$('scanMovementType').value,qty=Number($('scanMovementQty').value);
  if(!p){toast('El producto ya no está disponible.','error');return}
  if(!Number.isInteger(qty)||qty<1){toast('Ingresa una cantidad entera mayor que cero.','error');return}
  const btn=$('confirmScanMovement');btn.disabled=true;
  const movement={id:uid(),productId:p.id,type,qty,note:$('scanMovementNote').value.trim()||'Movimiento por escáner',createdAt:nowISO()};
  try{
    const result=await commitMovement(movement),updated=result.product;
    $('scanProductStock').textContent=`Stock actual: ${number(updated.stock)}`;
    $('scanMovementQty').value=1;$('scanMovementNote').value='Movimiento por escáner';
    showMutationSuccess(type==='in'?`${qty} unidad(es) agregada(s) a ${updated.name}.`:`${qty} unidad(es) descontada(s) de ${updated.name}.`,result.mode);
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
function bindEvents(){
  bindScannerEvents();
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.view)));
  document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.go)));
  document.querySelectorAll('[data-open-modal]').forEach(b=>b.addEventListener('click',()=>openModal(b.dataset.openModal)));
  $('mobileMenu').addEventListener('click',()=>$('sidebar').classList.toggle('open'));
  $('closeModal').addEventListener('click',closeModal);$('cancelModal').addEventListener('click',closeModal);document.querySelectorAll('.modal-cancel').forEach(b=>b.addEventListener('click',closeModal));
  $('modalBackdrop').addEventListener('click',e=>{if(e.target===$('modalBackdrop'))closeModal()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();if($('scanBackdrop').classList.contains('open'))closeBarcodeScanner()}});
  $('productForm').addEventListener('submit',async e=>{
    e.preventDefault();
    try{
      await waitForSync();
      const id=$('productId').value,old=product(id);
      const p={id:id||uid(),name:$('productName').value.trim(),sku:$('productSku').value.trim(),barcode:normalizeBarcode($('productBarcode').value),categoryId:$('productCategory').value,price:Number($('productPrice').value),stock:old?old.stock:Number($('productStock').value),minStock:Number($('productMin').value),createdAt:old?.createdAt||nowISO()};
      if(!p.name||!p.categoryId){toast('Completa el nombre y la categoría del producto.','error');return}
      if(!Number.isFinite(p.price)||p.price<0||!Number.isInteger(p.stock)||p.stock<0||!Number.isInteger(p.minStock)||p.minStock<0){toast('Revisa el precio, las existencias y el stock mínimo.','error');return}
      const duplicate=p.barcode&&state.products.find(x=>x.id!==p.id&&normalizeBarcode(x.barcode)===p.barcode);
      if(duplicate){toast(`Ese código ya pertenece a “${duplicate.name}”.`,'error');return}
      const mode=await saveMutation({action:'upsertProduct',product:p},()=>{
        if(old)state.products=state.products.map(x=>x.id===id?p:x);
        else state.products.unshift(p);
      });
      closeModal();
      showMutationSuccess(old?'Producto actualizado correctamente':'Producto agregado al inventario',mode);
    }catch(error){toast(error.message,'error')}
  });
  $('categoryForm').addEventListener('submit',async e=>{
    e.preventDefault();
    try{
      await waitForSync();
      const name=$('categoryName').value.trim();if(!name)return;
      if(state.categories.some(c=>c.name.toLowerCase()===name.toLowerCase())){toast('Esa categoría ya existe','error');return}
      const category={id:uid(),name};
      const mode=await saveMutation({action:'addCategory',category},()=>state.categories.push(category));
      closeModal();showMutationSuccess('Categoría creada',mode);
    }catch(error){toast(error.message,'error')}
  });
  $('movementForm').addEventListener('submit',async e=>{
    e.preventDefault();
    try{
      await waitForSync();
      const p=product($('movementProduct').value),type=$('movementType').value,qty=Number($('movementQty').value);
      if(!p||qty<1)return;
      const movement={id:uid(),productId:p.id,type,qty,note:$('movementNote').value.trim(),createdAt:nowISO()};
      const result=await commitMovement(movement);
      closeModal();showMutationSuccess(type==='in'?'Entrada registrada':'Salida registrada',result.mode);
    }catch(error){toast(error.message,'error')}
  });
  $('productsRows').addEventListener('click',async e=>{
    const edit=e.target.closest('[data-edit-product]'),del=e.target.closest('[data-delete-product]');
    if(edit){
      try{
        await waitForSync();
        if(dataMode==='cloud'||dataMode==='offline')openModal('product',product(edit.dataset.editProduct));
        else toast(connectionMessage||'No se puede editar mientras se comprueba la conexión.','error');
      }catch(error){toast(error.message,'error')}
    }
    if(del){
      try{
        await waitForSync();
        const p=product(del.dataset.deleteProduct);if(!p)return;
        if(confirm(`¿Eliminar “${p.name}”? Los movimientos históricos se conservarán.`)){
          const mode=await saveMutation({action:'deleteProduct',id:p.id},()=>{state.products=state.products.filter(x=>x.id!==p.id)});
          showMutationSuccess('Producto eliminado',mode);
        }
      }catch(error){toast(error.message,'error')}
    }
  });
  $('categoryCards').addEventListener('click',async e=>{
    const b=e.target.closest('[data-delete-category]');if(!b)return;
    try{
      await waitForSync();
      const id=b.dataset.deleteCategory;
      if(state.products.some(p=>p.categoryId===id)){toast('Mueve los productos a otra categoría antes de eliminarla','error');return}
      const c=state.categories.find(x=>x.id===id);if(!c)return;
      if(confirm(`¿Eliminar la categoría “${c.name}”?`)){
        const mode=await saveMutation({action:'deleteCategory',id},()=>{state.categories=state.categories.filter(x=>x.id!==id)});
        showMutationSuccess('Categoría eliminada',mode);
      }
    }catch(error){toast(error.message,'error')}
  });
  ['productSearch','categoryFilter','stockFilter'].forEach(id=>$(id).addEventListener(id==='productSearch'?'input':'change',renderProducts));
  ['movementSearch','movementTypeFilter'].forEach(id=>$(id).addEventListener(id==='movementSearch'?'input':'change',renderMovements));
  $('chartPeriod').addEventListener('change',renderChart);$('exportBtn').addEventListener('click',exportReport);$('productsExport').addEventListener('click',exportCSV);$('reportExport').addEventListener('click',exportReport);$('backupBtn').addEventListener('click',backup);$('restoreBtn').addEventListener('click',()=>$('restoreFile').click());
  $('restoreFile').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      await waitForSync();
      if(dataMode!=='offline')throw new Error('La restauración completa de respaldos solo está disponible en modo demostración. El endpoint actual no cuenta con una operación para reemplazar de forma segura todos los datos de D1.');
      const data=JSON.parse(await file.text());
      if(!Array.isArray(data.products)||!Array.isArray(data.categories)||!Array.isArray(data.movements))throw new Error('El archivo no es un respaldo STOCKLY válido.');
      state={...state,...data,settings:{...state.settings,...(data.settings||{})}};saveState();renderAll();toast('Respaldo restaurado solo en este navegador. No se envió a D1.','local');
    }catch(err){toast(err.message||'El archivo no es un respaldo STOCKLY válido','error')}
    e.target.value='';
  });
  $('saveSettings').addEventListener('click',()=>{
    state.settings.store=$('settingStore').value.trim()||'Mi negocio';state.settings.admin=$('settingAdmin').value.trim()||'Administrador';saveState();renderAll();
    toast('Configuración guardada en este navegador. El endpoint actual todavía no persiste los ajustes en D1.','local');
  });
  document.querySelectorAll('[data-theme]').forEach(b=>b.addEventListener('click',()=>{state.settings.theme=b.dataset.theme;saveState();renderAll()}));
  $('themeBtn').addEventListener('click',()=>{state.settings.theme=state.settings.theme==='dark'?'light':'dark';saveState();renderAll()});
  $('dismissDemo').addEventListener('click',()=>$('demoNote').classList.add('hidden'));
  $('helpBtn').addEventListener('click',()=>toast('Centro de ayuda: próximamente'));
  $('notificationsBtn').addEventListener('click',()=>toast(`${state.products.filter(p=>stockStatus(p)!=='ok').length} productos requieren atención`));
}
function init(){
  bindEvents();
  renderAll();
  const initial=location.hash.replace('#','');
  if(['dashboard','products','movements','categories','reports','settings'].includes(initial))go(initial);
  syncPromise=syncApi();
}
init();
