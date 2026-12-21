import {validate,assignClass,changeBox,eligible,counts,exportsFor,upgrade,CLASSES,LABELS,label,removeDetection,restoreNucleus,matchesFilters} from './model.mjs?v=shortcuts-pan-v8';
import {digest} from './storage.mjs';
import {tiles,intersects,rect,invalidateTiles} from './review-grid.mjs?v=shortcuts-pan-v8';
import {importAnnotations,makeRevision,exportNewFolder,saveOrganized,preferredRevision,reviewBundle} from './single-image.mjs?v=shortcuts-pan-v8';
// 1. Keep browser edits separate from immutable photographs and proposals.
const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
let project,folder,baseHash,index=0,selected=null,image=null,dirty=false,mode='select',gesture=null,history=[],busy=false,loadToken=0,files=null,readOnly=false,versions=[],activeSnapshot=null;
const view={scale:1,x:0,y:0};
let handPan=false;
function setHandPan(on){handPan=on;$('handPan').classList.toggle('active',on);$('handPan').setAttribute('aria-pressed',String(on));canvas.classList.toggle('hand-pan-active',on);canvas.classList.remove('hand-panning');}
$('handPan').onclick=()=>setHandPan(!handPan);
// Fn is exposed only on some keyboards. Space provides a portable temporary pan.
let spacePan=false,fnPan=false;
function clearTemporaryPan(){spacePan=false;fnPan=false;canvas.classList.remove('temporary-pan-ready');}
function editingText(){const el=document.activeElement;return !!el&&(/INPUT|TEXTAREA|SELECT/.test(el.tagName)||el.isContentEditable);}
document.addEventListener('keydown',e=>{
  if(!image||busy||editingText())return;
  if(e.key==='Fn'){fnPan=true;canvas.classList.add('temporary-pan-ready');return;}
  if(e.code==='Space'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&(canvas.matches(':hover')||document.activeElement===canvas||document.activeElement===document.body)){
    e.preventDefault();spacePan=true;canvas.classList.add('temporary-pan-ready');
  }
},true);
document.addEventListener('keyup',e=>{
  if(e.code==='Space')spacePan=false;
  if(e.key==='Fn')fnPan=false;
  if(!spacePan&&!fnPan)canvas.classList.remove('temporary-pan-ready');
},true);
window.addEventListener('blur',clearTemporaryPan);
let selectedIds=new Set(),doubtReviewTarget=null;
let classFilter='all',activeClass=null,gridVisible=localStorage.getItem('smear-review-grid')==='true',activeInspector='cell';
const classFilters=[['classAll','all'],['classRBC',0],['classGranulocyte',1],['classLymphocyte',2],['classThrombocyte',3],['classOther',4],['classUnknown','unknown']];
const visible=c=>matchesFilters(c,{category:classFilter,onlyUnknown:$('onlyUnknown').checked,onlyDoubtful:$('onlyDoubtful').checked,onlyNuclearCut:$('onlyNuclearCut').checked,onlyPeripheral:$('onlyPeripheral').checked,showSuppressed:$('showSuppressed').checked,showCutExcluded:$('showCutExcluded').checked});

const field=()=>project?.images[index],cell=()=>field()?.cells.find(c=>c.id===selected&&(!c.deleted||c.deletionReason==='cut_nucleus'));
const clone=v=>structuredClone(v),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
const formatState=new Set();
const exportButtons=['save','saveJSON','export','exportYOLO','bundle'];
function setBusy(value){busy=value;$('handPan').disabled=value||!image;document.querySelector('main').inert=value;$('open').disabled=value;$('connect').disabled=value;for(const id of exportButtons)$(id).disabled=value||!project||readOnly;}
function changed(annotationEdited=true){if(annotationEdited&&field()?.reviewStatus==='final'){const f=field(),at=new Date().toISOString();f.reviewStatus='pending';f.reviewStatusBy=project.reviewer||'';f.reviewStatusAt=at;f.reviewStatusHistory??=[];f.reviewStatusHistory.push({status:'pending',reviewer:f.reviewStatusBy,at,reason:'annotation_changed'});status('La imagen volvió a Pendiente porque cambió su revisión.');}formatState.clear();showSaveState();dirty=true;$('dirty').textContent='Cambios sin guardar';}
function change(fn,annotationEdited=true){if(!project||busy||readOnly)return;const before=clone(project);history.push(before);if(history.length>30)history.shift();fn();if(annotationEdited){const old=new Map(before.images[index].cells.map(c=>[c.id,JSON.stringify(c)])),boxes=[];for(const c of field().cells)if(old.get(c.id)!==JSON.stringify(c)){const prior=before.images[index].cells.find(x=>x.id===c.id);if(prior)boxes.push(prior.box);boxes.push(c.box);}invalidateTiles(field(),boxes);}changed(annotationEdited);refresh();}
function requireReviewer(){if(!$('reviewer').value.trim())throw Error('Escribe tu nombre de revisor');project.reviewer=$('reviewer').value.trim();}
function showInspectorTab(name){activeInspector=name;for(const [button,panel,tab] of [['cellTab','cellPanel','cell'],['imageTab','imagePanel','image']]){$(button).classList.toggle('active',name===tab);$(button).setAttribute('aria-selected',String(name===tab));$(panel).hidden=name!==tab;}}
function select(id,centre=false){selectedIds.clear();selected=id;doubtReviewTarget=cell()?.doubtful?id:null;if(centre&&cell()){const b=cell().box;view.scale=Math.min(5,Math.max(1.5,Math.min(canvas.clientWidth/(b[2]-b[0]+80),canvas.clientHeight/(b[3]-b[1]+80))));view.x=canvas.clientWidth/2-(b[0]+b[2])/2*view.scale;view.y=canvas.clientHeight/2-(b[1]+b[3])/2*view.scale;}refresh();}

