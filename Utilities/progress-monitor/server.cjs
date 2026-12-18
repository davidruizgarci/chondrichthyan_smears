// 1. Serve aggregate progress only. No HTTP endpoint can read arbitrary files or write data.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readRegistry,relativeFile}=require('./registry.cjs');
function createMonitor(root){
 const cache=new Map(),read=name=>JSON.parse(fs.readFileSync(relativeFile(root,name),'utf8').replace(/^\uFEFF/,''));
 function snapshot(job){
  try{
   const state=read(job.state),p=read(job.progress),stages=['inference_running','associating_manual_labels','verifying_and_publishing','completed','failed'];
   const stage=stages.includes(state.status)?state.status:'preparing';
   const number=n=>Number.isFinite(n)&&n>=0?n:0;
   const last=Math.max(fs.statSync(relativeFile(root,job.progress)).mtimeMs,fs.statSync(relativeFile(root,job.state)).mtimeMs);
   const r={id:job.id,specimen:job.specimen,kind:job.kind==='comparison'?'comparison':'annotations',stage,ready:false,imagesComplete:number(p.images_complete),imagesTotal:number(p.images_total),tilesComplete:number(p.tiles_complete),tilesTotal:number(p.tiles_total),currentImage:typeof p.current_image==='string'&&/^\w+$/.test(p.current_image)?p.current_image:null,lastProgressAt:new Date(last).toISOString(),stale:Date.now()-last>180000};
   // 1.1. A ready label requires a completed pipeline and verified exports for all fields.
   if(stage==='completed'){
    const pub=read(job.publication);if(pub.status!=='published'||!r.imagesTotal||pub.summary?.length!==r.imagesTotal||!pub.outputs?.length)throw Error('Incomplete manifest');
    const base=relativeFile(root,job.outputs),entries=pub.outputs.map(e=>{
     if(!/^[a-f0-9]{64}$/.test(e.sha256)||typeof e.path!=='string'||e.path.split(/[\\/]/).includes('..')||path.isAbsolute(e.path))throw Error('Invalid manifest entry');
     const file=path.resolve(base,e.path);if(!file.startsWith(base+path.sep))throw Error('Export outside branch');
     const stat=fs.statSync(file);return {file,sha256:e.sha256,size:stat.size,mtime:stat.mtimeMs};
    });
    const signature=JSON.stringify(entries);let verified=cache.get(job.id);
    if(verified?.signature!==signature){verified={signature,ready:entries.every(e=>crypto.createHash('sha256').update(fs.readFileSync(e.file)).digest('hex')===e.sha256)};cache.set(job.id,verified);}
    r.ready=verified.ready;r.stale=false;r.exportedFiles=entries.length;if(!r.ready)r.error='Una exportación no coincide con el manifiesto.';
   }
   if(stage==='failed')r.error='El lote se ha detenido. Sus resultados parciales se conservan.';
   return r;
  }catch{return {id:job.id,specimen:job.specimen,stage:'unavailable',ready:false,error:'No se puede verificar este lote; comprueba el registro local.'};}
 }
 function payload(){const r=readRegistry(root);return {schema:'smear-progress/v1',activeId:r.activeId,checkedAt:new Date().toISOString(),jobs:r.jobs.map(snapshot)};}
 const server=http.createServer((req,res)=>{
  const host=req.headers.host,origin=req.headers.origin;
  const origins=new Set(['https://davidruizgarci.github.io','http://127.0.0.1:8770','http://localhost:8770']);
  if(!['127.0.0.1:8770','localhost:8770'].includes(host)||(origin&&!origins.has(origin))){res.writeHead(403);res.end();return;}
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Vary','Origin');
  if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Methods','GET, OPTIONS');res.setHeader('Access-Control-Allow-Private-Network','true');}
  const url=new URL(req.url,'http://127.0.0.1:8770');
  if(req.method==='OPTIONS'&&url.pathname==='/api/status'){res.writeHead(204);res.end();return;}
  if(req.method!=='GET'){res.writeHead(405);res.end();return;}
  if(['/api/status','/status'].includes(url.pathname)){
   res.setHeader('Content-Type','application/json; charset=utf-8');try{res.end(JSON.stringify(payload()));}catch{res.writeHead(503);res.end(JSON.stringify({schema:'smear-progress/v1',jobs:[],error:'Registro local no disponible.'}));}return;
  }
  const allowed={'/':'index.html','/monitor.js':'monitor.js','/style.css':'style.css'};
  if(!Object.hasOwn(allowed,url.pathname)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',url.pathname.endsWith('.js')?'text/javascript; charset=utf-8':url.pathname.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8');
  res.end(fs.readFileSync(path.resolve(__dirname,'../../docs/progress',allowed[url.pathname])));
 });return {server,payload,snapshot};
}
if(require.main===module){const at=process.argv.indexOf('--root'),root=path.resolve(at>=0?process.argv[at+1]:path.join(__dirname,'../../../..'));createMonitor(root).server.listen(8770,'127.0.0.1',()=>console.log('Monitor local: http://127.0.0.1:8770/'));}
module.exports={createMonitor};
