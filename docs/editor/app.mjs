import {newCellposeDraft,editCellposeVertex} from './cellpose.mjs';
import {proposeBoundary} from './boundary.mjs';
import {fromLegacy,validate,copy,counts,totals,exportsFor,safePath,validateContour,contourBox,setHumanContour} from './core.mjs';

// 1. UI state and a bounded undo history; geometry is always in image pixels.
const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
let project=null,index=0,selected=null,mode='select',image=null,resolveBlob=null,dirty=false,history=[],future=[],gesture=null,view={scale:1,x:0,y:0},loadToken=0,busyUI=false;
let boundaryPreview=null,contourDraft=null;
const field=()=>project?.images[index],cell=()=>field()?.cells.find(c=>c.id===selected),color=c=>c.cls===0?'#29ed9a':'#ff964a';
function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
function busy(value){busyUI=value;document.querySelector('main').inert=value;for(const id of ['pilot','open','save'])$(id).disabled=value||id==='save'&&!project;}
function setDirty(){dirty=true;$('dirty').textContent='Cambios sin guardar';}
function checkpoint(){history.push(copy(project));if(history.length>25)history.shift();future=[];}
function change(fn){if(!project)return;checkpoint();fn();boundaryPreview=null;field().reviewed=false;setDirty();refresh();}
function allowed(c){return (c.cls===0?$('layerRBC').checked:$('layerWBC').checked);}
function pointer(e){const r=canvas.getBoundingClientRect();return [(e.clientX-r.left-view.x)/view.scale,(e.clientY-r.top-view.y)/view.scale];}
function clamp(n,lo,hi){return Math.max(lo,Math.min(hi,n));}
function uniqueID(){return 'cell_'+crypto.randomUUID();}
function nextPendingBox(){applyContourNotes();if(contourDraft){notice('Cierra o cancela el contorno primero.',true);return;}if(!project)return;const pending=field().cells.filter(c=>c.box&&!c.excluded&&!c.boxReviewed);if(!pending.length){notice('No quedan cajas pendientes en este campo.');return;}const position=pending.findIndex(c=>c.id===selected),next=pending[(position+1)%pending.length];selected=next.id;(next.cls===0?$('layerRBC'):$('layerWBC')).checked=true;$('layerBoxes').checked=true;if(image){const rect=canvas.getBoundingClientRect(),x=(next.box[0]+next.box[2])/2,y=(next.box[1]+next.box[3])/2;view.scale=Math.max(1,view.scale);view.x=rect.width/2-x*view.scale;view.y=rect.height/2-y*view.scale;}refresh();}
function reviewSelectedBox(){if(contourDraft){notice('Cierra o cancela el dibujo primero.',true);return;}if(!cell()?.box)return;change(()=>{cell().boxReviewed=true;cell().boxOrigin='manual_review';cell().flags=(cell().flags||[]).filter(f=>f!=='tamano_provisional');});}
function applyCoordinates(){
  if(!cell())return true;const next=copy(cell());let changed=false,boxChanged=false;
  try{for(const input of $('coordinates').querySelectorAll('input')){if(!input.value.trim())throw Error('Falta una coordenada');const value=Number(input.value);if(!Number.isFinite(value))throw Error('Coordenada no válida');if(value!==Number(input.dataset.displayValue)){next[input.dataset.geometry][Number(input.dataset.axis)]=value;changed=true;if(input.dataset.geometry==='box')boxChanged=true;}}
    if(!changed)return true;if(boxChanged){next.boxReviewed=false;next.boxOrigin='manual_adjustment';}const test=copy(project),at=test.images[index].cells.findIndex(c=>c.id===selected);test.images[index].cells[at]=next;validate(test);change(()=>Object.assign(cell(),next));return true;
  }catch(e){notice(e.message,true);return false;}
}
function format(n,d=4){return n===null?'Pendiente':n.toLocaleString('es-ES',{maximumFractionDigits:d});}
function resize(){const r=$('canvasWrap').getBoundingClientRect();canvas.width=Math.round(r.width*devicePixelRatio);canvas.height=Math.round(r.height*devicePixelRatio);draw();}
function fit(){if(!image)return;const r=canvas.getBoundingClientRect();view.scale=Math.min(r.width/field().width,r.height/field().height)*.96;view.x=(r.width-field().width*view.scale)/2;view.y=(r.height-field().height*view.scale)/2;draw();}
function draw(){
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);if(!image)return;
  ctx.setTransform(devicePixelRatio*view.scale,0,0,devicePixelRatio*view.scale,devicePixelRatio*view.x,devicePixelRatio*view.y);ctx.drawImage(image,0,0);
  for(const c of field().cells){if(!allowed(c)||$('focusOnly').checked&&c.id!==selected)continue;ctx.strokeStyle=c.id===selected?'#fff':color(c);ctx.fillStyle=color(c);ctx.lineWidth=(c.id===selected?2.5:1.2)/view.scale;ctx.globalAlpha=c.excluded?.3:.85;
    if(c.box&&$('layerBoxes').checked){const [x1,y1,x2,y2]=c.box;ctx.strokeRect(x1,y1,x2-x1,y2-y1);if(c.id===selected){for(const [x,y] of [[x1,y1],[x2,y1],[x2,y2],[x1,y2]]){ctx.fillStyle='white';ctx.fillRect(x-4/view.scale,y-4/view.scale,8/view.scale,8/view.scale);}}}
    if(c.manualContour&&($('cpHuman')?.checked??true)){ctx.strokeStyle=c.manualContour.reviewed?'#28e5e0':'#6dcaff';ctx.lineWidth=2/view.scale;ctx.beginPath();c.manualContour.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.stroke();if(c.id===selected)for(const [x,y]of c.manualContour.points){ctx.fillStyle='#6dcaff';ctx.fillRect(x-3/view.scale,y-3/view.scale,6/view.scale,6/view.scale);}}
    if(c.point&&$('layerPoints').checked){ctx.beginPath();ctx.arc(...c.point,3.2/view.scale,0,Math.PI*2);ctx.fill();ctx.stroke();}
  }ctx.globalAlpha=1;
  if(gesture?.kind==='createBox'){const [x,y]=gesture.start,[xx,yy]=gesture.current;ctx.strokeStyle='white';ctx.lineWidth=2/view.scale;ctx.strokeRect(x,y,xx-x,yy-y);}
  if(boundaryPreview&&boundaryPreview.cellId===selected){ctx.strokeStyle='#ff4ff3';ctx.lineWidth=2/view.scale;ctx.beginPath();boundaryPreview.result.contour.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.stroke();ctx.fillStyle='#ffae24';for(const mark of [...(boundaryPreview.result.uncertainContacts||[]),...(boundaryPreview.result.fieldUncertainSegments||[])]){ctx.beginPath();ctx.arc(...mark.point,2.4/view.scale,0,Math.PI*2);ctx.fill();}}
  if(contourDraft){ctx.strokeStyle='#6dcaff';ctx.fillStyle='#6dcaff';ctx.lineWidth=2/view.scale;ctx.beginPath();contourDraft.points.forEach(([x,y],i)=>{if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();for(const [x,y]of contourDraft.points)ctx.fillRect(x-3/view.scale,y-3/view.scale,6/view.scale,6/view.scale);}
  if(contourDraft)$('contourStatus').textContent='Dibujo en curso: '+contourDraft.points.length+' vertices.';
  $('zoom').textContent=Math.round(view.scale*100)+'%';

  // Every redraw, including callbacks already bound to draw, must include Cellpose.
  drawCellposeLayers();
}
function hit(point){
  // Keep the selected cell selectable in crowded fields before searching others.
  const c=cell(),tol=9/view.scale;
  if(c?.manualContour){const vertex=c.manualContour.points.findIndex(p=>Math.hypot(p[0]-point[0],p[1]-point[1])<tol);if(vertex>=0)return {c,vertex,corner:-1};}if(c?.box&&allowed(c)&&$('layerBoxes').checked){const [a,b,d,e]=c.box;const corners=[[a,b],[d,b],[d,e],[a,e]];const corner=corners.findIndex(q=>Math.hypot(point[0]-q[0],point[1]-q[1])<tol);if(corner>=0)return {c,corner};}
  const candidates=field().cells.filter(allowed).filter(c=>!$('focusOnly').checked||c.id===selected).filter(c=>(c.point&&$('layerPoints').checked&&Math.hypot(point[0]-c.point[0],point[1]-c.point[1])<tol)||(c.box&&$('layerBoxes').checked&&point[0]>=c.box[0]&&point[0]<=c.box[2]&&point[1]>=c.box[1]&&point[1]<=c.box[3]));
  candidates.sort((a,b)=>{const area=c=>c.box?(c.box[2]-c.box[0])*(c.box[3]-c.box[1]):0;return area(a)-area(b);});return candidates[0]?{c:candidates[0],corner:-1}:null;
}
function refresh(){
  if(!project)return;const f=field(),s=counts(f,$('basis').value),t=totals(project,$('basis').value);
  $('specimen').textContent=project.specimen;$('reviewer').textContent='Contexto: '+project.reviewer;$('fieldName').textContent=f.id+' · '+f.width+' × '+f.height+' px';
  $('rbc').textContent=s.RBC;$('wbc').textContent=s.WBC;$('ratio').textContent=format(s.ratio);$('ratio10000').textContent=format(s.per10000,1);
  const pendingBoundaries=f.cells.filter(c=>!c.excluded&&c.box&&!c.boxReviewed).length;
  $('coverage').textContent=s.missingGeometry?`${s.missingGeometry} células sin geometría para este método.`:!s.complete?'Termina ambas clases para obtener la ratio.':pendingBoundaries?`${pendingBoundaries} cajas con límites pendientes. Los recuentos por cajas son provisionales.`:'Cobertura completa; límites de las cajas revisados.';
  $('total').textContent=`RBC ${t.RBC} / WBC ${t.WBC} · WBC/RBC ${format(t.ratio)}`;
  $('rbcComplete').checked=f.rbcComplete;$('wbcComplete').checked=f.wbcComplete;$('reviewed').checked=f.reviewed;
  $('undo').disabled=!history.length;$('redo').disabled=!future.length;$('save').disabled=false;
  $('fields').replaceChildren(...project.images.map((f,i)=>{const b=document.createElement('button');b.textContent=f.id.replace(project.specimen+'_','Campo ');const sub=document.createElement('span');sub.textContent=f.reviewed?'Revisado':'Pendiente de revisión';b.append(sub);b.classList.toggle('active',i===index);b.onclick=()=>loadField(i);return b;}));
  $('acceptBoundary').disabled=!boundaryPreview?.result.box||boundaryPreview.cellId!==selected;
  const c=cell();$('selection').textContent=c?`${c.id}${c.flags?.length?' · '+c.flags.join(', '):''}`:'Ninguna';$('selectedClass').disabled=!c;$('excluded').disabled=!c;$('delete').disabled=!c;$('selectedClass').value=c?.cls??0;$('excluded').checked=c?.excluded??false;$('boxReviewed').disabled=!c?.box;$('boxReviewed').checked=c?.boxReviewed??false;
  $('contourReviewed').disabled=!c?.manualContour;$('classConfirmed').disabled=!c?.manualContour;$('contourReviewed').checked=c?.manualContour?.reviewed??false;$('classConfirmed').checked=c?.manualContour?.classConfirmed??false;
  $('contourNotes').value=c?.manualContour?.notes||c?.boundaryReview?.notes||'';$('contourVisibility').value=c?.manualContour?.visibility||c?.boundaryReview?.visibility||'pending';$('contourStatus').textContent=contourDraft?'Dibujo en curso: '+contourDraft.points.length+' vertices.':c?.manualContour?c.manualContour.points.length+' vertices · '+(c.manualContour.reviewed?'Revisado':'Pendiente')+' · '+c.manualContour.reviewer:'Sin contorno humano.';
  $('coordinates').replaceChildren();$('applyCoordinates').disabled=!c;if(c){for(const [geometry,labels]of [['box',['x1','y1','x2','y2']],['point',['Punto x','Punto y']]]){if(!c[geometry])continue;c[geometry].forEach((value,i)=>{const label=document.createElement('label'),input=document.createElement('input');label.textContent=labels[i];input.type='number';input.step='.5';input.value=value.toFixed(2);input.dataset.displayValue=input.value;input.dataset.geometry=geometry;input.dataset.axis=i;input.onchange=applyCoordinates;input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyCoordinates();}};label.append(input);$('coordinates').append(label);});}}draw();
}

