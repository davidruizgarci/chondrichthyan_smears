// 1. Fetch only local aggregate status; no data is posted to GitHub or another service.
const $=id=>document.getElementById(id),endpoint='http://127.0.0.1:8770/api/status';
let jobs=[],selected=null,busy=false,active=['127.0.0.1','localhost'].includes(location.hostname);
try{active ||= localStorage.getItem('smear-progress-connected')==='yes';}catch{}
function render(){
 const d=jobs.find(j=>j.id===selected);if(!d)return;
 const names={inference_running:'Detectando células',associating_manual_labels:'Asociando categorías manuales',verifying_and_publishing:'Verificando y preparando archivos',completed:'Procesamiento terminado',failed:'Procesamiento detenido',preparing:'Preparando el lote',unavailable:'Estado no disponible'};
 $('stage').textContent=names[d.stage]||'Procesamiento en curso';const pct=d.tilesTotal?Math.min(100,100*d.tilesComplete/d.tilesTotal):null;$('percent').textContent=pct===null?'—':pct.toFixed(1)+' %';$('bar').value=pct||0;
 $('images').textContent=(d.imagesComplete??0)+' / '+(d.imagesTotal??'—');$('tiles').textContent=(d.tilesComplete??0)+' / '+(d.tilesTotal??'—');$('current').textContent=d.currentImage||'—';$('last').textContent=d.lastProgressAt?new Date(d.lastProgressAt).toLocaleString('es-ES'):'—';
 $('availability').className=d.ready?'ready':d.error?'error':'notice';$('readyTitle').textContent=d.ready?(d.kind==='comparison'?'Comparación experimental terminada':'Listo para revisar en la web'):d.error?'Requiere comprobación':'Archivos todavía no listos';$('readyText').textContent=d.ready?(d.kind==='comparison'?'El informe y los paneles de comparación están preparados en la carpeta de resultados compartida. No se han cambiado las anotaciones.':'Todos los campos tienen sus exportaciones verificadas. Las categorías siguen siendo provisionales.'):d.error||'La preparación continuará automáticamente al terminar la detección.';$('instructions').hidden=!d.ready||d.kind==='comparison';$('imagePath').textContent=d.specimen+'/RevisionWeb/Imagenes';$('warning').hidden=!d.stale;
}
async function update(){
 if(busy||!active)return;busy=true;
 try{
  const response=await fetch(endpoint,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000),targetAddressSpace:'loopback'}),data=await response.json();
  if(!response.ok||data.schema!=='smear-progress/v1'||!Array.isArray(data.jobs))throw Error('Servicio no compatible');
  jobs=data.jobs;selected=jobs.some(j=>j.id===selected)?selected:data.activeId||jobs[0]?.id;
  $('job').replaceChildren();for(const j of jobs){const option=document.createElement('option');option.value=j.id;option.textContent=j.specimen+' · '+j.id;$('job').append(option);}if(selected)$('job').value=selected;$('job').disabled=!jobs.length;
  $('connection').textContent=jobs.length?'Conectado al proceso local. Actualización cada 10 segundos.':'Servicio conectado; todavía no hay lotes registrados.';$('connect').textContent='Actualizar ahora';$('stamp').textContent='Consultado: '+new Date(data.checkedAt).toLocaleString('es-ES');
  if(jobs.length)render();else{$('stage').textContent='Sin lotes registrados';$('readyTitle').textContent='Ningún lote disponible';$('instructions').hidden=true;}
  try{localStorage.setItem('smear-progress-connected','yes');}catch{}
 }catch{
  active=false;$('connection').textContent='No hay conexión con el servicio local. Debe estar abierto en este ordenador. Si el navegador pide permiso de acceso al dispositivo, concédelo y vuelve a conectar.';$('connect').textContent='Conectar con el proceso local';$('stage').textContent='Sin conexión';$('availability').className='notice';$('readyTitle').textContent='Disponibilidad sin verificar';$('readyText').textContent='No se ha podido comprobar el estado actual. No significa que el procesamiento se haya detenido.';$('instructions').hidden=true;$('warning').hidden=true;
 }finally{busy=false;}
}
$('connect').onclick=()=>{active=true;update();};$('job').onchange=()=>{selected=$('job').value;render();};if(active)update();setInterval(()=>update(),10000);
