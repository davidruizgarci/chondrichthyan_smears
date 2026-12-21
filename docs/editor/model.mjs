import {encodeRectangleROI,csv} from './imagej-codec.mjs?v=shortcuts-pan-v8';


// 1. Version the taxonomy so historical WBC never become granulocytes implicitly.
export const CLASSES=['RBC','Granulocyte','Lymphocyte','Thrombocyte','Other'];
export const LABELS=['RBC','Granulocito','Linfocito','Trombocito','Otros'];
export const label=c=>c.legacyClass==='WBC'&&c.cls===null?'WBC histórico · reclasificar':c.cls===null?'Sin clasificar':LABELS[c.cls];
export function upgrade(data){
  const next=structuredClone(data);
  if(next.schema==='smear-box-review/v1'){
    next.schema='smear-box-review/v2';next.classes=[...CLASSES];
    for(const f of next.images)for(const c of f.cells){
      c.doubtful??=false;c.doubtNote??='';
      if(c.cls===1){c.legacyClassification={cls:1,classConfirmed:c.classConfirmed,classReviewer:c.classReviewer};c.legacyClass='WBC';c.cls=null;c.classConfirmed=false;f.coverageReviewed=false;}
    }
  }
  for(const f of next.images){f.reviewStatus??='pending';f.reviewStatusBy??='';f.reviewStatusAt??=null;f.reviewStatusHistory??=[];for(const c of f.cells){c.nucleusVisibility??='unassessed';c.autoSuppressed??=false;}}
  // Preserve explicit prior exclusions while adopting active-by-default count inclusion.
  for(const f of next.images)for(const c of f.cells){
    if(c.nucleusVisibility==='incomplete'&&!c.deleted){c.deleted=true;c.deletionReason='cut_nucleus';c.deletedBy=c.nucleusReviewer||'';c.inclusionMigration='explicit prior nucleus exclusion';f.coverageReviewed=false;}
    // Unclear nuclear suggestions never create a reviewer doubt flag.
  }
  next.countInclusionPolicy='active-unless-excluded/v1';
  return validate(next);
}
export function validate(project){
  if(project.schema!=='smear-box-review/v2'||JSON.stringify(project.classes)!==JSON.stringify(CLASSES))throw Error('Formato o mapa de clases incompatible');
  const fields=new Set();
  for(const f of project.images){
    if(fields.has(f.id))throw Error('Imagen duplicada');fields.add(f.id);
    if(!['pending','final'].includes(f.reviewStatus??'pending')||typeof (f.reviewStatusBy??'')!=='string'||(f.reviewStatusAt!==undefined&&f.reviewStatusAt!==null&&typeof f.reviewStatusAt!=='string')||!Array.isArray(f.reviewStatusHistory??[]))throw Error('Estado de revisión de imagen incompatible');
    const ids=new Set();
    for(const c of f.cells){
      if(ids.has(c.id))throw Error('Identidad de célula duplicada');ids.add(c.id);
      if(![null,0,1,2,3,4].includes(c.cls)||typeof c.doubtful!=='boolean')throw Error('Clase o duda incompatible');
      if(c.nucleusVisibility!==undefined&&!['complete','incomplete','unassessed','unclear'].includes(c.nucleusVisibility))throw Error('Estado del núcleo incompatible');
      const b=c.box;
      if(!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||b[0]<0||b[1]<0||b[2]>f.width||b[3]>f.height||b[0]>=b[2]||b[1]>=b[3])throw Error('Caja fuera de límites: '+c.id);
    }
  }return project;
}

// 2. Classification, uncertainty, geometry and field coverage remain separate decisions.
export function assignClass(cell,cls,reviewer){
  if(![null,0,1,2,3,4].includes(cls))throw Error('Tipo celular incompatible');
  cell.cls=cls;cell.classConfirmed=cls!==null;cell.classReviewer=typeof reviewer==='string'?reviewer.trim():'';cell.updatedAt=new Date().toISOString();}