// 2. Open read-only inputs from a directory or the explicitly prepared pilot.
async function digest(blob){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function loadField(i){
  if(!project)return;applyContourNotes();if(contourDraft){notice('Cierra o cancela el dibujo antes de cambiar de campo.',true);return;}const token=++loadToken;index=i;selected=null;boundaryPreview=null;image=null;gesture=null;draw();refresh();notice('Abriendo imagen…');
  try{const f=field(),blob=await resolveBlob(f);const hash=await digest(blob);if(f.sourceSha256&&hash!==f.sourceSha256)throw Error('La imagen no coincide con su SHA-256 de origen');const url=URL.createObjectURL(blob),im=new Image();try{im.src=url;await im.decode();}finally{URL.revokeObjectURL(url);}if(token!==loadToken)return;
    if(im.naturalWidth!==f.width||im.naturalHeight!==f.height)throw Error('Dimensiones/orientación distintas de las anotaciones. No se aplica una rotación automática.');f.sourceSha256=hash;image=im;$('empty').hidden=true;fit();refresh();notice('Imagen cargada. Revisa las cajas provisionales y las células dudosas.');
  }catch(e){if(token===loadToken){$('empty').hidden=false;notice(e.message,true);}}
}
async function install(data,resolver){const next=fromLegacy(data);project=next;selected=null;contourDraft=null;resolveBlob=resolver;history=[];future=[];dirty=false;$('sessionReviewer').value=project.editedBy||'';$('dirty').textContent='Sin cambios';await loadField(0);}
function discard(){return !(dirty||contourDraft)||confirm('Hay cambios sin guardar. ¿Quieres abrir otro proyecto y descartarlos?');}
async function walkDirectory(handle,prefix='',map=new Map()){for await(const [name,item] of handle.entries()){const rel=prefix+name;if(item.kind==='directory')await walkDirectory(item,rel+'/',map);else map.set(rel,()=>item.getFile());}return map;}
function locate(map,path){safePath(path);if(map.has(path))return map.get(path);const basename=path.split('/').pop();const found=[...map].filter(([key])=>key.endsWith('/Contexto/Imagenes/'+basename)||key==='Contexto/Imagenes/'+basename);if(found.length===1)return found[0][1];throw Error('No se encuentra una imagen única: '+path);}
async function openMap(map){
  const json=map.has('project.json')?'project.json':[...map.keys()].find(k=>k==='Derivados/anotaciones.json'||k.endsWith('/Derivados/anotaciones.json'));
  if(!json)throw Error('Elige la carpeta del individuo (con Contexto y Derivados) o una revisión con project.json.');const data=JSON.parse(await (await map.get(json)()).text());await install(data,f=>locate(map,f.file)());
}
$('open').onclick=async()=>{if(!discard())return;try{if(!window.showDirectoryPicker){$('folderInput').click();return;}const dir=await showDirectoryPicker({mode:'read'});busy(true);await openMap(await walkDirectory(dir));}catch(e){if(e.name!=='AbortError')notice(e.message,true);}finally{busy(false);}};
$('folderInput').onchange=async e=>{try{const files=[...e.target.files],prefix=files[0]?.webkitRelativePath.split('/')[0]+'/';await openMap(new Map(files.map(f=>[f.webkitRelativePath.slice(prefix.length),async()=>f])));}catch(e){notice(e.message,true);}};
$('pilot').onclick=async()=>{if(location.protocol==='file:'){await $('open').onclick();return;}if(!discard())return;busy(true);try{const response=await fetch('./pilot/project.json');if(!response.ok)throw Error('El piloto no está servido. Usa Abrir carpeta y selecciona SPD_51_78.');await install(await response.json(),async f=>{const r=await fetch('./pilot/images/'+encodeURIComponent(f.file.split('/').pop()));if(!r.ok)throw Error('No se encuentra la imagen del piloto');return r.blob();});}catch(e){notice(e.message,true);}finally{busy(false);}};

// 3. Pointer editing: moving a cell moves both geometries; resizing preserves points.
canvas.onpointerdown=e=>{
  if(!image||!project||e.button===2)return;applyContourNotes();e.preventDefault();canvas.focus();canvas.setPointerCapture(e.pointerId);const q=pointer(e),f=field();
  if(mode==='pan'||e.button===1){gesture={kind:'pan',screen:[e.clientX,e.clientY],initial:{...view}};return;}
  if(q[0]<0||q[1]<0||q[0]>=f.width||q[1]>=f.height)return;
  if(mode==='contour'){
    if(!cell()){notice('Selecciona primero una célula o usa la lista de cuatro.',true);return;}
    if(!contourDraft)contourDraft={cellId:selected,points:[]};
    if(!contourDraft.points.length||Math.hypot(q[0]-contourDraft.points.at(-1)[0],q[1]-contourDraft.points.at(-1)[1])>1)contourDraft.points.push(q);
    $('contourStatus').textContent='Dibujo en curso: '+contourDraft.points.length+' vertices.';draw();return;
  }
  if(mode==='point'){change(()=>{const c={id:uniqueID(),cls:Number($('newClass').value),point:q,box:null,excluded:false,flags:[]};f.cells.push(c);selected=c.id;});return;}
  if(mode==='box'){gesture={kind:'createBox',start:q,current:q,targetId:cell()&&!cell().box?selected:null};return;}
  const match=hit(q);selected=match?.c.id??null;if(match){checkpoint();gesture={kind:match.vertex!==undefined?'vertex':match.corner>=0?'resize':'move',start:q,initial:copy(match.c),corner:match.corner,vertex:match.vertex,changed:false};}refresh();
};
canvas.onpointermove=e=>{
  if(!gesture)return;const q=pointer(e),f=field();if(gesture.kind==='pan'){view.x=gesture.initial.x+e.clientX-gesture.screen[0];view.y=gesture.initial.y+e.clientY-gesture.screen[1];draw();return;}
  if(gesture.kind==='createBox'){gesture.current=[clamp(q[0],0,f.width),clamp(q[1],0,f.height)];draw();return;}
  const c=cell(),initial=gesture.initial;if(!c)return;gesture.changed=true;if(c.box){c.boxReviewed=false;c.boxOrigin='manual_adjustment';}
  if(gesture.kind==='vertex'){
    c.manualContour.points[gesture.vertex]=[clamp(q[0],0,f.width-.001),clamp(q[1],0,f.height-.001)];c.manualContour.reviewed=false;c.manualContour.updatedAt=new Date().toISOString();c.box=contourBox(c.manualContour.points);c.boxOrigin='human_contour_bounds';
  }else if(gesture.kind==='resize'){const b=[...initial.box],x=clamp(q[0],0,f.width),y=clamp(q[1],0,f.height),i=gesture.corner;if(i===0){b[0]=Math.min(x,b[2]-1);b[1]=Math.min(y,b[3]-1);}if(i===1){b[2]=Math.max(x,b[0]+1);b[1]=Math.min(y,b[3]-1);}if(i===2){b[2]=Math.max(x,b[0]+1);b[3]=Math.max(y,b[1]+1);}if(i===3){b[0]=Math.min(x,b[2]-1);b[3]=Math.max(y,b[1]+1);}c.box=b;
  }else{const xs=[...(initial.point?[initial.point[0]]:[]),...(initial.box?[initial.box[0],initial.box[2]]:[])],ys=[...(initial.point?[initial.point[1]]:[]),...(initial.box?[initial.box[1],initial.box[3]]:[])];const dx=clamp(q[0]-gesture.start[0],-Math.min(...xs),f.width-.001-Math.max(...xs)),dy=clamp(q[1]-gesture.start[1],-Math.min(...ys),f.height-.001-Math.max(...ys));if(initial.manualContour){c.manualContour=copy(initial.manualContour);c.manualContour.points=c.manualContour.points.map(([x,y])=>[x+dx,y+dy]);c.manualContour.reviewed=false;}c.point=initial.point?[initial.point[0]+dx,initial.point[1]+dy]:null;c.box=initial.box?[initial.box[0]+dx,initial.box[1]+dy,initial.box[2]+dx,initial.box[3]+dy]:null;}draw();
};
function finishGesture(){if(!gesture)return;const g=gesture;gesture=null;if(g.kind==='createBox'){const a=g.start,b=g.current;if(Math.abs(a[0]-b[0])>=2&&Math.abs(a[1]-b[1])>=2)change(()=>{const box=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];const existing=g.targetId&&field().cells.find(c=>c.id===g.targetId);if(existing){existing.box=box;existing.boxReviewed=false;existing.boxOrigin='manual_draw';selected=existing.id;}else{const c={id:uniqueID(),cls:Number($('newClass').value),point:null,box,boxReviewed:false,boxOrigin:'manual_draw',excluded:false,flags:[]};field().cells.push(c);selected=c.id;}});}
  if(['resize','move','vertex'].includes(g.kind)){if(g.changed){
    if(cell()?.manualContour){try{validateContour(cell().manualContour.points,field().width,field().height);}catch(e){Object.assign(cell(),g.initial);history.pop();notice(e.message+'; se conserva el contorno anterior.',true);refresh();return;}}field().reviewed=false;setDirty();}else history.pop();}refresh();}