// 1.1. Display actual assigned counts and keep unprocessed fields explicit.
function refresh(){
  for(const id of exportButtons)$(id).disabled=busy||!project||readOnly;
  for(const id of ['reviewer','coverage','add','undo'])$(id).disabled=readOnly;
  if(!field())return;
  if(cell()&&!visible(cell())&&selected!==doubtReviewTarget)selected=null;
  selectedIds=new Set([...selectedIds].filter(id=>field().cells.some(c=>c.id===id&&visible(c))));
  const f=field(),s=counts(f),c=cell();
  for(const [id,value] of classFilters){$(id).classList.toggle('active',classFilter===value);$(id).setAttribute('aria-pressed',String(classFilter===value));}
  $('visibleCount').textContent=f.cells.filter(visible).length+' cajas visibles';
  $('specimen').textContent=project.specimen;
  $('fieldName').textContent=f.id+' · '+f.width+' × '+f.height+' px · '+(f.reviewStatus==='final'?'Definitiva':'Pendiente de revisión');
  $('imageReviewStatus').value=f.reviewStatus||'pending';$('imageReviewStatus').disabled=readOnly;
  const reviewStamp=f.reviewStatusAt?new Date(f.reviewStatusAt).toLocaleString('es-ES'):'';$('imageReviewInfo').textContent=f.reviewStatus==='final'?'Marcada definitiva por '+(f.reviewStatusBy||'revisor sin nombre')+(reviewStamp?' · '+reviewStamp:'')+'. Los cambios en la anotación la devuelven a pendiente. Esto es un estado de trabajo, no una aprobación científica.':'Pendiente de revisión'+(reviewStamp?' · última actualización '+reviewStamp:'')+'.';
  $('showGrid').checked=gridVisible;
  $('activeClass').textContent=activeClass===null?'Modo de clasificación desactivado. Elige un tipo y pulsa cajas para asignarlo.':`Modo activo: ${LABELS[activeClass]}. Pulsa cajas para clasificarlas; pulsa de nuevo el tipo o Escape para salir.`;
  $('fields').replaceChildren();
  project.images.forEach((f,i)=>{const b=document.createElement('button');b.textContent=f.id.split('_').at(-1)+' · '+f.cells.filter(c=>!c.deleted).length+' cajas · '+(f.reviewStatus==='final'?'definitiva':'pendiente');b.className=i===index?'current':'';b.onclick=()=>load(i);$('fields').append(b);});
  renderCounts(s,eligible(f));
  $('coverage').checked=f.coverageReviewed===true;
  $('eligibility').textContent=eligible(f)?'Campo listo para exportación YOLO revisada':'Etiquetas pendientes: revisar clases, cajas y cobertura';
  $('selection').textContent=selectedIds.size>1?selectedIds.size+' cajas seleccionadas':c?c.id+' · '+label(c):'Selecciona un rectángulo';
  for(const id of ['rbc','wbc','lymph','thrombo','other'])$(id).disabled=!project||readOnly;
  for(const id of ['clearClass','remove','deleteBox'])$(id).disabled=(!c&&selectedIds.size<2)||readOnly;
  for(const id of ['restoreNucleus','restoreSuppressed','boxReviewed','doubtful','doubtNote'])$(id).disabled=!c||readOnly;
  const nuclearText={suspected_cut:'Posible núcleo cortado: comprobar',likely_inside:'Núcleo posiblemente interior: comprobar',uncertain:'Resultado nuclear ambiguo: comprobar'};
  $('nucleusHint').textContent=c?.nucleusVisibility==='complete'?'Núcleo completo según revisión humana; incluido en el recuento si la caja está activa.':c?.deleted&&c.deletionReason==='cut_nucleus'?'Retirada por núcleo cortado. Puedes recuperarla con «Núcleo completo · volver a contar».':c?.nuclearSuggestion?'Sugerencia experimental: '+nuclearText[c.nuclearSuggestion.prediction]+'. No confirma ni excluye la célula.':'';
  $('restoreSuppressed').disabled=!c?.autoSuppressed||readOnly;
  $('restoreNucleus').disabled=!c||readOnly||(c.deleted&&c.deletionReason!=='cut_nucleus');
  $('doubtful').checked=c?.doubtful===true;
  $('doubtNote').value=c?.doubtNote||'';
  ['rbc','wbc','lymph','thrombo','other'].forEach((id,i)=>{const active=activeClass===i;$(id).classList.toggle('active',active);$(id).setAttribute('aria-pressed',String(active));});
  $('boxReviewed').checked=c?.boxReviewed===true;
  $('origin').textContent=c?(c.source?'Propuesta conservada: '+c.source.method:'Caja añadida manualmente'):'';
  $('cellList').replaceChildren();
  for(const c of f.cells.filter(visible)){const b=document.createElement('button');b.textContent=c.id+' · '+label(c)+(c.autoSuppressed?' · DUPLICADO APARTADO':'')+(c.deleted?' · RETIRADA: NÚCLEO CORTADO':c.nuclearSuggestion?.prediction==='suspected_cut'&&c.nucleusVisibility!=='complete'?' · POSIBLE NÚCLEO CORTADO':'')+(c.peripheralReview?' · BORDE: comprobar núcleo':'')+(c.doubtful?' · ⚠ DUDOSA':'')+(c.boxReviewed?' · caja revisada':'');b.className=c.id===selected?'active':'';b.onclick=()=>select(c.id,true);$('cellList').append(b);}
  draw();
}

