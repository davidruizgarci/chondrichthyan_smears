import {validate,exportsFor,upgrade,zipFiles} from './model.mjs?v=shortcuts-pan-v8';
import {digest} from './storage.mjs';
import {backupStamp} from './review-grid.mjs?v=shortcuts-pan-v8';

// 1. Match the selected photo by bytes; retain one field and all provenance.
export async function importAnnotations(files,current,sha){
  const json=files.filter(f=>f.name.toLowerCase().endsWith('.json'));
  if(json.length){
    if(files.length!==1)throw Error('Selecciona un JSON o varios ROI, sin mezclarlos');
    const source=upgrade(JSON.parse(await json[0].text()));
    const matches=source.images.filter(f=>f.sourceSha256===sha);
    if(matches.length!==1)throw Error('El JSON no identifica de forma única esta fotografía');
    const f=structuredClone(matches[0]),photo=current.images[0];
    if(f.width!==photo.width||f.height!==photo.height)throw Error('Dimensiones incompatibles');
    f.file=photo.file;
    return validate({...structuredClone(source),images:[f],parentAnnotation:{name:json[0].name,sha256:await digest(new Uint8Array(await json[0].arrayBuffer()))}});
  }

  // ROI sets carry geometry, not the complete review record; import without inferred approval.
  const next=structuredClone(current),f=next.images[0];
  f.cells=[];f.coverageReviewed=false;f.processingComplete=false;
  const roiFiles=[];let reviewSet=null,reviewFile=null;
  for(const file of files){
    if(file.name.toLowerCase().endsWith('.zip')){
      const set=await readROISet(file);roiFiles.push(...set);
      if(set.reviewMetadata){if(files.length!==1)throw Error('Abre el conjunto completo sin mezclarlo con otros archivos');reviewSet=set.reviewMetadata;reviewFile=file;}
    }
    else if(file.name.toLowerCase().endsWith('.roi'))roiFiles.push(file);
    else throw Error('Selecciona un JSON, ROI rectangulares o conjuntos ZIP de ImageJ');
  }
  if(!roiFiles.length&&!reviewSet)throw Error('El archivo no contiene ROI rectangulares');
  const seen=new Map();
  for(const file of roiFiles){
    const raw=await file.arrayBuffer(),v=new DataView(raw);
    if(raw.byteLength<64||v.getUint32(0)!==0x496f7574||v.getUint8(6)!==1)throw Error('Solo ROI rectangulares ImageJ: '+file.name);
    let box=[v.getUint16(10),v.getUint16(8),v.getUint16(14),v.getUint16(12)];
    if(v.getUint16(50)&128){const x=v.getFloat32(18),y=v.getFloat32(22);box=[x,y,x+v.getFloat32(26),y+v.getFloat32(30)];}
    const name=file.name.split('/').at(-1);
    const named=name.match(/^(.+)_(RBC|Granulocyte|Lymphocyte|Thrombocyte|Other|SIN_CLASIFICAR)(_DUDOSA)?\.roi$/i);
    const id=named?named[1]:'ROI_'+String(f.cells.length+1).padStart(4,'0');
    if(seen.has(id)){
      if(JSON.stringify(seen.get(id))!==JSON.stringify(box))throw Error('Dos versiones distintas del mismo ROI: '+id);
      continue;
    }
    seen.set(id,box);
    f.cells.push({id,box,cls:null,classConfirmed:false,boxReviewed:false,nucleusVisibility:'unassessed',autoSuppressed:false,doubtful:false,doubtNote:'',deleted:false,source:{method:'ImageJ rectangle/set import; geometry only; image association supplied by user',name:file.name,classHintNotConfirmed:named?.[2]||null,doubtHintNotConfirmed:!!named?.[3],sha256:await digest(new Uint8Array(raw))}});
  }
  if(reviewSet){
    if(reviewSet.schema!=='imagej-roi-set-review/v1')throw Error('Metadatos del conjunto ROI incompatibles');
    const restored=await importAnnotations([new File([JSON.stringify(reviewSet.project)],'smear-review.json')],current,sha);
    const active=restored.images[0].cells.filter(c=>!c.deleted&&!c.autoSuppressed&&c.nucleusVisibility!=='incomplete');
    if(active.length!==f.cells.length)throw Error('Los ROI y sus metadatos no contienen las mismas células');
    for(const c of active){const found=f.cells.find(r=>r.id===c.id);if(!found||found.box.some((v,i)=>Math.abs(v-c.box[i])>.001))throw Error('Geometría del ROI distinta de sus metadatos: '+c.id);}
    restored.roiSetImport={restoredMetadata:true,roiCount:active.length,source:reviewFile.name};
    restored.parentAnnotation={name:reviewFile.name,sha256:reviewSet.sourceHumanJSONHash||await digest(new Uint8Array(await reviewFile.arrayBuffer())),archiveSha256:await digest(new Uint8Array(await reviewFile.arrayBuffer()))};
    return validate(restored);
  }
  next.geometryOnlyImport={roiCount:f.cells.length,reviewStatesRestored:false,note:'ROI sets do not preserve full JSON review metadata'};
  return validate(next);
}