canvas.onpointerup=finishGesture;canvas.onpointercancel=finishGesture;canvas.onlostpointercapture=finishGesture;canvas.oncontextmenu=e=>{e.preventDefault();if(!contourDraft&&cell()?.manualContour){const q=pointer(e),i=cell().manualContour.points.findIndex(p=>Math.hypot(p[0]-q[0],p[1]-q[1])<9/view.scale);if(i>=0&&cell().manualContour.points.length>3){const points=copy(cell().manualContour.points);points.splice(i,1);replaceContourPoints(points);}}};
canvas.onwheel=e=>{if(!image)return;e.preventDefault();const q=pointer(e),r=canvas.getBoundingClientRect(),s=clamp(view.scale*Math.exp(-e.deltaY*.0015),.02,8);view.x=e.clientX-r.left-q[0]*s;view.y=e.clientY-r.top-q[1]*s;view.scale=s;draw();};

// 4. Explicit changes, layer controls and undo do not alter source files.
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{if(contourDraft&&b.dataset.mode!=='contour'){notice('Cierra o cancela el dibujo primero.',true);return;}mode=b.dataset.mode;for(const t of document.querySelectorAll('[data-mode]'))t.classList.toggle('active',t===b);};
for(const id of ['layerPoints','layerBoxes','layerRBC','layerWBC','focusOnly'])$(id).onchange=draw;
$('basis').onchange=refresh;$('fit').onclick=fit;
$('sessionReviewer').onchange=()=>{if(project)setDirty();};
for(const [id,key] of [['rbcComplete','rbcComplete'],['wbcComplete','wbcComplete']])$(id).onchange=()=>change(()=>field()[key]=$(id).checked);
$('reviewed').onchange=()=>{if(!project)return;if($('reviewed').checked&&field().cells.some(c=>!c.excluded&&c.box&&!c.boxReviewed)){notice('Revisa los límites de las cajas pendientes antes de cerrar este campo.',true);refresh();return;}checkpoint();field().reviewed=$('reviewed').checked;setDirty();refresh();};
$('nextBox').onclick=nextPendingBox;$('boxReviewed').onchange=()=>{if(!cell()?.box)return;if($('boxReviewed').checked)reviewSelectedBox();else change(()=>cell().boxReviewed=false);};
$('applyCoordinates').onclick=applyCoordinates;
$('selectedClass').onchange=()=>{if(cell())change(()=>{cell().cls=Number($('selectedClass').value);if(cell().manualContour)cell().manualContour.classConfirmed=false;});};$('excluded').onchange=()=>{if(cell())change(()=>cell().excluded=$('excluded').checked);};
$('delete').onclick=()=>{if(cell())change(()=>{field().cells=field().cells.filter(c=>c.id!==selected);selected=null;});};
$('undo').onclick=()=>{if(contourDraft){contourDraft.points.pop();draw();return;}if(history.length){future.push(copy(project));project=history.pop();selected=null;setDirty();refresh();}};
$('redo').onclick=()=>{if(future.length){history.push(copy(project));project=future.pop();selected=null;setDirty();refresh();}};
window.addEventListener('keydown',e=>{if(busyUI||/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();}if(e.key.toLowerCase()==='n'){e.preventDefault();nextPendingBox();}if(e.key.toLowerCase()==='v'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();reviewSelectedBox();nextPendingBox();}if(e.key==='Enter'&&contourDraft){e.preventDefault();finishContour();return;}if(e.key==='Escape'&&contourDraft){contourDraft=null;draw();refresh();return;}if((e.key==='Delete'||e.key==='Backspace')&&contourDraft){e.preventDefault();contourDraft.points.pop();draw();return;}if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();$('delete').click();}});
window.addEventListener('beforeunload',e=>{if(dirty||contourDraft){e.preventDefault();e.returnValue='';}});new ResizeObserver(resize).observe($('canvasWrap'));

