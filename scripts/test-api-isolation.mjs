import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir} from 'node:fs/promises';
import {build} from 'esbuild';
const sqlite=new DatabaseSync(':memory:');
for(const name of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())sqlite.exec(await readFile('drizzle/'+name,'utf8'));
class D1{
 prepare(sql){return {bind(...values){const statement=sqlite.prepare(sql);return {
  async first(){return statement.get(...values)??null},async all(){return {results:statement.all(...values)}},async run(){const changes=statement.run(...values);return {success:true,meta:{changes:Number(changes.changes)}}}
 }},async first(){return sqlite.prepare(sql).get()??null}}}
 async batch(statements){const out=[];for(const statement of statements)out.push(await statement.run());return out}
}
globalThis.__qaEnv={DB:new D1()};globalThis.__qaUser=null;
await build({entryPoints:['app/api/radar/route.ts'],outfile:'.sites-runtime/api-route.mjs',bundle:true,platform:'node',format:'esm',plugins:[{name:'qa-bindings',setup(b){
 b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'qa'}));
 b.onResolve({filter:/chatgpt-auth$/},()=>({path:'auth',namespace:'qa'}));
 b.onLoad({filter:/.*/,namespace:'qa'},args=>({contents:args.path==='env'?'export const env=globalThis.__qaEnv':'export const getChatGPTUser=async()=>globalThis.__qaUser',loader:'js'}));
}}]});
const {GET,POST}=await import('../.sites-runtime/api-route.mjs');
const {defaults,sampleDeals}=await import('../.sites-runtime/tests/deals.js');
const userA={userId:'qa-a',email:'a@sites.test',fullName:'QA A'},userB={userId:'qa-b',email:'b@sites.test',fullName:'QA B'};
const origin='https://qa.example';
const post=(action,value,extra={})=>POST(new Request(origin+'/api/radar',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...extra},body:JSON.stringify({action,value})}));
let response=await GET();assert.equal((await response.json()).signedIn,false);
response=await post('scan');assert.equal(response.status,401);
globalThis.__qaUser=userA;response=await GET();assert.equal((await response.json()).signedIn,true);
response=await post('preferences',{...defaults,budget:515,alerts:true});assert.equal(response.status,200);const changed=await response.json();assert.equal('alerts' in changed.preferences,false);
response=await GET();assert.equal((await response.json()).preferences.budget,515);
response=await post('preferences',{...defaults,destinations:['ATL']});assert.equal(response.status,400);
response=await post('preferences',defaults,{Origin:'https://other.example'});assert.equal(response.status,403);
response=await POST(new Request(origin+'/api/radar',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'preferences',value:'x'.repeat(31000)})}));assert.equal(response.status,413);
response=await post('bookmark',{id:'sample-LIS'});assert.equal(response.status,404,'sample fares cannot be saved as live');
const deal={...sampleDeals()[0],id:'qa-live-LIS',source:'google-direct'};
sqlite.prepare('INSERT INTO scans(user_id,payload,checked_at) VALUES (?,?,?)').run(userA.userId,JSON.stringify({deals:[deal],coverage:{checked:1}}),new Date().toISOString());
response=await post('bookmark',{id:deal.id});assert.equal(response.status,200);assert.equal((await response.json()).saved,true);
response=await GET();assert.equal((await response.json()).saved.length,1,'bookmark persisted');
globalThis.__qaUser=userB;response=await GET();let other=await response.json();assert.equal(other.saved.length,0);assert.equal(other.lastScan,null);assert.equal(other.preferences.budget,defaults.budget);
response=await post('bookmark',{id:deal.id});assert.equal(response.status,404,'other account cannot save a private scan result');
globalThis.__qaUser=userA;
response=await post('bookmark',{id:deal.id});assert.equal((await response.json()).saved,false,'owner can remove own bookmark');
const old={...deal,checkedAt:new Date(Date.now()-25*3600000).toISOString()};sqlite.prepare('UPDATE scans SET payload=? WHERE user_id=?').run(JSON.stringify({deals:[old]}),userA.userId);
response=await GET();assert.equal((await response.json()).lastScan.deals.length,0,'expired active prices are hidden');
response=await post('bookmark',{id:deal.id});assert.equal(response.status,404,'expired prices cannot become new bookmarks');
sqlite.prepare('UPDATE scans SET payload=? WHERE user_id=?').run(JSON.stringify({deals:[deal]}),userA.userId);
for(let i=0;i<100;i++)sqlite.prepare('INSERT INTO bookmarks(id,user_id,deal,created_at) VALUES(?,?,?,?)').run('saved-'+i,userA.userId,JSON.stringify({...deal,id:'saved-'+i}),new Date().toISOString());
response=await post('bookmark',{id:deal.id});assert.equal(response.status,409,'bookmark capacity is enforced atomically');
sqlite.close();
console.log('PASS: real SQLite API persistence, two-account isolation, expired fare handling, sample rejection, request-size limits, origin checks and bookmark capacity.');