// 2. Open independent local files; associate annotations by image hash, never folder names.
let photoFile=null,photoHandle=null;
$('open').onclick=async()=>{
  if(dirty&&!confirm('Hay cambios sin guardar. ¿Descartarlos y abrir otra foto?'))return;
  if(typeof showOpenFilePicker==='function'){
    try{const [handle]=await showOpenFilePicker({id:'smear-review-photo',multiple:false,types:[{description:'Fotografías',accept:{'image/*':['.jpg','.jpeg','.png','.tif','.tiff','.webp']}}]});
      const chosen=await handle.getFile();photoHandle=handle;await openPhoto(chosen);return;
    }catch(e){if(e.name==='AbortError')return;status('No se pudo abrir el selector de fotos: '+e.message,true);return;}
  }
  $('photoFile').value='';$('photoFile').click();
};
$('connect').onclick=()=>{
  if(!photoFile){status('Abre primero una fotografía.',true);return;}
  if(dirty&&!confirm('Hay cambios sin guardar. ¿Descartarlos y cargar anotaciones?'))return;
  $('annotationFiles').value='';
  $('annotationFiles').click();
};
$('photoFile').onchange=async e=>{const chosen=e.target.files[0];if(!chosen)return;photoHandle=null;await openPhoto(chosen);};
async function openPhoto(chosen){
  try{
    setBusy(true);
    const raw=new Uint8Array(await chosen.arrayBuffer()),sha=await digest(raw);
    const decoded=await createImageBitmap(chosen);
    const width=decoded.width,height=decoded.height;decoded.close();
    const id=chosen.name.replace(/\.[^.]+$/,'');
    photoFile=chosen;
    project={schema:'smear-box-review/v2',classes:[...CLASSES],specimen:id,reviewer:'',images:[{id,file:chosen.name,width,height,sourceSha256:sha,processingComplete:false,coverageReviewed:false,reviewStatus:'pending',reviewStatusBy:'',reviewStatusAt:null,reviewStatusHistory:[],cells:[]}]};
    await installSingle(project);
    await restoreDestination(id,chosen.name);
    if(destination&&(!destination.queryPermission||await destination.queryPermission({mode:'read'})==='granted')){
      try{const saved=await preferredRevision(destination,project,sha);await installSingle(saved.project);status('Abierta '+saved.branch+': '+saved.path);}catch(e){status('Foto abierta. '+e.message);}
    }
  }catch(e){status(e.message,true);}finally{setBusy(false);}
}
async function installSingle(data){
  formatState.clear();showSaveState();
  project=validate(data);index=0;selected=null;doubtReviewTarget=null;selectedIds.clear();history=[];dirty=false;readOnly=false;activeClass=null;activeInspector='cell';showInspectorTab(activeInspector);
  $('reviewer').value=project.reviewer||'';$('dirty').textContent='Sin cambios';
  await load(0);
}
$('annotationFiles').onchange=async e=>{
  const chosen=[...e.target.files];
  if(!chosen.length)return;
  try{
    setBusy(true);
    const raw=new Uint8Array(await photoFile.arrayBuffer());
    const data=await importAnnotations(chosen,project,await digest(raw));
    await installSingle(data);
    if(data.roiSetImport)status('Conjunto completo abierto: '+data.roiSetImport.roiCount+' rectángulos con sus categorías, dudas y procedencia.');
    else if(data.geometryOnlyImport)status('Conjunto ROI abierto: '+data.geometryOnlyImport.roiCount+' rectángulos editables. Importación de geometría; para recuperar clases y revisiones completas, abre el JSON.');
  }catch(e){status('No se cargaron las anotaciones: '+e.message,true);}finally{setBusy(false);}
};
async function load(i){
  image=null;refresh();
  try{
    const f=field(),raw=new Uint8Array(await photoFile.arrayBuffer());
    if(await digest(raw)!==f.sourceSha256)throw Error('La fotografía no coincide con sus anotaciones');
    const url=URL.createObjectURL(photoFile),next=new Image();
    try{next.src=url;await next.decode();}finally{URL.revokeObjectURL(url);}
    if(next.naturalWidth!==f.width||next.naturalHeight!==f.height)throw Error('Dimensiones incompatibles');
    image=next;$('empty').hidden=true;fit();refresh();
    status(f.cells.length?'Anotaciones cargadas. Guardar no valida clases, cajas ni cobertura.':'Foto abierta. Carga sus anotaciones o añade cajas manualmente.');
  }catch(e){$('empty').hidden=false;status(e.message,true);}
}