// 5. Save a new directory transaction. Images are copied byte-for-byte, never encoded.
async function writeFile(root,path,data){const parts=safePath(path).split('/'),name=parts.pop();let dir=root;for(const part of parts)dir=await dir.getDirectoryHandle(part,{create:true});const file=await dir.getFileHandle(name,{create:true}),writer=await file.createWritable();try{await writer.write(data);await writer.close();}catch(e){await writer.abort();throw e;}}
$('save').onclick=async()=>{
  applyContourNotes();if(contourDraft){notice('Cierra o cancela el dibujo antes de guardar.',true);return;}if(!project||!applyCoordinates())return;if(!$('sessionReviewer').value.trim()){notice('Indica el revisor de esta sesión antes de guardar. El contexto fuente sigue siendo Pablo.',true);$('sessionReviewer').focus();return;}if(!window.showDirectoryPicker){notice('Guardar carpetas requiere Chrome o Edge de escritorio. Abre este editor en uno de ellos.',true);return;}
  try{
    // Ask for the output directory from the click itself (transient activation).
    const parent=await showDirectoryPicker({mode:'readwrite'});busy(true);validate(project);const saved=copy(project),stamp=new Date().toISOString().replace(/[:.]/g,'-'),name=`${project.specimen}_revision_${stamp}_${crypto.randomUUID().slice(0,4)}`;saved.editedBy=$('sessionReviewer').value.trim();const target=await parent.getDirectoryHandle(name,{create:true});
    for(let i=0;i<saved.images.length;i++){notice(`Guardando imagen ${i+1}/${saved.images.length}…`);const f=project.images[i],blob=await resolveBlob(f),sha=await digest(blob);if(f.sourceSha256&&sha!==f.sourceSha256)throw Error('La imagen de origen cambió durante la revisión');const decoded=await createImageBitmap(blob);const dimensionsMatch=decoded.width===f.width&&decoded.height===f.height;decoded.close();if(!dimensionsMatch)throw Error('Dimensiones/orientación incompatibles en '+f.id);const ext=f.file.split('.').pop().toLowerCase();if(!['jpg','jpeg','png','tif','tiff'].includes(ext))throw Error('Extensión de imagen no compatible');saved.images[i].file=`images/${f.id}.${ext}`;saved.images[i].sourceSha256=sha;await writeFile(target,saved.images[i].file,blob);}
    saved.revision=(saved.revision||0)+1;saved.savedAt=new Date().toISOString();saved.history=[...(saved.history||[]),{time:saved.savedAt,action:'save_revision',sourceReviewer:saved.reviewer,editedBy:saved.editedBy}];
    const exports=exportsFor(saved,{rectangles:$('rectangles').checked});exports.set('cellpose_reviews_PENDING.json',JSON.stringify({schema:'cellpose-reviews/v1',validated:false,images:saved.images.filter(f=>f.cellpose).map(f=>({id:f.id,source:f.cellpose,drafts:f.cellposeDrafts||{}}))},null,2));for(const [path,data] of exports)await writeFile(target,path,data);
    // project.json is the commit marker: a partial directory is not a saved revision.
    await writeFile(target,'project.json',JSON.stringify(saved,null,2));project.revision=saved.revision;project.history=saved.history;dirty=false;$('dirty').textContent='Revisión guardada';notice(`Guardado: ${name}. Incluye imágenes, contornos humanos, ROI poligonales, puntos ImageJ, etiquetas provisionales y tablas para R.`);
  }catch(e){if(e.name!=='AbortError')notice('No se completó el guardado: '+e.message,true);}finally{busy(false);}
};
if(!window.isSecureContext)notice('Abre el editor por localhost o HTTPS para trabajar con carpetas.',true);
if(location.protocol==='file:'){$('pilot').textContent='Abrir contexto de Pablo';notice('Elige la carpeta SPD_51_78 (Contexto y Derivados) o una revisión guardada. No hace falta servidor ni ZIP.');}