// 2. Give every save a unique identity without altering review decisions.
export function makeRevision(project){
  const next=validate(structuredClone(project));
  next.savedAt=new Date().toISOString();next.revisionId=crypto.randomUUID();
  const stem=next.images[0].id.replace(/[^\w-]/g,'_');
  return {name:stem+'_revision_'+next.savedAt.replace(/[:.]/g,'-')+'_'+next.revisionId+'.json',project:next};
}

// 3. Create a fresh export directory, never acquire a source file for writing.
export async function exportNewFolder(root,revision){
  const name=revision.name.replace(/\.json$/,'');
  try{await root.getDirectoryHandle(name);throw Error('El destino ya existe; genera otra revisión');}catch(e){if(e.name!=='NotFoundError')throw e;}
  const dir=await root.getDirectoryHandle(name,{create:true});
  const files=exportsFor(revision.project);
  files.set(revision.name,JSON.stringify(revision.project,null,2));
  files.set('LEEME.txt','JSON: revisión completa para reabrir con la misma foto. ROI: rectángulos y centros derivados. YOLO/Pendiente no es entrenamiento aprobado. Sin clases no se generan etiquetas YOLO. Guardar no valida nada. Fotografías nunca incluidas ni modificadas.');
  for(const [path,data] of files){
    const parts=path.split('/');
    if(parts.some(p=>!p||p==='..'||p==='.'||/[\\:]/.test(p)))throw Error('Nombre de exportación inseguro');
    let parent=dir;
    for(const part of parts.slice(0,-1))parent=await parent.getDirectoryHandle(part,{create:true});
    const handle=await parent.getFileHandle(parts.at(-1),{create:true}),writer=await handle.createWritable();
    await writer.write(data);await writer.close();
    const expected=typeof data==='string'?new TextEncoder().encode(data):data;
    if(await digest(new Uint8Array(await(await handle.getFile()).arrayBuffer()))!==await digest(expected))throw Error('Verificación de escritura fallida: '+path);
  }
  return name;
}