export function changeBox(cell,box){cell.box=[...box];cell.boxReviewed=false;cell.nucleusVisibility='unassessed';cell.updatedAt=new Date().toISOString();}
export function eligible(field){
  const cells=field.cells.filter(c=>!c.deleted&&!c.autoSuppressed);
  if(field.cells.some(c=>(!c.deleted&&c.autoSuppressed)||c.deletionReason==='cut_nucleus'||c.nucleusVisibility==='incomplete'))return false;
  return field.coverageReviewed===true&&cells.length>0&&cells.every(c=>c.cls!==null&&c.classConfirmed===true&&c.boxReviewed===true&&!c.doubtful);
}
export function counts(field){
  const detections=field.cells.filter(c=>!c.deleted&&!c.autoSuppressed);
  const active=detections.filter(c=>c.nucleusVisibility!=='incomplete'),result={};
  CLASSES.forEach((name,i)=>result[name]=active.filter(c=>c.cls===i).length);
  return {...result,excludedNucleus:field.cells.filter(c=>c.deletionReason==='cut_nucleus'||c.nucleusVisibility==='incomplete').length,suppressed:field.cells.filter(c=>!c.deleted&&c.autoSuppressed).length,unknown:active.filter(c=>c.cls===null).length,doubtful:active.filter(c=>c.doubtful).length,ratio:result.RBC?result.Granulocyte/result.RBC:null,total:active.length};
}

// 3. Export one complete labelled rectangle set per image; doubtful cells are retained but block training approval.
export function exportsFor(project,options={}){
  validate(project);const files=new Map(),rows=[],fields=[];
  files.set('YOLO/classes.txt',CLASSES.join('\n')+'\n');
  files.set('YOLO/taxonomy.json',JSON.stringify({schema:project.schema,classes:CLASSES},null,2));
  for(const f of project.images){
    const active=f.cells.filter(c=>!c.deleted&&!c.autoSuppressed&&c.nucleusVisibility!=='incomplete'),stats=counts(f),labels=[],all=[];
    for(const c of active){
      const [x1,y1,x2,y2]=c.box,name=c.cls===null?'SIN_CLASIFICAR':CLASSES[c.cls];
      const roiName=c.id.replace(/[^\w-]/g,'_')+'_'+name+(c.doubtful?'_DUDOSA':'')+'.roi';
      const rectangle=encodeRectangleROI(c.box);
      const colour=c.doubtful?0xffff1493:([0xff16d891,0xffff8b38,0xff000000,0xfffacc15,0xffeeeeee][c.cls]??0xff00e4ff);
      new DataView(rectangle.buffer).setUint32(40,colour);
      all.push([roiName,rectangle]);
      rows.push({specimen:project.specimen,reviewer:project.reviewer,image_id:f.id,cell_id:c.id,class:name,legacy_class:c.legacyClass||'',doubtful:c.doubtful,doubt_note:c.doubtNote||'',doubt_reviewer:c.doubtReviewer||'',x1,y1,x2,y2,box_reviewed:c.boxReviewed,class_confirmed:c.classConfirmed,nucleus_visibility:c.nucleusVisibility});
      if(c.cls!==null&&!c.doubtful)labels.push([c.cls,((x1+x2)/2/f.width).toFixed(8),((y1+y2)/2/f.height).toFixed(8),((x2-x1)/f.width).toFixed(8),((y2-y1)/f.height).toFixed(8)].join(' '));
    }
    // Embed the full review so one ZIP restores classes, doubts and provenance in the web editor.
    const review={schema:'imagej-roi-set-review/v1',sourceHumanJSONHash:options.sourceHumanJSONHash??null,project:{...structuredClone(project),images:[structuredClone(f)]}};
    const metadata=new TextEncoder().encode(JSON.stringify(review));
    files.set(`ROI/${f.id}_TODAS.zip`,roiZip([...all,['smear-review.json',metadata]]));
    if(labels.length)files.set(`YOLO/${eligible(f)?'Revisado':'Pendiente_NO_ENTRENAR'}/${f.id}.txt`,labels.join('\n')+'\n');
    files.set(`Recuentos/${f.id}_excluded_pending.json`,JSON.stringify(f.cells.filter(c=>c.deleted||c.autoSuppressed||c.nucleusVisibility==='incomplete'),null,2));
    fields.push({specimen:project.specimen,image_id:f.id,...stats,ratio_provisional:!eligible(f),coverage_reviewed:f.coverageReviewed,yolo_eligible:eligible(f),review_status:f.reviewStatus??'pending',review_status_by:f.reviewStatusBy||'',review_status_at:f.reviewStatusAt||''});
  }
  files.set('Recuentos/cells.csv',csv(rows,['specimen','reviewer','image_id','cell_id','class','legacy_class','doubtful','doubt_note','doubt_reviewer','x1','y1','x2','y2','box_reviewed','class_confirmed','nucleus_visibility']));
  files.set('Recuentos/fields.csv',csv(fields,['specimen','image_id',...CLASSES,'unknown','doubtful','excludedNucleus','suppressed','ratio','ratio_provisional','coverage_reviewed','yolo_eligible','review_status','review_status_by','review_status_at']));
  return files;
}