// 6. Image-based proposals are previewed before replacing any geometry.
$('proposeBoundary').onclick=()=>{
  if(!image||!cell())return;try{
    const source=document.createElement('canvas');source.width=field().width;source.height=field().height;const pixels=source.getContext('2d',{willReadFrequently:true});pixels.drawImage(image,0,0);
    const c=cell(),seed=c.point||[(c.box[0]+c.box[2])/2,(c.box[1]+c.box[3])/2];
    const result=proposeBoundary(pixels.getImageData(0,0,source.width,source.height),seed,{radius:Number($('searchRadius').value),cls:c.cls,neighbours:field().cells.filter(n=>n.id!==c.id&&!n.excluded).map(n=>n.point||(n.box?[(n.box[0]+n.box[2])/2,(n.box[1]+n.box[3])/2]:null)).filter(p=>p&&Math.hypot(p[0]-seed[0],p[1]-seed[1])<2*Number($('searchRadius').value)+20)});
    boundaryPreview={cellId:c.id,result};$('acceptBoundary').disabled=!result.box;
    $('boundaryStatus').textContent='Soporte de borde: '+Math.round(result.edgeSupport*100)+'% (no es probabilidad de acierto). '+result.flags.join(', ')+((result.uncertainContacts?.length||result.fieldUncertainSegments?.length)?' · Naranja: tramos dudosos, no validados.':'')+(result.box?' · Revisa el contorno rosa antes de aplicar.':' · Sin caja propuesta; ajusta manualmente.');draw();
  }catch(e){notice(e.message,true);}
};
$('acceptBoundary').onclick=()=>{
  if(!boundaryPreview||boundaryPreview.cellId!==selected||!boundaryPreview.result.box)return;
  const result=boundaryPreview.result;change(()=>{const c=cell();c.boundaryHistory=c.boundaryHistory||[];c.boundaryHistory.push({box:c.box?[...c.box]:null,boxOrigin:c.boxOrigin,boxReviewed:c.boxReviewed,proposal:c.boundaryProposal||null});c.box=[...result.box];c.boxOrigin='image_radial_proposal';c.boxReviewed=false;c.boundaryProposal={...result,sourceSha256:field().sourceSha256,createdAt:new Date().toISOString()};c.flags=[...new Set([...(c.flags||[]),...result.flags])];});
  boundaryPreview=null;$('acceptBoundary').disabled=true;notice('Propuesta aplicada como caja pendiente de revisión. Puedes ajustar, validar o deshacer.');draw();
};
$('rejectBoundary').onclick=()=>{boundaryPreview=null;$('acceptBoundary').disabled=true;$('boundaryStatus').textContent='Propuesta descartada; geometría conservada.';draw();};

