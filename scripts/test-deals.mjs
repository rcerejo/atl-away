import assert from 'node:assert/strict';
import {build} from 'esbuild';
await build({entryPoints:['lib/deals.ts','lib/monitor.ts','lib/google-flights.ts','lib/http.ts'],bundle:true,platform:'node',format:'esm',outdir:'.sites-runtime/tests',plugins:[{name:'test-env',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'cloudflare:workers',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const env = globalThis.__testEnv ?? {}',loader:'js'}));}}]});
const {defaults,matches,discount,searchSlots,sampleDeals,preferenceSchema}=await import('../.sites-runtime/tests/deals.js');
globalThis.__testEnv={};
const {normalizeResult,directSlot}=await import('../.sites-runtime/tests/monitor.js');
const d=sampleDeals()[0];
assert.equal(matches(d,defaults),true,'exceptional sample qualifies');
assert.equal(matches({...d,price:751},defaults),false,'budget enforced');
assert.equal(matches({...d,price:604,typicalLow:1000},defaults),false,'39.6% must not round into 40% threshold');
assert.equal(matches({...d,price:600,typicalLow:1000},defaults),true,'exact 40% qualifies');
assert.equal(matches({...d,typicalLow:null},defaults),false,'missing benchmark never qualifies');
assert.equal(discount({...d,price:900,typicalLow:720}),0,'above-typical price cannot report positive savings');
assert.equal(matches(d,{...defaults,stops:'nonstop'}),false,'nonstop preference enforced');
assert.equal(matches(d,{...defaults,region:'Asia'}),false,'region enforced');
assert.equal(matches(d,{...defaults,destinations:['JFK']}),false,'specific airport enforced');
assert.equal(preferenceSchema.safeParse({...defaults,minNights:10,maxNights:3}).success,false,'trip-length bounds checked');
const slots=searchSlots({...defaults,destinations:['LIS'],months:['2027-01'],minNights:4,maxNights:8},new Date('2026-10-28T00:00:00Z'));
assert.equal(slots.length,9);assert(slots.every(s=>s.destination==='LIS'&&s.depart.startsWith('2027-01')));
assert.equal(searchSlots({...defaults,months:['2020-01']}).length,0,'past dates excluded');
const fixture={price_insights:{typical_price_range:[500,900],price_history:[[1700000000,700],['invalid',600]]},best_flights:[{price:275,flights:[{airline:'Delta'},{airline:'Air France'}],total_duration:600,extensions:['Carry-on for a fee']}]};
const normalized=normalizeResult(fixture,{destination:'LIS',depart:'2027-01-08',returnDate:'2027-01-15'},defaults);
assert.equal(normalized[0].price,275);assert.equal(normalized[0].source,'serpapi');assert.equal(normalized[0].stops,1);assert.equal(normalized[0].history.length,1);assert.equal(discount(normalized[0]),45);
const invalid=normalizeResult({...fixture,price_insights:{typical_price_range:[500,100]}},{destination:'LIS',depart:'2027-01-08',returnDate:'2027-01-15'},defaults);
assert.equal(invalid[0].typicalLow,null);assert.equal(matches(invalid[0],defaults),false,'reversed typical range cannot qualify');
console.log('PASS: scoring boundaries, missing/invalid benchmarks, filters, dates, preference validation and provider normalization.');

const {readFile}=await import('node:fs/promises');
const {parseGoogleFlights,googleFlightURL}=await import('../.sites-runtime/tests/google-flights.js');
const captured=JSON.parse(await readFile(new URL('../fixtures/google-flight-capture.json',import.meta.url),'utf8'));
const capturePage=(data,currency='USD')=>`<button aria-label="Currency ${currency}"></button><script>AF_initDataCallback({key: 'ds:1', hash: '1', data:${JSON.stringify(data)}, sideChannel: {}});</script>`;
const slot={destination:'LIS',depart:'2026-11-30',returnDate:'2026-12-07'};
const direct=parseGoogleFlights(capturePage(captured),slot,{...defaults,stops:'any'});
assert(direct.length>0);assert.equal(direct[0].price,767);assert.equal(direct[0].typicalLow,590);assert.equal(direct[0].typicalHigh,1050);assert.equal(direct[0].source,'google-direct');
assert.equal(direct[0].history[0][0],1787976000,'history timestamps convert milliseconds to seconds');
assert.throws(()=>parseGoogleFlights(capturePage(captured,'EUR'),slot,defaults),/USD/,'wrong currency rejected');
assert.throws(()=>parseGoogleFlights(capturePage(captured),{...slot,destination:'CDG'},defaults),/validated/,'wrong route rejected');
assert.throws(()=>parseGoogleFlights('<button aria-label="Currency USD"></button>',slot,defaults),/withheld/,'changed layout fails closed');
const invalidCapture=structuredClone(captured);invalidCapture[5][5]=[null,100];
const unrated=parseGoogleFlights(capturePage(invalidCapture),slot,{...defaults,stops:'any'});
assert.equal(unrated[0].typicalLow,null);assert.equal(matches(unrated[0],defaults),false);
const deepLink=new URL(googleFlightURL(slot,defaults));assert(deepLink.searchParams.has('tfs'));assert.equal(deepLink.searchParams.get('curr'),'USD');
console.log('PASS: captured real Google response, route/date and currency validation, benchmark validation, history timestamps and structured booking links.');

const {freshDeals,storedPreferences}=await import('../.sites-runtime/tests/deals.js');
assert.equal('alerts' in preferenceSchema.parse({...defaults,alerts:true,frequency:'daily'}),false,'legacy notification settings are discarded');
assert.equal(preferenceSchema.safeParse({...defaults,destinations:['ATL']}).success,false,'origin cannot be a destination');
assert.deepEqual(storedPreferences('{broken'),defaults,'corrupt saved preferences recover safely');
const broad=searchSlots(defaults,new Date('2026-11-02T12:00:00Z'));
assert.equal(new Set(broad.map(s=>[s.destination,s.depart,s.returnDate].join('|'))).size,broad.length,'rotation covers each combination once');
assert(new Set(broad.slice(0,4).map(s=>s.depart.slice(0,7))).size>1,'first batch covers more than one month');
const exact={...defaults,destinations:['LIS'],region:'Asia'};
assert(searchSlots(exact).every(s=>s.destination==='LIS'),'explicit airports override region');
assert.equal(matches(d,exact),true,'explicit airport override applies to deal qualification too');
const live={...d,source:'google-direct'};
assert.equal(freshDeals([live]).length,1);
assert.equal(freshDeals([{...live,checkedAt:new Date(Date.now()-25*3600000).toISOString()}]).length,0,'stale active fares expire');
assert.equal(freshDeals([d]).length,0,'sample data never enters live feed');
assert.deepEqual(parseGoogleFlights(capturePage(captured),slot,{...defaults,stops:'nonstop'}),[],'legitimate zero-filter matches are not parser failures');
const {limitedText}=await import('../.sites-runtime/tests/http.js');
await assert.rejects(limitedText(new Response('0123456789').body,5),/supported size/,'streamed response size is bounded');
class CacheDB{
 rows=new Map();
 prepare(sql){const db=this;return {bind(...params){return {
  async first(){
   if(sql.startsWith('SELECT payload,expires_at'))return db.rows.get(params[0])??null;
   if(sql.startsWith('SELECT fetch_after')){const row=db.rows.get(params[0]);return row?{fetch_after:row.fetch_after}:null;}
   if(sql.startsWith('UPDATE source_cache SET fetch_after')){const [until,key,now]=params,row=db.rows.get(key);if(row.fetch_after>=now)return null;row.fetch_after=until;return {key};}
   throw new Error('Unexpected query '+sql);
  },
  async run(){
   if(sql.startsWith('INSERT INTO source_cache (key)')){if(!db.rows.has(params[0]))db.rows.set(params[0],{payload:'[]',expires_at:0,fetch_after:0,checked_at:0,last_error:null});return;}
   if(sql.startsWith('INSERT INTO source_cache (key,fetch_after')){const [key,until,at,code]=params;db.rows.set(key,{payload:'[]',expires_at:0,fetch_after:until,checked_at:at,last_error:code});return;}
   if(sql.startsWith('UPDATE source_cache SET payload')){const [payload,expires,at,key]=params;Object.assign(db.rows.get(key),{payload,expires_at:expires,checked_at:at,last_error:null});return;}
   if(sql.startsWith('UPDATE source_cache SET checked_at')){const [at,code,key]=params;Object.assign(db.rows.get(key),{checked_at:at,last_error:code});return;}
   throw new Error('Unexpected mutation '+sql);
  }
 }}}}
}
const originalFetch=globalThis.fetch,db=new CacheDB();globalThis.__testEnv.DB=db;let requests=0;
try{
 globalThis.fetch=async()=>{requests++;return {ok:true,status:200,url:googleFlightURL(slot),headers:new Headers(),body:new Response(capturePage(captured)).body};};
 const first=await directSlot(slot,{...defaults,stops:'any'}),second=await directSlot(slot,{...defaults,stops:'any'});
 assert.equal(first.cached,false);assert.equal(second.cached,true);assert.equal(requests,1,'second search is served from cache');
 assert.equal(first.deals[0].checkedAt,second.deals[0].checkedAt,'cache preserves original retrieval time');
 globalThis.fetch=async()=>{requests++;return {ok:false,status:429};};
 const blocked={...slot,destination:'CDG'};
 await assert.rejects(directSlot(blocked,defaults),e=>e.code==='SOURCE_BLOCKED');
 const count=requests;
 await assert.rejects(directSlot({...slot,destination:'JFK'},defaults),e=>e.code==='SOURCE_BLOCKED');
 assert.equal(requests,count,'global circuit avoids repeated requests after Google rate-limits');
}finally{globalThis.fetch=originalFetch;delete globalThis.__testEnv.DB;}
console.log('PASS: no notification preferences, unique date rotation, explicit airport overrides, stale/sample exclusion, bounded input, cache timestamps and Google circuit breaker.');