// 4. Publish one photo into a chosen root, preserving every prior generated file first.
export async function saveOrganized(root,revision,expectedHash,mode='all'){
  const trees={all:['JSON','ROI','YOLO','Recuentos'],json:['JSON'],roi:['ROI'],yolo:['YOLO']}[mode];
  if(!trees)throw Error('Formato de guardado no compatible');
  const {fileHandle,bytes}=await import('./storage.mjs');
  const id=revision.project.images[0].id,sha=revision.project.images[0].sourceSha256;
  if(root.name!=='RevisionWeb'||!/^[-\w]+$/.test(id))throw Error('Selecciona RevisionWeb y una foto válida.');
  const jsonPath='JSON/HumanReviewed/'+id+'/Anotaciones.json',lock='JSON/HumanReviewed/'+id+'/GuardadoPendiente.json';
  const read=async p=>{try{return await bytes(root,p);}catch(e){if(e.name==='NotFoundError')return null;throw e;}};
  if(await read(lock))throw Error('Hay un guardado incompleto para esta foto. Conserva el JSON de rescate y revisa GuardadoPendiente.json antes de continuar.');
  const current=await read(jsonPath),currentHash=current?await digest(current):null;
  if(current){const disk=JSON.parse(new TextDecoder().decode(current));if(!disk.images?.some(f=>f.id===id&&f.sourceSha256===sha))throw Error('La revisión existente pertenece a otra foto.');}
  if(expectedHash!==undefined&&expectedHash!==currentHash)throw Object.assign(Error('Otra sesión cambió la revisión desde el último guardado.'),{code:'REVISION_CONFLICT'});
  const write=async(p,data)=>{
    if(!/^(ROI|YOLO|Recuentos|JSON)\/HumanReviewed\//.test(p)||/\.(jpe?g|png|tiff?|webp)$/i.test(p))throw Error('Destino no autorizado');
    const payload=typeof data==='string'?new TextEncoder().encode(data):data;
    for(let n=0;;n++){let writer;try{writer=await(await fileHandle(root,p,true)).createWritable();await writer.write(payload);await writer.close();if(await digest(await bytes(root,p))!==await digest(payload))throw Error('Verificación fallida: '+p);return;}
      catch(e){if(writer)try{await writer.abort();}catch{}if(n>=2||!['InvalidStateError','NotReadableError','NotFoundError','UnknownError'].includes(e.name))throw e;await new Promise(r=>setTimeout(r,200*(n+1)));}}
  };
  const managed=(tree,relative)=>{const name=relative.split('/').at(-1);if(name==='manifest.json')return true;if(tree==='JSON')return name==='Anotaciones.json';if(tree==='ROI')return /\.(zip|roi)$/i.test(name)||name==='smear-review.json';if(tree==='YOLO')return /\.txt$/i.test(name)||name==='taxonomy.json';return ['cells.csv','fields.csv'].includes(name)||name.endsWith('_excluded_pending.json');};
  const collect=async()=>{const result=new Map();
    const walk=async(dir,tree,relative='')=>{for await(const [name,item] of dir.entries()){
      if(name.startsWith('VersionAnterior_')||name==='VersionPrevia'||name==='GuardadoPendiente.json')continue;
      const rel=relative+name;if(item.kind==='directory')await walk(item,tree,rel+'/');
      else if(managed(tree,rel))result.set(tree+'/HumanReviewed/'+id+'/'+rel,{tree,relative:rel,data:new Uint8Array(await(await item.getFile()).arrayBuffer())});
    }};
    for(const tree of trees){let d=root;try{for(const part of [tree,'HumanReviewed',id])d=await d.getDirectoryHandle(part);}catch(e){if(e.name==='NotFoundError')continue;throw e;}await walk(d,tree);}
    return result;
  };
  const previous=await collect(),stamp=backupStamp(new Date());let version=stamp;
  for(let n=2;;n++){let exists=false;for(const tree of trees){let d=root;try{for(const part of [tree,'HumanReviewed',id,version])d=await d.getDirectoryHandle(part);exists=true;break;}catch(e){if(e.name!=='NotFoundError')throw e;}}if(!exists)break;version=stamp+'_'+String(n).padStart(2,'0');}
  const backups={};
  for(const [path,item] of previous){const base=item.tree+'/HumanReviewed/'+id+'/'+version+'/';backups[item.tree]=base;await write(base+item.relative,item.data);}
  // Verify the live files again after archiving, before replacing them.
  const latest=await collect();if(latest.size!==previous.size)throw Error('Los archivos cambiaron durante el archivado. No se ha sustituido nada.');
  for(const [path,item] of previous)if(!latest.has(path)||await digest(latest.get(path).data)!==await digest(item.data))throw Error('Los archivos cambiaron durante el archivado. No se ha sustituido nada.');
  const automaticPath='JSON/Automatic/'+id+'/Anotaciones.json',automatic=await read(automaticPath);
  revision.project.annotationStage='HumanReviewed';
  if(current){const disk=JSON.parse(new TextDecoder().decode(current));if(disk.automaticDraft)revision.project.automaticDraft=disk.automaticDraft;}
  if(!revision.project.automaticDraft&&automatic){const baseline=JSON.parse(new TextDecoder().decode(automatic));if(baseline.images[0].sourceSha256!==sha)throw Error('El borrador automático pertenece a otra foto');revision.project.automaticDraft={path:automaticPath,sha256:await digest(automatic),revisionId:baseline.revisionId||null};}
  const latestJSON=await read(jsonPath);if((latestJSON?await digest(latestJSON):null)!==currentHash)throw Object.assign(Error('La revisión cambió durante el archivado.'),{code:'REVISION_CONFLICT'});
  if(await read(lock))throw Error('Otra sesión está guardando esta foto.');
  await write(lock,JSON.stringify({backups,startedAt:new Date().toISOString()}));
  const written=new Set(),files=exportsFor(revision.project,{sourceHumanJSONHash:currentHash});
  for(const [p,data] of files){const tree=p.split('/')[0];if(!trees.includes(tree))continue;let rel=p.slice(tree.length+1);if(tree==='ROI')rel=rel.replace(id+'_','');const target=tree+'/HumanReviewed/'+id+'/'+rel;await write(target,data);written.add(target);}
  const annotationHash=await digest(new TextEncoder().encode(JSON.stringify({images:revision.project.images,reviewer:revision.project.reviewer})));
  let resultHash=currentHash;
  if(trees.includes('JSON')){const json=JSON.stringify(revision.project,null,2);await write(jsonPath,json);written.add(jsonPath);resultHash=await digest(new TextEncoder().encode(json));}
  for(const tree of trees){const path=tree+'/HumanReviewed/'+id+'/manifest.json';await write(path,JSON.stringify({revisionId:revision.project.revisionId,format:tree,annotationHash,jsonPath:trees.includes('JSON')?jsonPath:null,previous:backups[tree]||null,photoSha256:sha},null,2));written.add(path);}
  // Retire obsolete active files only after all replacements and archives are verified.
  for(const path of previous.keys())if(!written.has(path)){const parts=path.split('/'),name=parts.pop();let d=root;for(const part of parts)d=await d.getDirectoryHandle(part);try{await d.removeEntry(name);}catch(e){if(e.name!=='NotFoundError')throw e;}}
  const parts=lock.split('/'),name=parts.pop();let d=root;for(const part of parts)d=await d.getDirectoryHandle(part);await d.removeEntry(name);
  return {project:revision.project,sha256:resultHash,jsonPath,savedJSON:trees.includes('JSON'),formats:trees,annotationHash,backup:Object.keys(backups).length?version:null,backups};
}
// 5. Continue the human revision when present; otherwise start from the preserved automatic draft.
export async function preferredRevision(root,current,sha){
  const {bytes}=await import('./storage.mjs');
  const id=current.images[0].id;
  if(!/^[-\w]+$/.test(id))throw Error('Identificador inseguro');
  for(const branch of ['HumanReviewed','Automatic']){
    const file=`JSON/${branch}/${id}/Anotaciones.json`;
    try{
      const raw=await bytes(root,file);
      const project=await importAnnotations([new File([raw],'Anotaciones.json')],current,sha);
      return {project,branch,path:file};
    }catch(e){if(e.name!=='NotFoundError')throw e;}
  }
  throw Error('No hay revisión humana ni borrador automático para esta foto en el destino elegido.');
}

// 6. Read standard ImageJ ZIP sets (stored or deflated) without extracting to disk or installing dependencies.
export async function readROISet(file){
  if(file.size>32*1024*1024)throw Error('El conjunto ROI supera 32 MB');
  const raw=new Uint8Array(await file.arrayBuffer()),v=new DataView(raw.buffer);
  let end=-1;
  for(let at=raw.length-22;at>=Math.max(0,raw.length-65557);at--)if(v.getUint32(at,true)===0x06054b50&&at+22+v.getUint16(at+20,true)===raw.length){end=at;break;}
  if(end<0)throw Error('ZIP incompleto o incompatible');
  if(v.getUint16(end+4,true)||v.getUint16(end+6,true))throw Error('ZIP dividido no compatible');
  const count=v.getUint16(end+10,true),length=v.getUint32(end+12,true),start=v.getUint32(end+16,true);
  if(count>20000||start+length>end)throw Error('Directorio ZIP incompatible');
  let at=start,total=0;const files=[];
  for(let n=0;n<count;n++){
    if(at+46>start+length||v.getUint32(at,true)!==0x02014b50)throw Error('Entrada ZIP dañada');
    const flags=v.getUint16(at+8,true),method=v.getUint16(at+10,true),crc=v.getUint32(at+16,true),compressed=v.getUint32(at+20,true),size=v.getUint32(at+24,true);
    const nameLength=v.getUint16(at+28,true),extra=v.getUint16(at+30,true),comment=v.getUint16(at+32,true),offset=v.getUint32(at+42,true);
    if(at+46+nameLength+extra+comment>start+length)throw Error('Nombre ZIP truncado');
    const name=new TextDecoder().decode(raw.subarray(at+46,at+46+nameLength));at+=46+nameLength+extra+comment;
    const isReview=name==='smear-review.json';
    if(!name.toLowerCase().endsWith('.roi')&&!isReview)continue;
    if(name.startsWith('/')||name.includes('\\')||name.split('/').some(p=>p==='..'||p==='.')||flags&1)throw Error('Ruta o cifrado ZIP no permitido');
    if(offset+30>start||v.getUint32(offset,true)!==0x04034b50)throw Error('Cabecera ROI dañada');
    const localNameLength=v.getUint16(offset+26,true);
    const begin=offset+30+localNameLength+v.getUint16(offset+28,true);
    if(v.getUint16(offset+8,true)!==method||new TextDecoder().decode(raw.subarray(offset+30,offset+30+localNameLength))!==name)throw Error('Cabeceras ZIP incoherentes');
    total+=size;
    if(size>4*1024*1024||total>32*1024*1024||begin+compressed>start)throw Error('Tamaño ROI no permitido');
    let data=raw.slice(begin,begin+compressed);
    if(method===8){
      const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks=[];let expanded=0;
      try{while(true){const {value,done}=await reader.read();if(done)break;expanded+=value.length;if(expanded>size)throw Error('Tamaño descomprimido incompatible');chunks.push(value);}}
      finally{await reader.cancel();}
      data=new Uint8Array(expanded);let pos=0;for(const chunk of chunks){data.set(chunk,pos);pos+=chunk.length;}
    }else if(method!==0)throw Error('Compresión ZIP no compatible');
    if(data.length!==size)throw Error('ROI truncado');
    let checksum=0xffffffff;
    for(const byte of data){checksum^=byte;for(let i=0;i<8;i++)checksum=(checksum>>>1)^((checksum&1)?0xedb88320:0);}
    if(((checksum^0xffffffff)>>>0)!==crc)throw Error('El ZIP no supera la comprobación CRC: '+name);
    if(isReview){if(files.reviewMetadata)throw Error('Metadatos duplicados en el conjunto ROI');files.reviewMetadata=JSON.parse(new TextDecoder().decode(data));}
    else files.push(new File([data],name));
  }
  return files;
}

// 7. Build an optional portable package from one snapshot without writing local data or images.
export async function reviewBundle(revision){
  const project=structuredClone(revision.project);project.annotationStage='HumanReviewed';
  const id=project.images[0].id;
  if(!/^[-\w]+$/.test(id))throw Error('Identificador inseguro');
  const contents=[];
  for(const [p,data]of exportsFor(project)){
    const tree=p.split('/')[0];if(!['ROI','YOLO'].includes(tree))continue;
    const name=tree==='ROI'?`ROI/HumanReviewed/${id}/`+p.slice(4).replace(id+'_',''):`YOLO/HumanReviewed/${id}/`+p.slice(5);
    contents.push([name,typeof data==='string'?new TextEncoder().encode(data):data]);
  }
  contents.push([`JSON/HumanReviewed/${id}/Anotaciones.json`,new TextEncoder().encode(JSON.stringify(project,null,2))]);
  const manifest={revisionId:project.revisionId,photoSha256:project.images[0].sourceSha256,includesPhotographs:false,automaticApprovals:false,files:await Promise.all(contents.map(async([path,data])=>({path,sha256:await digest(data)})))};
  contents.push(['manifest.json',new TextEncoder().encode(JSON.stringify(manifest,null,2))]);
  return {name:revision.name.replace(/\.json$/,'.zip'),bytes:zipFiles(contents)};
}
