// 1. Reuse an existing compatible service, or start one hidden local process.
const path=require('node:path'),fs=require('node:fs'),{spawn}=require('node:child_process');
(async()=>{
 const at=process.argv.indexOf('--root'),root=path.resolve(at>=0?process.argv[at+1]:path.join(__dirname,'../../../..'));
 try{const response=await fetch('http://127.0.0.1:8770/api/status',{signal:AbortSignal.timeout(1500)});if((await response.json()).schema==='smear-progress/v1'){console.log('Monitor already running');return;}}catch{}
 const child=spawn(process.execPath,[path.join(__dirname,'server.cjs'),'--root',root],{detached:true,windowsHide:true,stdio:'ignore'});child.unref();
 fs.writeFileSync(path.join(root,'00_Documentation/CONTINUIDAD/monitor_pid.txt'),String(child.pid));console.log('Monitor started: '+child.pid);
})().catch(e=>{console.error(e.message);process.exitCode=1;});
