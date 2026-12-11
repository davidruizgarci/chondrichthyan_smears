// 1. Shared annotation model: one identity per cell, independent of geometry.
export const SCHEMA='blood-smear-editor/v1';
export const CLASS_NAMES=['RBC','WBC'];
export const copy=value=>structuredClone(value);
export function safePath(path){if(typeof path!=='string'||!path||path.startsWith('/')||path.includes('\\')||path.split('/').some(s=>s==='..'||s==='.'||!s)||path.includes(':'))throw Error('Ruta de archivo no permitida');return path;}
export function fromLegacy(data){
  if(data.schema===SCHEMA){validate(data);const migrated=copy(data);for(const f of migrated.images){for(const c of f.cells){c.boxReviewed??=false;c.boxOrigin??='unknown';}if(f.cells.some(c=>!c.excluded&&c.box&&!c.boxReviewed))f.reviewed=false;}return migrated;}
  if(data.reviewer!=='Pablo'||!data.images)throw Error('Este piloto requiere el contexto identificado de Pablo o un proyecto exportado por el editor.');
  const project={schema:SCHEMA,specimen:'SPD_51_78',reviewer:'Pablo',revision:0,orientation:'EXIF-applied; coordinates in displayed image pixels',images:Object.entries(data.images).map(([id,f])=>({id,file:`images/${id}.jpg`,width:f.width,height:f.height,rbcComplete:true,wbcComplete:true,reviewed:false,cells:f.boxes.map(c=>({id:c.id,cls:c.cls,point:c.point?copy(c.point):null,box:c.box?copy(c.box):null,boxReviewed:false,boxOrigin:'fixed_size_legacy',excluded:false,flags:copy(c.flags||[])}))})),history:[]};validate(project);return project;
}
export function validate(project){
  if(project.schema!==SCHEMA||!Array.isArray(project.images)||!project.images.length)throw Error('Proyecto no compatible o sin imágenes');
  if(!/^[A-Z]{3}_\d+_\d+$/.test(project.specimen)||typeof project.reviewer!=='string'||!project.reviewer.trim())throw Error('Falta individuo o revisor');
  const fields=new Set();
  for(const f of project.images){
    if(fields.has(f.id)||!f.id.startsWith(project.specimen+'_')||!/^\w+$/.test(f.id))throw Error('Campo duplicado o identidad inconsistente');fields.add(f.id);safePath(f.file);
    if(!Number.isInteger(f.width)||!Number.isInteger(f.height)||f.width<1||f.height<1||f.width>30000||f.height>30000)throw Error('Dimensiones no compatibles');
    if(typeof f.rbcComplete!=='boolean'||typeof f.wbcComplete!=='boolean'||typeof f.reviewed!=='boolean'||!Array.isArray(f.cells))throw Error('Falta estado explícito del campo');
    const ids=new Set();
    for(const c of f.cells){
      if(typeof c.id!=='string'||!/^[-\w]+$/.test(c.id)||ids.has(c.id))throw Error('Identificador de célula no válido o duplicado');ids.add(c.id);
      if(![0,1].includes(c.cls)||typeof c.excluded!=='boolean')throw Error('Clase o exclusión no válidas');
      if(c.boxReviewed!==undefined&&typeof c.boxReviewed!=='boolean')throw Error('Estado de revisión de caja no válido');
      if(!c.point&&!c.box)throw Error('Célula sin geometría');
      if(c.point&&(!Array.isArray(c.point)||c.point.length!==2||!c.point.every(Number.isFinite)||c.point[0]<0||c.point[1]<0||c.point[0]>=f.width||c.point[1]>=f.height))throw Error('Punto fuera de imagen');
      if(c.box&&(!Array.isArray(c.box)||c.box.length!==4||!c.box.every(Number.isFinite)||c.box[0]<0||c.box[1]<0||c.box[2]>f.width||c.box[3]>f.height||c.box[2]<=c.box[0]||c.box[3]<=c.box[1]))throw Error('Caja no válida o fuera de imagen');
      if(c.manualContour){validateContour(c.manualContour.points,f.width,f.height);if(typeof c.manualContour.reviewed!=='boolean'||typeof c.manualContour.classConfirmed!=='boolean'||typeof c.manualContour.reviewer!=='string'||!['pending','complete','partial','unclear'].includes(c.manualContour.visibility))throw Error('Metadatos del contorno incompletos');if(f.sourceSha256&&c.manualContour.sourceSha256&&f.sourceSha256!==c.manualContour.sourceSha256)throw Error('Contorno de otra imagen');}
    }
  }return project;
}
export function counts(field,method='cells'){
  if(!['cells','points','boxes'].includes(method))throw Error('Método no válido');
  const cells=field.cells.filter(c=>!c.excluded&&(method==='cells'||(method==='points'?c.point:c.box)));
  const RBC=cells.filter(c=>c.cls===0).length,WBC=cells.filter(c=>c.cls===1).length;
  const missingGeometry=field.cells.filter(c=>!c.excluded&&(method==='boxes'?!c.box:method==='points'?!c.point:false)).length;
  const complete=field.rbcComplete&&field.wbcComplete&&missingGeometry===0;
  return {RBC,WBC,missingGeometry,complete,ratio:complete&&RBC>0?WBC/RBC:null,per10000:complete&&RBC>0?10000*WBC/RBC:null};
}
export function totals(project,method='cells'){
  const fields=project.images.map(f=>counts(f,method));const RBC=fields.reduce((s,f)=>s+f.RBC,0),WBC=fields.reduce((s,f)=>s+f.WBC,0),complete=fields.every(f=>f.complete);
  return {RBC,WBC,complete,ratio:complete&&RBC>0?WBC/RBC:null,per10000:complete&&RBC>0?10000*WBC/RBC:null};
}
export function center(cell){return cell.point||[(cell.box[0]+cell.box[2])/2,(cell.box[1]+cell.box[3])/2];}