// 7. Manual polygons retain expert corrections separately from automated proposals.
function finishContour(){
  if(!contourDraft||contourDraft.cellId!==selected)return;
  try{const points=contourDraft.points;validateContour(points,field().width,field().height);const reviewer=$('sessionReviewer').value.trim();if(!reviewer)throw Error('Indica tu nombre en Revisor de esta sesión');change(()=>setHumanContour(cell(),points,field(),{reviewer,notes:$('contourNotes').value}));contourDraft=null;mode='select';document.querySelector('[data-mode="select"]').click();refresh();notice('Contorno humano guardado en la sesión, pendiente de revisión y de guardar la carpeta.');}catch(e){notice(e.message,true);}
}
function replaceContourPoints(points){
  try{validateContour(points,field().width,field().height);change(()=>{cell().manualContour.points=points;cell().manualContour.reviewed=false;cell().manualContour.updatedAt=new Date().toISOString();cell().box=contourBox(points);cell().boxOrigin='human_contour_bounds';cell().boxReviewed=false;});}catch(e){notice(e.message,true);}
}
canvas.ondblclick=e=>{
  if(contourDraft){finishContour();return;}if(!cell()?.manualContour)return;const p=pointer(e),points=copy(cell().manualContour.points);let best={distance:Infinity,index:-1};
  points.forEach((a,i)=>{const b=points[(i+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1],t=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy),0,1),distance=Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);if(distance<best.distance)best={distance,index:i};});
  if(best.distance<10/view.scale){points.splice(best.index+1,0,p);replaceContourPoints(points);}
};
$('finishContour').onclick=finishContour;$('undoContourPoint').onclick=()=>{if(contourDraft){contourDraft.points.pop();draw();}};
$('cancelContour').onclick=()=>{contourDraft=null;mode='select';document.querySelector('[data-mode="select"]').click();refresh();};
$('deleteContour').onclick=()=>{if(cell()?.manualContour)change(()=>{cell().contourHistory=[...(cell().contourHistory||[]),{manualContour:copy(cell().manualContour),box:copy(cell().box),time:new Date().toISOString()}];delete cell().manualContour;cell().boxReviewed=false;});};
$('contourNotes').onchange=()=>{if(cell())change(()=>{const notes=$('contourNotes').value;cell().boundaryReview={...(cell().boundaryReview||{}),notes,reviewer:$('sessionReviewer').value.trim(),updatedAt:new Date().toISOString()};if(cell().manualContour)cell().manualContour.notes=notes;});};
$('contourVisibility').onchange=()=>{if(!cell())return;const reviewer=$('sessionReviewer').value.trim();if(!reviewer){notice('Indica tu nombre antes de registrar la visibilidad.',true);refresh();return;}const visibility=$('contourVisibility').value;change(()=>{cell().boundaryReview={...(cell().boundaryReview||{}),visibility,reviewer,updatedAt:new Date().toISOString()};if(cell().manualContour){cell().manualContour.visibility=visibility;cell().manualContour.reviewed=false;}});};
for(const [id,key]of [['contourReviewed','reviewed'],['classConfirmed','classConfirmed']])$(id).onchange=()=>{
  if(!cell()?.manualContour)return;if(id==='contourReviewed'&&$(id).checked&&(!cell().manualContour.visibility||cell().manualContour.visibility==='pending')){notice('Indica primero si el borde es completo, parcial o no interpretable.',true);refresh();return;}const reviewer=$('sessionReviewer').value.trim();if(!reviewer){notice('Indica tu nombre antes de confirmar.',true);refresh();return;}
  change(()=>{cell().manualContour[key]=$(id).checked;cell().manualContour.reviewedBy=reviewer;cell().manualContour.reviewedAt=new Date().toISOString();});
};
async function focusReview(){
  applyContourNotes();
  if(contourDraft){notice('Cierra o cancela el dibujo primero.',true);return;}
  if(!project)await $('pilot').onclick();if(!project)return;
  const id=$('reviewTarget').value,i=project.images.findIndex(f=>f.id==='SPD_51_78_001'&&f.cells.some(c=>c.id===id));if(i<0){notice('Estas cuatro células pertenecen a SPD_51_78_001/Pablo.',true);return;}
  if(index!==i||!image)await loadField(i);if(!image)return;selected=id;boundaryPreview=null;$('focusOnly').checked=true;$('layerRBC').checked=true;$('layerWBC').checked=true;
  const c=cell(),p=c.point||[(c.box[0]+c.box[2])/2,(c.box[1]+c.box[3])/2],r=canvas.getBoundingClientRect();view.scale=2.5;view.x=r.width/2-p[0]*view.scale;view.y=r.height/2-p[1]*view.scale;refresh();notice('Traza el borde exterior completo del citoplasma. No cierres una zona oculta si no puedes distinguirla.');
}
$('focusReview').onclick=focusReview;$('nextReview').onclick=async()=>{if(contourDraft){notice('Cierra o cancela el dibujo primero.',true);return;}$('reviewTarget').selectedIndex=($('reviewTarget').selectedIndex+1)%4;await focusReview();};

