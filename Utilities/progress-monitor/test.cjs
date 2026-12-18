// 1. Check arbitrary batch sizes and the HTTP boundary using temporary fixture files only.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),http=require('node:http'),assert=require('node:assert/strict');
const {register}=require('./registry.cjs'),{createMonitor}=require('./server.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'smear-monitor-'));
const write=(name,value)=>{const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof value==='string'?value:JSON.stringify(value));};
const job={id:'fixture_two',specimen:'TEST_1_2',state:'job/state.json',progress:'job/progress.json',publication:'job/publication.json',outputs:'exports'};
write(job.state,{status:'inference_running'});write(job.progress,{images_complete:1,images_total:2,tiles_complete:3,tiles_total:8,current_image:'TEST_1_2_001'});write('exports/output.txt','fixture');register(root,job);
const m=createMonitor(root);assert.equal(m.payload().jobs[0].ready,false);
write(job.state,{status:'completed'});const sha=crypto.createHash('sha256').update('fixture').digest('hex');write(job.publication,{status:'published',summary:[{},{}],outputs:[{path:'output.txt',sha256:sha}]});assert.equal(m.payload().jobs[0].ready,true);
write('exports/output.txt','changed');assert.equal(m.payload().jobs[0].ready,false);
write(job.state,{status:'failed'});assert.match(m.payload().jobs[0].error,/detenido/);
assert.throws(()=>register(root,{...job,id:'escape',state:'../secret'}),/relative/);
assert.ok(!JSON.stringify(m.payload()).includes(root));assert.ok(!JSON.stringify(m.payload()).includes('output.txt'));
function request(port,method,url,headers={}){return new Promise((resolve,reject)=>{const q=http.request({hostname:'127.0.0.1',port,path:url,method,headers:{Host:'127.0.0.1:8770',...headers}},r=>{let body='';r.on('data',d=>body+=d);r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body}));});q.on('error',reject);q.end();});}
(async()=>{await new Promise(r=>m.server.listen(0,'127.0.0.1',r));const port=m.server.address().port;
const cors=await request(port,'OPTIONS','/api/status',{Origin:'https://davidruizgarci.github.io','Access-Control-Request-Method':'GET','Access-Control-Request-Private-Network':'true'});assert.equal(cors.status,204);assert.equal(cors.headers['access-control-allow-origin'],'https://davidruizgarci.github.io');assert.equal(cors.headers['access-control-allow-private-network'],'true');
assert.equal((await request(port,'GET','/api/status',{Origin:'https://unrelated.example'})).status,403);assert.equal((await request(port,'GET','/api/status',{Host:'unrelated.example'})).status,403);assert.equal((await request(port,'GET','/private.json')).status,404);assert.equal((await request(port,'POST','/api/status')).status,405);assert.equal(JSON.parse((await request(port,'GET','/api/status')).body).schema,'smear-progress/v1');
await new Promise(r=>m.server.close(r));console.log('PASS: variable image count, ready after export SHA verification, tampering/failed, safe registry, no paths/data, exact CORS/PNA, denied foreign origin/host, no arbitrary reads or writes; fixture '+root);
})().catch(e=>{console.error(e);m.server.close();process.exitCode=1;});
