// 1. Restrict application writes to annotations and their derived, versioned exports.
export function safeParts(path){
  const parts=path.split('/');
  if(parts.some(p=>!p||p==='.'||p==='..'||/[\\:]/.test(p)))throw Error('Ruta no permitida');
  return parts;
}
export async function fileHandle(root,path,create=false){
  const parts=safeParts(path),name=parts.pop();
  let dir=root;
  for(const p of parts)dir=await dir.getDirectoryHandle(p,{create});
  return dir.getFileHandle(name,{create});
}
export async function bytes(root,path){return new Uint8Array(await(await fileHandle(root,path)).getFile().then(f=>f.arrayBuffer()));}
export async function digest(data){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');}

export async function write(root,path,data){
  // Images and immutable proposal sources can never be written by the web editor.
  if(!/^(Anotaciones\.json|GuardadoPendiente\.json|ROI\/|YOLO\/|Recuentos\/|VersionPrevia\/)/.test(path)||/\.(jpe?g|png|tiff?|webp)$/i.test(path))throw Error('La web no puede escribir imágenes ni fuentes');
  const payload=typeof data==='string'?new TextEncoder().encode(data):data;
  for(let attempt=0;attempt<3;attempt++){
    let writer;
    try{
      // Reacquire fresh handles on every attempt to avoid stale cloud-file snapshots.
      writer=await(await fileHandle(root,path,true)).createWritable();
      await writer.write(payload);
      await writer.close();
      if(await digest(await bytes(root,path))!==await digest(payload))throw Error('No coincide el archivo guardado: '+path);
      return;
    }catch(error){
      if(writer)try{await writer.abort();}catch{}
      if(attempt===2||!['InvalidStateError','NotReadableError'].includes(error.name))throw error;
    }
  }
}

// 2. Read only the active annotation files, never photographs or source proposals.
async function collect(root,prefix=''){
  const result=new Map();
  for await(const [name,handle] of root.entries()){
    const path=prefix+name;
    if(handle.kind==='directory'){
      for(const [key,value] of await collect(handle,path+'/'))result.set(key,value);
    }else result.set(path,new Uint8Array(await(await handle.getFile()).arrayBuffer()));
  }
  return result;
}

export async function saveRevision(root,project,expectedHash,exports){
  // Refuse a concurrent batch import or unfinished browser transaction before writing.
  try{await root.getFileHandle('GuardadoPendiente.json');throw Error('Hay una actualización en curso o un guardado incompleto. Mantén tu trabajo abierto.');}catch(e){if(e.name!=='NotFoundError')throw e;}
  const previous=await bytes(root,'Anotaciones.json');
  if(await digest(previous)!==expectedHash)throw Error('Otra sesión cambió las anotaciones. Guarda tu trabajo antes de resolver el conflicto; no se ha sustituido nada.');
  const version=new Date().toISOString().replace(/[:.]/g,'-')+'_'+crypto.randomUUID().slice(0,6);
  const backup='VersionPrevia/'+version+'/';
  const oldFiles=new Map([['Anotaciones.json',previous]]);
  for(const name of ['ROI','YOLO','Recuentos']){
    try{for(const [p,b] of await collect(await root.getDirectoryHandle(name),name+'/'))oldFiles.set(p,b);}catch(e){if(e.name!=='NotFoundError')throw e;}
  }

  // Verify a complete historical copy before replacing any active annotation artifact.
  for(const [p,b] of oldFiles)await write(root,backup+p,b);
  await write(root,backup+'manifest.json',JSON.stringify({createdAt:new Date().toISOString(),files:await Promise.all([...oldFiles].map(async([path,b])=>({path,sha256:await digest(b)})))},null,2));
  await write(root,'GuardadoPendiente.json',JSON.stringify({backup,startedAt:new Date().toISOString()}));

  // Retire only generated annotation directories after their previous bytes are verified.
  for(const name of ['ROI','YOLO','Recuentos']){
    try{await root.removeEntry(name,{recursive:true});}catch(e){if(e.name!=='NotFoundError')throw e;}
  }
  for(const [p,data] of exports)await write(root,p,data);
  const snapshot=structuredClone(project);
  snapshot.savedAt=new Date().toISOString();
  snapshot.history=[...(snapshot.history||[]),{action:'save_annotations',reviewer:project.reviewer,at:snapshot.savedAt,previous:backup}];
  const text=JSON.stringify(snapshot,null,2);
  await write(root,'Anotaciones.json',text);
  await root.removeEntry('GuardadoPendiente.json');
  return {project:snapshot,sha256:await digest(new TextEncoder().encode(text)),backup};
}
