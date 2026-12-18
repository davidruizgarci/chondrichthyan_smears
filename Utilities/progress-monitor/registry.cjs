// 1. Keep the job registry private to the local project; never publish its paths.
const fs=require('node:fs'),path=require('node:path');
const registryPath=root=>path.join(root,'00_Documentation/CONTINUIDAD/monitor_jobs.json');
function relativeFile(root,name){
 if(typeof name!=='string'||path.isAbsolute(name)||name.split(/[\\/]/).includes('..'))throw Error('Use a project-relative path');
 const full=path.resolve(root,name);if(!full.startsWith(path.resolve(root)+path.sep))throw Error('Path outside project');
 return full;
}
function readRegistry(root){const p=registryPath(root);if(!fs.existsSync(p))return {schema:'smear-progress-registry/v1',activeId:null,jobs:[]};const r=JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));if(r.schema!=='smear-progress-registry/v1'||!Array.isArray(r.jobs))throw Error('Unsupported registry');return r;}
function register(root,job){
 if(job.kind!==undefined&&!['comparison','annotations'].includes(job.kind))throw Error('Invalid job kind');
 if(!/^[A-Za-z0-9_-]+$/.test(job.id)||!/^\w+$/.test(job.specimen))throw Error('Invalid job identity');
 for(const name of ['state','progress','publication','outputs'])relativeFile(root,job[name]);
 for(const name of ['state','progress','outputs'])if(!fs.existsSync(relativeFile(root,job[name])))throw Error('Missing '+name);
 const r=readRegistry(root),existing=r.jobs.find(x=>x.id===job.id);
 if(existing&&JSON.stringify(existing)!==JSON.stringify(job))throw Error('Job identity already registered with different paths');
 if(!existing)r.jobs.push(job);r.activeId=job.id;
 const target=registryPath(root);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target+'.tmp',JSON.stringify(r,null,2));fs.renameSync(target+'.tmp',target);return r;
}
module.exports={registryPath,relativeFile,readRegistry,register};
