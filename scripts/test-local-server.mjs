import assert from 'node:assert/strict';
import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const setup=spawnSync(process.execPath,['scripts/setup-local.mjs'],{cwd:root,stdio:'inherit',windowsHide:true});
if(setup.status!==0)process.exit(setup.status??1);
const reservation=createServer();await new Promise((resolve,reject)=>{reservation.once('error',reject);reservation.listen(0,'127.0.0.1',resolve)});
const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const origin=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['scripts/run-framework.mjs','dev','--port',String(port)],{cwd:root,stdio:['ignore','pipe','pipe'],windowsHide:true});
let logs='';const capture=chunk=>{logs=(logs+chunk.toString()).slice(-10000)};server.stdout.on('data',capture);server.stderr.on('data',capture);
try{
 const deadline=Date.now()+120000;let ready=false;
 while(Date.now()<deadline){if(server.exitCode!==null)throw new Error('Local server exited before startup.\n'+logs);try{const response=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(3000)});if(response.ok){ready=true;break}}catch{}await sleep(500)}
 assert(ready,'Local server did not become healthy.\n'+logs);
 const read=async()=>{const response=await fetch(origin+'/api/radar');const body=await response.text();assert.equal(response.status,200,body);return JSON.parse(body)};
 const before=await read();assert(before.signedIn&&before.localMode,'Local workspace should open without signup');
 const post=async(action,value)=>fetch(origin+'/api/radar',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action,value})});
 const changed={...before.preferences,budget:555};let response=await post('preferences',changed);assert.equal(response.status,200);assert.equal((await read()).preferences.budget,555);
 response=await post('bookmark',{id:'sample-LIS'});assert.equal(response.status,404);
 response=await post('preferences',before.preferences);assert.equal(response.status,200);
 response=await fetch(origin+'/api/monitor',{method:'POST'});assert.equal(response.status,404);
 response=await fetch(origin+'/');assert.equal(response.status,200);
 console.log('PASS: clean local startup, automatic database setup, account-free workspace and saved preferences. No live Google requests made.');
}catch(error){console.error(logs);throw error}
finally{
 if(server.exitCode===null){
  if(process.platform==='win32'){try{execFileSync('taskkill',['/PID',String(server.pid),'/T','/F'],{stdio:'ignore',windowsHide:true})}catch{server.kill()}}
  else server.kill('SIGTERM');
 }
}