// Flush pasted or edited notes before navigation and save, even without a blur event.
function applyContourNotes(){
  if(!cell()||contourDraft)return;const notes=$('contourNotes').value,previous=cell().manualContour?.notes||cell().boundaryReview?.notes||'';
  if(notes===previous)return;change(()=>{cell().boundaryReview={...(cell().boundaryReview||{}),notes,reviewer:$('sessionReviewer').value.trim(),updatedAt:new Date().toISOString()};if(cell().manualContour)cell().manualContour.notes=notes;});
}

// 8. Editing and field counts have separate panels; switching never modifies data.
for(const id of ['editTab','countsTab'])$(id).onclick=()=>{for(const tab of ['editTab','countsTab']){const active=tab===id;$(tab).setAttribute('aria-selected',String(active));$(tab).tabIndex=active?0:-1;$(tab==='editTab'?'editingPanel':'countsPanel').hidden=!active;}};
document.querySelector('.inspector-tabs').onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const next=document.activeElement.id==='editTab'?'countsTab':'editTab';$(next).click();$(next).focus();}};

// 9. Cellpose masks and their corrections occupy an independent review layer.
const cpPanel=document.createElement('section');
cpPanel.className='selected-cell-panel';
cpPanel.innerHTML=`<h2>Cellpose-SAM · propuestas</h2><button id="cpDavid">Abrir revisión David + Cellpose</button><button id="cpLoad">Cargar propuestas en proyecto abierto</button><label>Importar paquete local <input id="cpFile" type="file" accept=".json"></label><label><input id="cpShow" type="checkbox" checked>Mostrar máscaras originales (amarillo)</label><label><input id="cpHuman" type="checkbox" checked>Mostrar tus contornos (azul)</label><button id="cpNext">Siguiente WBC de Pablo</button><p id="cpStatus" role="status">Sin propuestas cargadas.</p><button id="cpCopy">Crear borrador separado de esta propuesta</button><label><input id="cpEdit" type="checkbox">Editar borrador Cellpose (rosa)</label><p>Arrastra vértices rosas. Doble clic: añadir vértice; clic derecho: quitarlo. Desmarca editar para usar las herramientas habituales.</p><label>Notas de esta corrección<textarea id="cpNotes" rows="2"></textarea></label><p>Siempre pendiente. No cambia tus contornos, cajas, clases ni recuentos. Se guarda con la revisión; no entra en etiquetas de entrenamiento.</p>`;
$('editingPanel').prepend(cpPanel);
let cpDrag=null;