// 3. Draw axis-aligned boxes; assigned classes and selected geometry are distinct.
function resize(){const r=$('canvasWrap').getBoundingClientRect();canvas.width=Math.max(1,Math.round(r.width*devicePixelRatio));canvas.height=Math.max(1,Math.round(r.height*devicePixelRatio));draw();}
function fit(){if(!image)return;view.scale=Math.min(canvas.clientWidth/image.naturalWidth,canvas.clientHeight/image.naturalHeight)*.96;view.x=(canvas.clientWidth-image.naturalWidth*view.scale)/2;view.y=(canvas.clientHeight-image.naturalHeight*view.scale)/2;draw();}
function draw(){
  $('handPan').disabled=!image||busy;
  ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);ctx.clearRect(0,0,canvas.clientWidth,canvas.clientHeight);
  if(!image)return;
  ctx.translate(view.x,view.y);ctx.scale(view.scale,view.scale);ctx.drawImage(image,0,0);

  if($('showBoxes').checked)for(const c of field().cells){
    if(!visible(c))continue;
    const [x,y,xx,yy]=c.box;ctx.strokeStyle=c.autoSuppressed?'#777777':c.nucleusVisibility==='incomplete'?'#ff3030':c.doubtful?'#ff1493':c.nuclearSuggestion?.prediction==='suspected_cut'&&!['complete','incomplete'].includes(c.nucleusVisibility)?'#ffb000':['#16d891','#ff8b38','#000000','#facc15','#eeeeee'][c.cls]||'#00e4ff';ctx.setLineDash(c.doubtful?[6/view.scale,4/view.scale]:[]);ctx.lineWidth=(c.id===selected||selectedIds.has(c.id)?3:1.5)/view.scale;ctx.strokeRect(x,y,xx-x,yy-y);
    if(c.id===selected||selectedIds.has(c.id)){ctx.fillStyle='#fff';for(const [a,b] of [[x,y],[xx,y],[xx,yy],[x,yy]])ctx.fillRect(a-3/view.scale,b-3/view.scale,6/view.scale,6/view.scale);}
  }
  ctx.setLineDash([]);
  if(gridVisible)drawGrid();
  if(gesture?.kind==='marquee'){const b=rect(gesture.start,gesture.current);ctx.save();ctx.fillStyle='rgba(60,150,230,.16)';ctx.strokeStyle='#1685d1';ctx.lineWidth=1.5/view.scale;ctx.fillRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);ctx.strokeRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);ctx.restore();}
  if(gesture?.kind==='add'){ctx.strokeStyle='#fff';ctx.lineWidth=2/view.scale;ctx.strokeRect(gesture.start[0],gesture.start[1],gesture.current[0]-gesture.start[0],gesture.current[1]-gesture.start[1]);}
  $('zoom').textContent=Math.round(view.scale*100)+'%';
}
function gridButton(t){const [x,y,xx,yy]=t.box;const size=Math.min(22/view.scale,(xx-x)*.7,(yy-y)*.7);return [xx-size,y,xx,y+size];}
function drawGrid(){ctx.save();ctx.setLineDash([]);for(const t of tiles(field().width,field().height)){
  const [x,y,xx,yy]=t.box,done=!!field().reviewGrid?.reviewed?.[t.key],b=gridButton(t),inset=Math.min(1.3/view.scale,(xx-x)/8,(yy-y)/8);
  ctx.lineWidth=1.7/view.scale;ctx.strokeStyle=done?'#00a84f':'#e52626';ctx.strokeRect(x+inset,y+inset,xx-x-2*inset,yy-y-2*inset);
  ctx.fillStyle=done?'#087d3e':'#b51e24';ctx.fillRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);ctx.strokeStyle='#fff';ctx.lineWidth=1.4/view.scale;
  const p=(b[2]-b[0])*.23;ctx.strokeRect(b[0]+p,b[1]+p,b[2]-b[0]-2*p,b[3]-b[1]-2*p);
  if(done){ctx.beginPath();ctx.moveTo(b[0]+p,b[1]+2.5*p);ctx.lineTo(b[0]+2.2*p,b[3]-1.7*p);ctx.lineTo(b[2]-p,b[1]+1.5*p);ctx.stroke();}
}ctx.restore();}
const pointer=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left-view.x)/view.scale,(e.clientY-r.top-view.y)/view.scale];};
canvas.onpointerdown=e=>{
  if(!image||busy)return;const q=pointer(e);canvas.setPointerCapture(e.pointerId);
  // The hand temporarily overrides the tool and classification mode without changing either.
  const temporaryPan=spacePan||fnPan||e.getModifierState?.('Fn')===true;
  if((handPan||temporaryPan)&&(e.button===0||e.button===1)){e.preventDefault();gesture={kind:'pan',start:[e.clientX,e.clientY],initial:[view.x,view.y]};canvas.classList.add('hand-panning');return;}
  if(gridVisible&&!e.ctrlKey&&e.button===0&&!readOnly){for(const t of tiles(field().width,field().height)){const b=gridButton(t);if(q[0]>=b[0]&&q[0]<=b[2]&&q[1]>=b[1]&&q[1]<=b[3]){change(()=>{const f=field();f.reviewGrid??={size:500,reviewed:{}};if(f.reviewGrid.reviewed[t.key])delete f.reviewGrid.reviewed[t.key];else f.reviewGrid.reviewed[t.key]={reviewer:$('reviewer').value.trim(),at:new Date().toISOString()};},false);return;}}}
  // Ctrl + izquierda ajusta la selección. Ctrl + derecha elimina.
  if(e.ctrlKey&&(e.button===0||e.button===2)){
    e.preventDefault();
    const hits=field().cells.filter(c=>!c.deleted&&visible(c)&&q[0]>=c.box[0]&&q[0]<=c.box[2]&&q[1]>=c.box[1]&&q[1]<=c.box[3]).sort((a,b)=>(a.box[2]-a.box[0])*(a.box[3]-a.box[1])-(b.box[2]-b.box[0])*(b.box[3]-b.box[1]));
    if(!hits.length)return;
    const hit=hits[0];
    if(e.button===0){
      activeClass=null;const ids=new Set(selectedIds.size?selectedIds:selected?[selected]:[]);
      if(ids.has(hit.id))ids.delete(hit.id);else ids.add(hit.id);
      selectedIds=ids.size>1?ids:new Set();selected=ids.size===1?[...ids][0]:null;
      doubtReviewTarget=cell()?.doubtful?selected:null;refresh();return;
    }
    if(readOnly)return;
    const targets=selectedIds.has(hit.id)?field().cells.filter(c=>selectedIds.has(c.id)):[hit];
    change(()=>{for(const c of targets)removeDetection(c,field(),'false_detection',$('reviewer').value);selected=null;selectedIds.clear();doubtReviewTarget=null;});
    return;
  }
  if(mode==='pan'||e.button===1){gesture={kind:'pan',start:[e.clientX,e.clientY],initial:[view.x,view.y]};return;}
  if(e.button!==0)return;
  if(mode==='add'&&!readOnly){gesture={kind:'add',start:q,current:q};return;}
  if(mode==='multi'&&!readOnly){gesture={kind:'marquee',start:q,current:q};return;}
  const hits=field().cells.filter(c=>!c.deleted&&visible(c)&&q[0]>=c.box[0]&&q[0]<=c.box[2]&&q[1]>=c.box[1]&&q[1]<=c.box[3]).sort((a,b)=>(a.box[2]-a.box[0])*(a.box[3]-a.box[1])-(b.box[2]-b.box[0])*(b.box[3]-b.box[1]));
  if(e.altKey){const at=hits.findIndex(c=>c.id===selected);selectedIds.clear();selected=hits.length?hits[(at+1)%hits.length].id:null;doubtReviewTarget=cell()?.doubtful?selected:null;refresh();return;}
  if(activeClass!==null){if(!hits.length){selected=null;refresh();return;}selected=hits[0].id;paintCell(selected);return;}
  const current=cell();
  if(current&&!readOnly){const [x,y,xx,yy]=current.box,corners=[[x,y],[xx,y],[xx,yy],[x,yy]],at=corners.findIndex(p=>Math.hypot(p[0]-q[0],p[1]-q[1])<10/view.scale);if(at>=0){gesture={kind:'resize',corner:at,initial:[...current.box],start:q};return;}}
  if(hits[0]?.id===selected&&!selectedIds.size&&!readOnly){gesture={kind:'move',initial:[...cell().box],start:q};return;}
  gesture={kind:'pick',start:q,current:q,hit:hits[0]?.id||null};
};
canvas.onpointermove=e=>{
  if(!gesture)return;const g=gesture,q=pointer(e),f=field();
  if(g.kind==='pan'){view.x=g.initial[0]+e.clientX-g.start[0];view.y=g.initial[1]+e.clientY-g.start[1];draw();return;}
  if(g.kind==='pick'&&Math.hypot(q[0]-g.start[0],q[1]-g.start[1])*view.scale>4)g.kind='marquee';
  if(g.kind==='add'||g.kind==='marquee'||g.kind==='pick'){g.current=[clamp(q[0],0,f.width),clamp(q[1],0,f.height)];draw();return;}
  if(!cell()||Math.hypot(q[0]-g.start[0],q[1]-g.start[1])*view.scale<2)return;
  if(!g.changed){history.push(clone(project));g.changed=true;}
  const b=[...g.initial];
  if(g.kind==='move'){const dx=clamp(q[0]-g.start[0],-b[0],f.width-b[2]),dy=clamp(q[1]-g.start[1],-b[1],f.height-b[3]);changeBox(cell(),[b[0]+dx,b[1]+dy,b[2]+dx,b[3]+dy]);}
  else{const x=clamp(q[0],0,f.width),y=clamp(q[1],0,f.height);if([0,3].includes(g.corner))b[0]=Math.min(x,b[2]-1);else b[2]=Math.max(x,b[0]+1);if([0,1].includes(g.corner))b[1]=Math.min(y,b[3]-1);else b[3]=Math.max(y,b[1]+1);changeBox(cell(),b);}
  invalidateTiles(f,[g.initial,cell().box]);f.coverageReviewed=false;changed();draw();
};
function finish(){
  const g=gesture;gesture=null;canvas.classList.remove('hand-panning');if(!g)return;
  if(g.kind==='pick'){selectedIds.clear();selected=g.hit;doubtReviewTarget=cell()?.doubtful?selected:null;refresh();return;}
  if(g.kind==='marquee'){const b=rect(g.start,g.current);const hits=field().cells.filter(c=>visible(c)&&!c.deleted&&intersects(c.box,b));selectedIds=new Set(hits.map(c=>c.id));selected=hits.length===1?hits[0].id:null;doubtReviewTarget=cell()?.doubtful?selected:null;if(hits.length===1)selectedIds.clear();refresh();return;}
  if(g.kind==='add'){
    const a=g.start,b=g.current;
    if(Math.abs(a[0]-b[0])>=2&&Math.abs(a[1]-b[1])>=2){

      change(()=>{
        const id='CELL_'+crypto.randomUUID().slice(0,8);
        const added={id,box:[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])],cls:null,classConfirmed:false,boxReviewed:false,nucleusVisibility:'unassessed',autoSuppressed:false,doubtful:false,doubtNote:'',deleted:false,source:null};
        if(activeClass!==null)assignClass(added,activeClass,project.reviewer||'');
        field().cells.push(added);field().coverageReviewed=false;selected=id;
      });
    }
  }
  refresh();
}
canvas.onpointerup=finish;canvas.onpointercancel=finish;
canvas.onwheel=e=>{if(!image||!e.ctrlKey)return;e.preventDefault();const q=pointer(e),r=canvas.getBoundingClientRect(),s=clamp(view.scale*Math.exp(-e.deltaY*.0015),.03,10);view.x=e.clientX-r.left-q[0]*s;view.y=e.clientY-r.top-q[1]*s;view.scale=s;draw();};
canvas.oncontextmenu=e=>e.preventDefault();
const toolMenu=$('toolMenu'),toolTrigger=$('toolTrigger'),toolPanel=$('toolPanel');
let menuOpen=false,menuPointer='mouse';
function showTools(open){menuOpen=open;toolPanel.hidden=!open;toolTrigger.setAttribute('aria-expanded',String(open));}
toolMenu.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')showTools(true);});
toolMenu.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!toolMenu.querySelector(':focus-visible'))showTools(false);});
toolTrigger.addEventListener('pointerdown',e=>{menuPointer=e.pointerType;});
toolTrigger.addEventListener('focus',()=>{if(toolTrigger.matches(':focus-visible'))showTools(true);});
toolTrigger.addEventListener('click',e=>showTools(e.detail===0||menuPointer!=='mouse'?!menuOpen:true));
toolMenu.addEventListener('focusout',e=>{if(!toolMenu.contains(e.relatedTarget)&&!toolMenu.matches(':hover'))showTools(false);});
toolMenu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();toolTrigger.focus();showTools(false);}});
document.addEventListener('pointerdown',e=>{if(!toolMenu.contains(e.target))showTools(false);});