// 2. ImageJ multipoint IO preserves subpixel coordinates; boxes can derive centres.
// Format follows ImageJ RoiEncoder v228, including the header2 and float arrays.
export function encodePointROI(points){
  const n=points.length;if(!n)return null;if(n>65535)throw Error('Demasiados puntos para este exportador');
  const bytes=new Uint8Array(128+12*n),v=new DataView(bytes.buffer);bytes.set([73,111,117,116]);v.setUint16(4,228);v.setUint8(6,10);v.setUint16(16,n);v.setUint16(50,128);v.setUint32(60,64+12*n);
  const left=Math.floor(Math.min(...points.map(p=>p[0]))),top=Math.floor(Math.min(...points.map(p=>p[1])));
  v.setUint16(8,top);v.setUint16(10,left);v.setUint16(12,Math.ceil(Math.max(...points.map(p=>p[1])))+1);v.setUint16(14,Math.ceil(Math.max(...points.map(p=>p[0])))+1);
  points.forEach(([x,y],i)=>{v.setUint16(64+2*i,Math.round(x)-left);v.setUint16(64+2*n+2*i,Math.round(y)-top);v.setFloat32(64+4*n+4*i,x);v.setFloat32(64+8*n+4*i,y);});return bytes;
}
export function decodePointROI(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);if(bytes.length<64||String.fromCharCode(...bytes.slice(0,4))!=='Iout'||v.getUint8(6)!==10)throw Error('ROI no multipunto');
  const n=v.getUint16(16),sub=(v.getUint16(50)&128)&&v.getUint16(4)>=222;
  if(bytes.length<64+(sub?12:4)*n)throw Error('ROI truncado');
  return Array.from({length:n},(_,i)=>sub?[v.getFloat32(64+4*n+4*i),v.getFloat32(64+8*n+4*i)]:[v.getUint16(10)+v.getUint16(64+2*i),v.getUint16(8)+v.getUint16(64+2*n+2*i)]);
}
export function encodeRectangleROI(box){
  const b=new Uint8Array(128),v=new DataView(b.buffer);b.set([73,111,117,116]);v.setUint16(4,228);v.setUint8(6,1);v.setUint16(8,Math.floor(box[1]));v.setUint16(10,Math.floor(box[0]));v.setUint16(12,Math.ceil(box[3]));v.setUint16(14,Math.ceil(box[2]));v.setFloat32(18,box[0]);v.setFloat32(22,box[1]);v.setFloat32(26,box[2]-box[0]);v.setFloat32(30,box[3]-box[1]);v.setUint16(50,128);v.setUint32(60,64);return b;
}
export function yolo(field){return field.cells.filter(c=>!c.excluded&&c.box).map(c=>{const [x1,y1,x2,y2]=c.box;return [c.cls,((x1+x2)/2/field.width).toFixed(8),((y1+y2)/2/field.height).toFixed(8),((x2-x1)/field.width).toFixed(8),((y2-y1)/field.height).toFixed(8)].join(' ');}).join('\n')+'\n';}
export function csv(rows,headers){return '\uFEFF'+[headers,...rows.map(r=>headers.map(k=>r[k]??''))].map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');}

// 3. Exports share the cell identities used by all three counting methods.
export function exportsFor(project,{rectangles=false}={}){
  validate(project);const out=new Map(),cells=[],fields=[];
  for(const f of project.images){
    const active=f.cells.filter(c=>!c.excluded),boxStats=counts(f,'boxes'),pointStats=counts(f,'points'),cellStats=counts(f,'cells');
    const boundariesReviewed=active.every(c=>c.box&&c.boxReviewed===true);
    const yoloEligible=boxStats.complete&&boundariesReviewed&&f.reviewed&&!f.cells.some(c=>c.excluded)&&active.length>0;
    fields.push({specimen:project.specimen,reviewer:project.reviewer,edited_by:project.editedBy||'',image_id:f.id,width:f.width,height:f.height,rbc_complete:f.rbcComplete,wbc_complete:f.wbcComplete,reviewed:f.reviewed,box_boundaries_reviewed:boundariesReviewed,yolo_eligible:yoloEligible,RBC_cells:cellStats.RBC,WBC_cells:cellStats.WBC,RBC_boxes:boxStats.RBC,WBC_boxes:boxStats.WBC,RBC_points:pointStats.RBC,WBC_points:pointStats.WBC,ratio_boxes:boxStats.ratio,ratio_cells:cellStats.ratio});
    for(const c of f.cells)cells.push({specimen:project.specimen,reviewer:project.reviewer,edited_by:project.editedBy||'',image_id:f.id,cell_id:c.id,class:CLASS_NAMES[c.cls],x:c.point?.[0],y:c.point?.[1],x1:c.box?.[0],y1:c.box?.[1],x2:c.box?.[2],y2:c.box?.[3],excluded:c.excluded,box_reviewed:c.boxReviewed===true,box_origin:c.boxOrigin||'unknown',roi_point_source:c.point?'manual_point':'box_center_derived',flags:(c.flags||[]).join(';')});
    for(const cls of [0,1]){
      const points=active.filter(c=>c.cls===cls).map(center),roi=encodePointROI(points);if(roi)out.set(`ROI_points/${f.id}_${CLASS_NAMES[cls]}_REVISADO.roi`,roi);
    }
    if(rectangles)for(const c of active.filter(c=>c.box))out.set(`ROI_boxes/${f.id}_${CLASS_NAMES[c.cls]}_${c.id.replace(/[^\w-]/g,'_')}.roi`,encodeRectangleROI(c.box));
    // Incomplete/unreviewed labels remain clearly provisional, never a train split.
    out.set(`YOLO_provisional/${f.id}.txt`,yolo(f));
  }
  out.set('human_contours.json',JSON.stringify(humanContoursFor(project),null,2));
  for(const f of project.images){
    const marked=f.cells.filter(c=>!c.excluded&&c.manualContour);
    for(const c of marked){const bytes=encodePointROI(c.manualContour.points);bytes[6]=0;out.set(`ROI_contours/${f.id}_${c.id}_${c.manualContour.reviewed?'REVIEWED':'DRAFT'}.roi`,bytes);}
    if(marked.length){
      const complete=f.reviewed&&f.rbcComplete&&f.wbcComplete&&!f.cells.some(c=>c.excluded)&&f.cells.every(c=>c.manualContour?.reviewed&&c.manualContour.classConfirmed&&c.manualContour.visibility==='complete');
      const folder=complete?'YOLO_seg_reviewed':'YOLO_seg_partial_NOT_FOR_TRAINING';
      out.set(`${folder}/${f.id}.txt`,marked.map(c=>[c.cls,...c.manualContour.points.flatMap(([x,y])=>[(x/f.width).toFixed(8),(y/f.height).toFixed(8)])]).map(row=>row.join(' ')).join('\n')+'\n');
    }
  }
  out.set('boundary_proposals.json',JSON.stringify({schema:'blood-smear-boundaries/v1',images:project.images.map(f=>({image_id:f.id,sourceSha256:f.sourceSha256,cells:f.cells.filter(c=>c.boundaryProposal||c.boundaryHistory).map(c=>({cell_id:c.id,proposal:c.boundaryProposal,history:c.boundaryHistory,box:c.box,boxReviewed:c.boxReviewed}))}))},null,2));
  out.set('cells.csv',csv(cells,['specimen','reviewer','edited_by','image_id','cell_id','class','x','y','x1','y1','x2','y2','excluded','box_reviewed','box_origin','roi_point_source','flags']));
  out.set('fields.csv',csv(fields,['specimen','reviewer','edited_by','image_id','width','height','rbc_complete','wbc_complete','reviewed','box_boundaries_reviewed','yolo_eligible','RBC_cells','WBC_cells','RBC_boxes','WBC_boxes','RBC_points','WBC_points','ratio_boxes','ratio_cells']));
  out.set('YOLO_provisional/classes.txt','RBC\nWBC\n');
  out.set('README.txt','Revision local de frotis. project.json es la anotacion editable; cells.csv y fields.csv son entradas de R.\nROI_points contiene puntos manuales o centros derivados de cajas, sin doble conteo. Una clase con cero celulas no genera un ROI vacio: fields.csv conserva el cero y la cobertura.\nROI_boxes contiene un rectangulo ImageJ por celula. YOLO_provisional no es un dataset validado; consultar yolo_eligible y la revision del campo.\nLas imagenes se copian sin recodificar. Los hashes estan en project.json. No combinar versiones de revision como muestras independientes.\n');
  return out;
}


// 4. Human polygon geometry is separate from algorithm proposals and review of boxes.
export function validateContour(points,width,height){
  // Require a simple non-degenerate polygon entirely inside the displayed image.
  if(!Array.isArray(points)||points.length<3||points.length>500)throw Error('El contorno necesita entre 3 y 500 vertices');
  if(points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[1]<0||p[0]>=width||p[1]>=height))throw Error('Vertice fuera de la imagen');
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const on=(a,b,p)=>Math.abs(cross(a,b,p))<1e-8&&p[0]>=Math.min(a[0],b[0])&&p[0]<=Math.max(a[0],b[0])&&p[1]>=Math.min(a[1],b[1])&&p[1]<=Math.max(a[1],b[1]);
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];if(Math.hypot(a[0]-b[0],a[1]-b[1])<.01)throw Error('Vertices consecutivos repetidos');
    // Reject crossing or touching non-adjacent edges, including bow-tie polygons.
    for(let j=i+1;j<points.length;j++){
      if(j===i+1||i===0&&j===points.length-1)continue;
      const c=points[j],d=points[(j+1)%points.length],u=cross(a,b,c),v=cross(a,b,d),w=cross(c,d,a),z=cross(c,d,b);
      if(u*v<0&&w*z<0||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))throw Error('El contorno se cruza o se toca a si mismo');
    }
  }
  const area=Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0))/2;
  if(area<4)throw Error('Contorno sin area suficiente');return points;
}
export function contourBox(points){return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];}
export function setHumanContour(cell,points,field,{reviewer,notes=''}={}){
  // Preserve previous geometry and proposal provenance before deriving a new box.
  validateContour(points,field.width,field.height);if(!reviewer?.trim())throw Error('Indica el revisor del contorno');
  cell.contourHistory=[...(cell.contourHistory||[]),{time:new Date().toISOString(),manualContour:copy(cell.manualContour||null),box:copy(cell.box||null),boxOrigin:cell.boxOrigin,boxReviewed:cell.boxReviewed}];
  cell.manualContour={points:copy(points),reviewer:reviewer.trim(),notes,reviewed:false,classConfirmed:false,createdAt:new Date().toISOString(),sourceSha256:field.sourceSha256||null,source:'human_polygon',visibility:cell.boundaryReview?.visibility||'pending'};
  cell.box=contourBox(points);cell.boxOrigin='human_contour_bounds';cell.boxReviewed=false;field.reviewed=false;
}
export function humanContoursFor(project){
  // A subset is development annotation, never a complete negative-labelled training field.
  return {schema:'blood-smear-human-contours/v1',specimen:project.specimen,sourceReviewer:project.reviewer,editedBy:project.editedBy||'',partialAnnotations:true,images:project.images.filter(f=>f.cells.some(c=>c.manualContour||c.boundaryReview)).map(f=>({image_id:f.id,file:f.file,width:f.width,height:f.height,sourceSha256:f.sourceSha256,cells:f.cells.filter(c=>c.manualContour||c.boundaryReview).map(c=>({cell_id:c.id,cls:c.cls,excluded:c.excluded,box:c.box,boxReviewed:c.boxReviewed,manualContour:c.manualContour||null,boundaryReview:c.boundaryReview||null,contourHistory:c.contourHistory||[],algorithmProposal:c.boundaryProposal||null}))}))};
}