// Resolve by post-inference identity association, never by a predicted RBC/WBC class.
function cpProposal(){const source=field()?.cellpose;return source?.proposals.find(p=>p.id===source.associations[selected]);}
function cpDraft(){return field()?.cellposeDrafts?.[cpProposal()?.id];}
function cpAttach(data){
  if(data.schema!=='cellpose-review-proposals/v1'||data.classPrediction!==false)throw Error('Paquete Cellpose no compatible');
  if(!project||!image)throw Error('Abre primero el proyecto y su imagen');
  if(data.images[field().id]?.imageSha256!==field().sourceSha256)throw Error('SHA-256 de imagen incompatible');

  // Store proposals inside project.json so saved folders reopen without a server.
  change(()=>{for(const f of project.images){const source=data.images[f.id];if(source){if(f.sourceSha256&&source.imageSha256!==f.sourceSha256)throw Error('Imagen incompatible: '+f.id);if(!f.cellpose)f.cellpose=copy(source);}}});
  $('cpNext').click();
}
$('cpLoad').onclick=async()=>{try{const response=await fetch('./cellpose-review.json');if(!response.ok)throw Error('Usa importar paquete local');cpAttach(await response.json());}catch(e){notice(e.message,true);}};
$('cpFile').onchange=async e=>{try{cpAttach(JSON.parse(await e.target.files[0].text()));}catch(error){notice(error.message,true);}};
$('cpDavid').onclick=async()=>{
  if(!discard())return;
  busy(true);
  try{
    // Open the preserved human revision read-only, with the original context image bytes.
    const response=await fetch('./pilot/david.json');if(!response.ok)throw Error('No se encuentra la revisión preservada de David');
    await install(await response.json(),async f=>{const r=await fetch('./pilot/images/'+encodeURIComponent(f.file.split('/').pop()));if(!r.ok)throw Error('Imagen no disponible');return r.blob();});
    await $('cpLoad').onclick();
  }catch(e){notice(e.message,true);}finally{busy(false);}
};
$('cpNext').onclick=()=>{
  if(!field()?.cellpose||contourDraft)return;
  applyContourNotes();
  const cells=field().cells.filter(c=>c.cls===1&&!c.excluded),at=cells.findIndex(c=>c.id===selected),next=cells[(at+1)%cells.length];if(!next)return;
  selected=next.id;$('focusOnly').checked=true;$('layerWBC').checked=true;
  const q=next.point||[(next.box[0]+next.box[2])/2,(next.box[1]+next.box[3])/2],r=canvas.getBoundingClientRect();view.scale=3;view.x=r.width/2-q[0]*view.scale;view.y=r.height/2-q[1]*view.scale;refresh();
};
$('cpCopy').onclick=()=>{
  const proposal=cpProposal();if(!proposal)return;
  if(cpDraft()){notice('Ya existe un borrador separado; se conserva.');return;}
  try{const draft=newCellposeDraft(field(),proposal.id,$('sessionReviewer').value);change(()=>{field().cellposeDrafts??={};field().cellposeDrafts[proposal.id]=draft;});$('cpEdit').checked=true;draw();}catch(e){notice(e.message,true);}
};
$('cpNotes').oninput=()=>{if(cpDraft()){cpDraft().notes=$('cpNotes').value;cpDraft().updatedAt=new Date().toISOString();setDirty();}};
for(const id of ['cpShow','cpEdit','cpHuman'])$(id).onchange=draw;

// Render both model geometry and corrections after the unchanged human drawing pass.
function drawCellposeLayers(){
  if(!image||!field())return;
  const source=field().cellpose,proposal=cpProposal(),draft=cpDraft();
  $('cpCopy').disabled=!proposal||!!draft;$('cpNext').disabled=!source;
  $('cpStatus').textContent=source?`${source.proposals.length} propuestas sin clase · ${selected||'selecciona célula'} · ${proposal?'instancia '+proposal.id:'sin máscara asociada'} · pendiente`:'Sin propuestas para este campo (solo 001 y 002).';
  if(document.activeElement!==$('cpNotes'))$('cpNotes').value=draft?.notes||'';
  if(!source||source.imageSha256!==field().sourceSha256)return;

  // Preserve all rings and holes rather than flattening complex masks to a box.
  const visible=$('focusOnly').checked?(proposal?[proposal]:[]):source.proposals;
  for(const p of visible){
    const edited=field().cellposeDrafts?.[p.id];
    for(const [rings,color]of [[p.rings,$('cpShow').checked?'#ffe348':null],[edited?.rings,'#ff59dc']]){
      if(!rings||!color)continue;
      ctx.strokeStyle=color;ctx.lineWidth=1.6/view.scale;ctx.globalAlpha=.95;
      for(const ring of rings){ctx.beginPath();ring.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.stroke();
        if(edited&&rings===edited.rings&&p.id===proposal?.id&&$('cpEdit').checked){ctx.fillStyle=color;for(const [x,y]of ring.points)ctx.fillRect(x-2/view.scale,y-2/view.scale,4/view.scale,4/view.scale);}
      }
    }
  }
  ctx.globalAlpha=1;
}

// Capture draft editing before the ordinary cell tools can move human geometry.
function cpVertex(q){const rings=cpDraft()?.rings||[];let best=null,distance=9/view.scale;for(let r=0;r<rings.length;r++)for(let v=0;v<rings[r].points.length;v++){const p=rings[r].points[v],d=Math.hypot(p[0]-q[0],p[1]-q[1]);if(d<distance){distance=d;best={r,v};}}return best;}
for(const type of ['pointerdown','pointermove','pointerup','pointercancel','dblclick','contextmenu'])canvas.addEventListener(type,e=>{
  if(!$('cpEdit').checked||!cpDraft()||!image)return;
  e.preventDefault();e.stopImmediatePropagation();
  const q=pointer(e),draft=cpDraft();
  if(type==='pointerdown'&&e.button===0){const vertex=cpVertex(q);if(vertex){checkpoint();cpDrag=vertex;canvas.setPointerCapture(e.pointerId);}}
  if(type==='pointermove'&&cpDrag){editCellposeVertex(draft,cpDrag.r,cpDrag.v,[clamp(q[0],0,field().width-.001),clamp(q[1],0,field().height-.001)],field().width,field().height);setDirty();draw();}
  if(type==='pointerup'||type==='pointercancel')cpDrag=null;
  if(type==='contextmenu'){const v=cpVertex(q);if(v&&draft.rings[v.r].points.length>3){checkpoint();draft.rings[v.r].points.splice(v.v,1);setDirty();draw();}}
  if(type==='dblclick'){
    // Insert at the closest segment, retaining the original ring hierarchy.
    let best=null,dist=12/view.scale;
    draft.rings.forEach((ring,r)=>ring.points.forEach((a,v)=>{const b=ring.points[(v+1)%ring.points.length],dx=b[0]-a[0],dy=b[1]-a[1],t=clamp(((q[0]-a[0])*dx+(q[1]-a[1])*dy)/(dx*dx+dy*dy||1),0,1),d=Math.hypot(q[0]-a[0]-t*dx,q[1]-a[1]-t*dy);if(d<dist){dist=d;best={r,v};}}));
    if(best){checkpoint();draft.rings[best.r].points.splice(best.v+1,0,q);setDirty();draw();}
  }
},true);

// Block destructive cell shortcuts while the separate model editor is active.
canvas.addEventListener('keydown',e=>{if($('cpEdit').checked&&['Delete','Backspace','v','V'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();}},true);