// 1. Package ImageJ ROI sets as standard uncompressed ZIP (no external dependency).
function roiZip(entries){
  const chunks=[],central=[];let offset=0;
  for(const [name,data] of entries){
    const n=new TextEncoder().encode(name);let crc=0xffffffff;
    for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;
    const header=new Uint8Array(30+n.length),v=new DataView(header.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);header.set(n,30);
    const c=new Uint8Array(46+n.length),w=new DataView(c.buffer);
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);c.set(n,46);
    chunks.push(header,data);central.push(c);offset+=header.length+data.length;
  }
  const length=central.reduce((n,c)=>n+c.length,0),end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,length,true);v.setUint32(16,offset,true);
  const out=new Uint8Array(offset+length+22);let at=0;
  for(const part of [...chunks,...central,end]){out.set(part,at);at+=part.length;}return out;
}

// 4. Explicit removal hides the box immediately while preserving the rejection reason for audit.
export function removeDetection(cell,field,reason,reviewer){
  cell.deleted=true;cell.deletedAt=new Date().toISOString();cell.deletedBy=reviewer.trim();cell.deletionReason=reason;
  if(reason==='cut_nucleus'){cell.nucleusVisibility='incomplete';cell.nucleusReviewer=reviewer.trim();}
  field.coverageReviewed=false;
}

// 4.1. Restore only explicit nuclear exclusions, retaining their previous decision.
export function restoreNucleus(cell,field,reviewer){
  if(cell.deleted&&cell.deletionReason!=='cut_nucleus')throw Error('Esta detección fue retirada por otro motivo');
  cell.nucleusHistory??=[];
  cell.nucleusHistory.push({visibility:cell.nucleusVisibility,deletionReason:cell.deletionReason,deleted:cell.deleted,deletedAt:cell.deletedAt,deletedBy:cell.deletedBy,reviewer:reviewer.trim(),restoredAt:new Date().toISOString()});

  // Keep the class and geometry; restoring a nucleus does not approve the box or field.
  cell.deleted=false;delete cell.deletionReason;delete cell.deletedAt;delete cell.deletedBy;
  cell.nucleusVisibility='complete';cell.nucleusReviewer=reviewer.trim();cell.updatedAt=new Date().toISOString();
  field.coverageReviewed=false;
}

// 5. Display filters never alter annotation data or full-image counts/exports.
export function matchesFilters(cell,filters={}){
  if(cell.deleted&&!(filters.showCutExcluded&&cell.deletionReason==='cut_nucleus'))return false;
  const category=filters.category??'all';
  if(category!=='all'&&!(category==='unknown'&&cell.cls===null)&&category!==cell.cls)return false;
  if(filters.onlyUnknown&&cell.cls!==null)return false;
  if(filters.onlyDoubtful&&!cell.doubtful)return false;
  if(filters.onlyNuclearCut&&!(cell.nucleusVisibility==='incomplete'||cell.deletionReason==='cut_nucleus'||(cell.nuclearSuggestion?.prediction==='suspected_cut'&&cell.nucleusVisibility!=='complete')))return false;
  if(filters.onlyPeripheral&&!cell.peripheralReview)return false;
  if(cell.autoSuppressed&&!filters.showSuppressed)return false;
  return true;
}

// 6. Reuse the standard ZIP writer for the optional portable review package.
export const zipFiles=roiZip;
