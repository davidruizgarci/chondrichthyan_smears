// 1. Register an already prepared batch. This command never starts inference.
const path=require('node:path'),{register}=require('./registry.cjs');
const args={};for(let i=2;i<process.argv.length;i+=2)args[process.argv[i].replace(/^--/,'')]=process.argv[i+1];
const root=path.resolve(args.root||path.join(__dirname,'../../../..'));
const job=Object.fromEntries(['id','specimen','state','progress','publication','outputs','kind'].map(k=>[k,args[k]]));
try{register(root,job);console.log('Registered '+job.id);}catch(e){console.error(e.message);process.exitCode=1;}