// 4. Explicit user actions assign classes, review geometry or retire detections.
function setActiveClass(cls){if(mode==='multi'||mode==='pan')$('select').click();if(selectedIds.size>1){classify(cls);activeClass=null;refresh();return;}if(cell()&&cls!==null&&($('onlyDoubtful').checked||selected===doubtReviewTarget)){change(()=>{assignClass(cell(),cls,project.reviewer||'');cell().doubtful=false;cell().doubtReviewer=project.reviewer||'';field().coverageReviewed=false;});activeClass=null;doubtReviewTarget=null;refresh();status('Clasificación final asignada y duda retirada. Guarda los cambios en sus carpetas.');return;}activeClass=activeClass===cls?null:cls;if(activeClass!==null){classFilter='all';$('onlyUnknown').checked=false;}refresh();status(activeClass===null?'Modo de clasificación desactivado.':'Modo de clasificación activo: '+LABELS[activeClass]+'. Pulsa cajas para asignarlas.');}
function paintCell(id){const target=field()?.cells.find(c=>c.id===id&&!c.deleted);if(!target||activeClass===null||readOnly)return;selected=id;const cls=activeClass;change(()=>{assignClass(target,cls,project.reviewer||'');field().coverageReviewed=false;});status('Tipo asignado: '+label(target)+'.');}
function classify(cls){if(readOnly)return;const targets=selectedIds.size>1?field().cells.filter(c=>selectedIds.has(c.id)):cell()?[cell()]:[];if(!targets.length)return;change(()=>{for(const c of targets)assignClass(c,cls,project.reviewer||'');field().coverageReviewed=false;});}
$('rbc').onclick=()=>setActiveClass(0);$('wbc').onclick=()=>setActiveClass(1);$('clearClass').onclick=()=>classify(null);
$('lymph').onclick=()=>setActiveClass(2);$('thrombo').onclick=()=>setActiveClass(3);$('other').onclick=()=>setActiveClass(4);
$('doubtful').onchange=()=>{const target=cell();if(!target){refresh();status('Selecciona una caja antes de marcarla como dudosa.',true);return;}const value=$('doubtful').checked;doubtReviewTarget=target.id;try{change(()=>{target.doubtful=value;target.doubtReviewer=$('reviewer').value.trim();});status(value?'Caja marcada como dudosa; su clase no ha cambiado.':'Duda retirada; la clase se conserva.');}catch(e){refresh();status(e.message,true);}};$('doubtNote').onchange=()=>{try{if(!cell())return;change(()=>{cell().doubtNote=$('doubtNote').value;cell().doubtReviewer=$('reviewer').value.trim();});}catch(e){refresh();status(e.message,true);}};
$('onlyDoubtful').onchange=()=>{if($('onlyDoubtful').checked){activeClass=null;classFilter='all';$('onlyUnknown').checked=false;$('onlyNuclearCut').checked=false;$('onlyPeripheral').checked=false;$('select').click();}selectedIds.clear();refresh();};
$('showSuppressed').onchange=refresh;
$('showCutExcluded').onchange=refresh;
$('restoreNucleus').onclick=()=>{if(cell())change(()=>restoreNucleus(cell(),field(),$('reviewer').value));};
$('onlyPeripheral').onchange=refresh;
$('onlyNuclearCut').onchange=refresh;
$('restoreSuppressed').onclick=()=>{if(cell()?.autoSuppressed)change(()=>{cell().autoSuppressed=false;cell().suppressionRestoredBy=$('reviewer').value.trim();field().coverageReviewed=false;});};
$('nextDoubtful').onclick=()=>{const cells=field()?.cells.filter(c=>visible(c)&&c.doubtful)||[];if(!cells.length){status('No hay cajas dudosas con estos filtros.');return;}const at=cells.findIndex(c=>c.id===selected);select(cells[(at+1)%cells.length].id,true);};
// Retire false detections immediately while keeping provenance in saved JSON.
$('remove').onclick=()=>{const targets=selectedIds.size>1?field().cells.filter(c=>selectedIds.has(c.id)):cell()?[cell()]:[];if(targets.length)change(()=>{for(const c of targets)removeDetection(c,field(),'false_detection',$('reviewer').value);selected=null;selectedIds.clear();});};
$('deleteBox').onclick=()=>$('remove').click();
$('overlap').onclick=()=>{
  if(!cell())return;
  const b=cell().box,q=[(b[0]+b[2])/2,(b[1]+b[3])/2];
  const hits=field().cells.filter(c=>visible(c)&&q[0]>=c.box[0]&&q[0]<=c.box[2]&&q[1]>=c.box[1]&&q[1]<=c.box[3]);
  const at=hits.findIndex(c=>c.id===selected);if(hits.length)select(hits[(at+1)%hits.length].id);
};
$('boxReviewed').onchange=()=>{try{requireReviewer();change(()=>{cell().boxReviewed=$('boxReviewed').checked;cell().boxReviewer=project.reviewer;});}catch(e){refresh();status(e.message,true);}};
$('coverage').onchange=()=>{try{requireReviewer();change(()=>{field().coverageReviewed=$('coverage').checked;field().coverageReviewer=project.reviewer;});}catch(e){refresh();status(e.message,true);}};
$('reviewer').onchange=()=>{if(project&&!readOnly){project.reviewer=$('reviewer').value;changed(false);}};
$('cellTab').onclick=()=>showInspectorTab('cell');$('imageTab').onclick=()=>showInspectorTab('image');
$('imageReviewStatus').onchange=()=>{const f=field(),next=$('imageReviewStatus').value;if(!f||!['pending','final'].includes(next)){refresh();return;}if(next===f.reviewStatus){refresh();return;}try{requireReviewer();const at=new Date().toISOString();change(()=>{const current=field();current.reviewStatus=next;current.reviewStatusBy=project.reviewer;current.reviewStatusAt=at;current.reviewStatusHistory??=[];current.reviewStatusHistory.push({status:next,reviewer:project.reviewer,at,reason:'reviewer_marked'});},false);status(next==='final'?'Imagen marcada como Definitiva; este estado no equivale a aprobación científica.':'Imagen marcada como Pendiente de revisión.');}catch(e){refresh();status(e.message,true);}};
$('next').onclick=()=>{const cells=field()?.cells.filter(c=>visible(c)&&c.cls===null)||[];if(!cells.length){status('No hay cajas sin clasificar con estos filtros. Usa Todas o Sin clasificar para buscarlas.');return;}const at=cells.findIndex(c=>c.id===selected);select(cells[(at+1)%cells.length].id,true);};
for(const name of ['select','multi','add','pan'])$(name).onclick=()=>{mode=name;if(name==='multi'||name==='pan')activeClass=null;for(const id of ['select','multi','add','pan'])$(id).classList.toggle('active',id===name);};
// Filter buttons are view-only; choosing a type clears a contradictory unclassified checkbox.
for(const [id,value] of classFilters)$(id).onclick=()=>{classFilter=value;$('onlyUnknown').checked=false;refresh();};
$('nextVisible').onclick=()=>{
  const cells=field()?.cells.filter(visible)||[];
  if(!cells.length){status('No hay cajas con esta combinación de filtros.');return;}
  const at=cells.findIndex(c=>c.id===selected);select(cells[(at+1)%cells.length].id,true);
};
$('fit').onclick=fit;$('onlyUnknown').onchange=()=>{classFilter=$('onlyUnknown').checked?'unknown':'all';refresh();};$('showBoxes').onchange=draw;$('showGrid').onchange=()=>{gridVisible=$('showGrid').checked;try{localStorage.setItem('smear-review-grid',String(gridVisible));}catch{}draw();};
$('undo').onclick=()=>{if(!readOnly&&history.length){project=history.pop();selected=null;selectedIds.clear();changed(false);refresh();}};
document.addEventListener('keydown',e=>{if(busy||/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;if(e.key==='Escape'){if(handPan){setHandPan(false);return;}activeClass=null;selectedIds.clear();selected=null;$('select').click();refresh();status('Selección y modo de clasificación desactivados.');return;}if(e.ctrlKey&&e.key.toLowerCase()==='z'){e.preventDefault();$('undo').click();}else if(e.key==='1')classify(0);else if(e.key==='2')classify(1);else if(e.key==='3')classify(2);else if(e.key==='4')classify(3);else if(e.key==='5')classify(4);else if(e.key==='0')classify(null);else if(e.key.toLowerCase()==='n')$('next').click();else if(e.key==='Delete')$('remove').click();});

// 5. Remember a user-selected destination; never derive disk paths from a photo input.
let destination=null,lastDestination=null;
const savedHashes=new Map();
const dbReady=new Promise(resolve=>{
  const request=indexedDB.open('smear-review-destination',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('handles');
  request.onerror=()=>resolve(null);
  request.onsuccess=()=>{const db=request.result;const read=db.transaction('handles').objectStore('handles').get('destination');read.onsuccess=()=>{lastDestination=read.result||null;destination=lastDestination;showDestination();resolve(db);};read.onerror=()=>resolve(db);};
});
function specimenKey(id){return 'specimen:'+id.replace(/_\d+$/,'');}
async function restoreDestination(id,filename){
  const db=await dbReady;if(!db)return;
  const saved=await new Promise(resolve=>{const r=db.transaction('handles').objectStore('handles').get(specimenKey(id));r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>resolve(null);});
  const candidate=saved||lastDestination;destination=null;
  if(candidate)try{if(candidate.queryPermission&&await candidate.queryPermission({mode:'read'})!=='granted')throw Error('permiso');
    try{await(await candidate.getDirectoryHandle('Imagenes')).getFileHandle(filename);destination=candidate;}catch{
      let d=candidate;for(const p of ['JSON','Automatic',id])d=await d.getDirectoryHandle(p);await d.getFileHandle('Anotaciones.json');destination=candidate;}
  }catch{destination=saved||null;}
  showDestination();
}
async function verifyDestination(root){
  const f=field();if(!f||root.name!=='RevisionWeb')throw Error('Selecciona la carpeta RevisionWeb correspondiente a esta foto.');
  try{const h=await(await root.getDirectoryHandle('Imagenes')).getFileHandle(f.file);const raw=await(await h.getFile()).arrayBuffer();if(await digest(raw)!==f.sourceSha256)throw Error('La foto del destino no coincide.');return;}
  catch(e){if(e.name!=='NotFoundError')throw e;}
  for(const branch of ['HumanReviewed','Automatic'])try{let d=root;for(const part of ['JSON',branch,f.id])d=await d.getDirectoryHandle(part);const j=JSON.parse(await(await(await d.getFileHandle('Anotaciones.json')).getFile()).text());if(!j.images.some(x=>x.sourceSha256===f.sourceSha256))throw Error('La foto del destino no coincide.');return;}catch(e){if(e.name!=='NotFoundError')throw e;}
  throw Error('No encuentro esta foto en el destino. Selecciona su carpeta RevisionWeb.');
}
function showDestination(){$('destination').textContent=destination?'Destino: '+destination.name+' / HumanReviewed: JSON, ROI, YOLO y recuentos por foto':photoHandle?'Primera selección: el selector abrirá la carpeta de la foto. Sube a RevisionWeb y selecciónala.':'Destino sin seleccionar. Elige RevisionWeb y autorízala una vez.';}
async function chooseDestination(){
  if(typeof showDirectoryPicker!=='function')throw Error('Para guardar en carpetas usa Chrome o Edge de escritorio. Puedes descargar un JSON de rescate.');
  // Invoke the picker directly from the click to retain transient activation.
  const options={mode:'readwrite',id:'smear-review-save'};
  if(destination)options.startIn=destination;
  else if(photoHandle)options.startIn=photoHandle;
  else if(lastDestination)options.startIn=lastDestination;
  let chosen;
  try{chosen=await showDirectoryPicker(options);}catch(e){if(e.name!=='NotFoundError')throw e;chosen=await showDirectoryPicker({mode:'readwrite',id:'smear-review-save'});}
  if(chosen.name!=='RevisionWeb')throw Error('Selecciona RevisionWeb; has elegido una carpeta de exportación o de una foto. No se ha guardado nada.');
  destination=chosen;lastDestination=chosen;formatState.clear();showSaveState();showDestination();
  const db=await dbReady;
  if(db){const tx=db.transaction('handles','readwrite'),store=tx.objectStore('handles');store.put(chosen,'destination');if(field())store.put(chosen,specimenKey(field().id));}
  savedHashes.clear();return chosen;
}
$('changeDestination').onclick=async()=>{try{await chooseDestination();}catch(e){status(e.name==='AbortError'?'Selección cancelada; tus cambios siguen abiertos.':e.message,true);}};
async function saveAll(mode='all'){
  if(!project||busy)return;
  try{
    requireReviewer();
    // A quick first save must not race the persisted directory-handle lookup.
    await dbReady;
    let root=destination;
    if(root&&(root.name===field()?.id||['ROI','YOLO','Recuentos','Revisiones','JSON','Automatic','HumanReviewed','VersionPrevia'].includes(root.name))){destination=null;root=null;showDestination();}
    if(!root)root=await chooseDestination();
    if(root.queryPermission&&await root.queryPermission({mode:'readwrite'})!=='granted'&&await root.requestPermission({mode:'readwrite'})!=='granted')throw Error('No se concedió permiso de escritura');
    await verifyDestination(root);
    setBusy(true);status('Guardando '+(mode==='all'?'todos los formatos':mode.toUpperCase())+' en sus carpetas…');
    const revision=makeRevision(project),key=project.images[0].id;
    let result;
    try{result=await saveOrganized(root,revision,savedHashes.get(key),mode);}catch(e){
      if(e.code!=='REVISION_CONFLICT')throw e;
      if(!confirm('La revisión en disco cambió desde tu último guardado. ¿Archivar esa versión y sustituirla por la que tienes abierta?')){status('Guardado cancelado. Tu trabajo sigue abierto.',true);return;}
      result=await saveOrganized(root,revision,undefined,mode);
    }
    savedHashes.set(key,result.sha256);
    if(result.savedJSON){project=result.project;dirty=false;$('dirty').textContent='JSON revisado guardado';}
    for(const format of result.formats)formatState.add(format);
    showSaveState();
    const paths=result.formats.map(format=>format+'/HumanReviewed/'+key).join(' · ');
    status('Guardado verificado: '+paths+'.'+(result.backup?' Versión anterior conservada.':'')+(!result.savedJSON?' El JSON no se ha actualizado.':''));
  }catch(e){status(e.name==='AbortError'?'Guardado cancelado; tus cambios siguen abiertos.':'No se completó el guardado: '+e.message+' Puedes descargar un JSON de rescate sin cerrar esta página.',true);}finally{setBusy(false);refresh();}
}
function showSaveState(){
  $('saveSummary').textContent='Exportaciones en esta sesión: '+['JSON','ROI','YOLO'].map(format=>format+': '+(formatState.has(format)?'guardado':'pendiente')).join(' · ');
}
$('loadSaved').onclick=async()=>{
  if(!project)return;
  if(dirty&&!confirm('Hay cambios sin guardar. ¿Descartarlos y cargar la revisión del destino?'))return;
  try{
    const root=destination||await chooseDestination();
    const saved=await preferredRevision(root,project,project.images[0].sourceSha256);
    await installSingle(saved.project);status('Abierta '+saved.branch+': '+saved.path);
  }catch(e){status(e.message,true);}
};
$('save').onclick=()=>saveAll('all');
$('saveJSON').onclick=()=>saveAll('json');
$('export').onclick=()=>saveAll('roi');
$('exportYOLO').onclick=()=>saveAll('yolo');
$('bundle').onclick=async()=>{
  if(!project||busy)return;
  try{requireReviewer();setBusy(true);const pack=await reviewBundle(makeRevision(project));download(pack.name,pack.bytes,'application/zip');status('ZIP completo solicitado a Descargas: JSON, ROI y YOLO. No se han actualizado las carpetas ni marcado el trabajo como guardado.');}
  catch(e){status('No se pudo crear el ZIP: '+e.message,true);}finally{setBusy(false);}
};
$('rescue').onclick=()=>{if(!project)return;const revision=makeRevision(project);download(revision.name,JSON.stringify(revision.project,null,2),'application/json');status('JSON de rescate solicitado a Descargas. Las exportaciones no se han actualizado.');};
function download(name,data,type){
  const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
new ResizeObserver(resize).observe($('canvasWrap'));

// 6. Keep cell categories, review workload and exclusions in separate count cards.
function renderCounts(stats,approved){
  const root=$('counts');root.replaceChildren();
  const groups=[['Tipos celulares',LABELS.map((label,i)=>[label,stats[CLASSES[i]]])],['Pendientes',[['Sin clasificar',stats.unknown],['Dudosas',stats.doubtful]]],['Exclusiones',[['Núcleo cortado',stats.excludedNucleus],['Duplicados',stats.suppressed]]]];
  for(const [title,rows] of groups){
    const section=document.createElement('section');section.className='count-card';
    const heading=document.createElement('h4');heading.textContent=title;section.append(heading);
    const list=document.createElement('dl');
    for(const [label,value] of rows){const row=document.createElement('div');row.className='count-row';const name=document.createElement('dt');name.textContent=label;const number=document.createElement('dd');number.textContent=value;row.append(name,number);list.append(row);}
    section.append(list);root.append(section);
  }
  const ratio=document.createElement('section');ratio.className='count-card ratio-card';
  const title=document.createElement('h4');title.textContent='Granulocitos / RBC';
  const value=document.createElement('strong');value.textContent=stats.ratio===null?'—':stats.ratio.toFixed(4);
  const state=document.createElement('span');state.className=approved?'count-state':'count-state provisional';state.textContent=approved?'Revisión completa':'Provisional';
  ratio.append(title,value,state);root.append(ratio);
}
