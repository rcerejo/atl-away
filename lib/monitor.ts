import {env} from 'cloudflare:workers';
import {defaults,preferenceSchema,searchSlots,flightLink,freshDeals,storedPreferences,type Deal,type Preferences,type ScanResult,type SearchCheck} from './deals';
import {requestGoogleFlights} from './google-flights';
import {AppError,sourceError} from './errors';
type Profile={user_id:string;email:string;preferences:string;cursor:number};
const CACHE_MS=6*3600000;
export function database(){if(!env.DB)throw new AppError('DATABASE_UNAVAILABLE','Your account is temporarily unavailable. Please retry.',503);return env.DB;}
export function connections(){return {flights:true,source:env.SERPAPI_KEY?'serpapi':'google-direct'};}
export async function profile(userId:string,email:string){
  const db=database();
  await db.prepare('INSERT INTO profiles (user_id,email,preferences,updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO NOTHING').bind(userId,email,JSON.stringify(defaults),new Date().toISOString()).run();
  return (await db.prepare('SELECT * FROM profiles WHERE user_id=?').bind(userId).first<Profile>())!;
}
export function normalizeResult(data:any,slot:{destination:string;depart:string;returnDate:string},p:Preferences):Deal[]{
  const range=data.price_insights?.typical_price_range;
  const valid=Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]>0&&range[1]>=range[0];
  const low=valid?range[0]:null,high=valid?range[1]:null;
  const history:[number,number][]=(Array.isArray(data.price_insights?.price_history)?data.price_insights.price_history:[]).filter((v:any)=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]>0&&v[1]>0).sort((a:number[],b:number[])=>a[0]-b[0]).slice(-180);
  const options=[...(Array.isArray(data.best_flights)?data.best_flights:[]),...(Array.isArray(data.other_flights)?data.other_flights:[])];
  const unique=new Map<string,Deal>();
  for(const f of options){
    if(!Number.isFinite(f.price)||f.price<=0||!Array.isArray(f.flights)||!f.flights.length)continue;
    const first=f.flights[0],last=f.flights.at(-1);
    if(first.departure_airport?.id&&first.departure_airport.id!=='ATL')continue;
    if(last.arrival_airport?.id&&last.arrival_airport.id!==slot.destination)continue;
    if(first.departure_airport?.time&&!first.departure_airport.time.startsWith(slot.depart))continue;
    const airline=[...new Set(f.flights.map((s:any)=>s.airline).filter((s:unknown)=>typeof s==='string'))].join(' / ');
    if(!airline)continue;
    const id=`${slot.destination}-${slot.depart}-${slot.returnDate}-${airline}`;
    const d:Deal={id,...slot,price:f.price,typicalLow:low,typicalHigh:high,airline,stops:f.flights.length-1,duration:f.total_duration??0,history,checkedAt:new Date().toISOString(),source:'serpapi',bags:'Baggage allowances and additional fees require confirmation with the airline.',link:flightLink(slot),restrictions:['Round-trip search estimate. Select return flights and confirm the final fare.','Typical prices are route/date search benchmarks, not matched airline or fare-family averages.']};
    if(!unique.has(id)||unique.get(id)!.price>d.price)unique.set(id,d);
  }return [...unique.values()].sort((a,b)=>a.price-b.price).slice(0,10);
}
async function fetchSlot(slot:{destination:string;depart:string;returnDate:string},p:Preferences){
  if(!env.SERPAPI_KEY)return directSlot(slot,p);
  const url=new URL('https://serpapi.com/search.json');
  const params:Record<string,string>={engine:'google_flights',departure_id:'ATL',arrival_id:slot.destination,outbound_date:slot.depart,return_date:slot.returnDate,type:'1',currency:'USD',hl:'en',gl:'us',adults:'1',travel_class:'1',sort_by:'2',stops:p.stops==='nonstop'?'1':p.stops==='one'?'2':'0',api_key:env.SERPAPI_KEY};
  if(p.excludeBudget)params.exclude_airlines='F9,NK,G4,FR,U2,W6';
  Object.entries(params).forEach(([k,v])=>url.searchParams.set(k,v));
  const response=await fetch(url,{signal:AbortSignal.timeout(25000)});
  if(!response.ok)throw new AppError('SOURCE_UNAVAILABLE','The flight provider could not complete this search.',503);
  const data:any=await response.json();if(data.error)throw new AppError('SOURCE_UNAVAILABLE','The flight provider could not complete this search.',503);
  return {deals:normalizeResult(data,slot,p),cached:false};
}
export async function directSlot(slot:{destination:string;depart:string;returnDate:string},p:Preferences){
  const db=database(),now=Date.now(),key=['google-v2',slot.destination,slot.depart,slot.returnDate,p.stops,p.excludeBudget?'exclude-budget':'all'].join('|');
  await db.prepare('INSERT INTO source_cache (key) VALUES (?) ON CONFLICT(key) DO NOTHING').bind(key).run();
  const row=await db.prepare('SELECT payload,expires_at FROM source_cache WHERE key=?').bind(key).first<{payload:string;expires_at:number}>();
  if(row&&row.expires_at>now)return {deals:JSON.parse(row.payload) as Deal[],cached:true};
  const circuit=await db.prepare('SELECT fetch_after FROM source_cache WHERE key=?').bind('__google_circuit').first<{fetch_after:number}>();
  if(circuit&&circuit.fetch_after>now)throw new AppError('SOURCE_BLOCKED','Google is temporarily limiting searches. Previously retrieved fares are still available.',503,Math.ceil((circuit.fetch_after-now)/1000));
  const lock=await db.prepare('UPDATE source_cache SET fetch_after=? WHERE key=? AND fetch_after<? RETURNING key').bind(now+900000,key,now).first();
  if(!lock)throw new AppError('SOURCE_COOLDOWN','This route and date are cooling down. Try the next batch instead.',429,900);
  try{
    const result=await requestGoogleFlights(slot,p);
    await db.prepare('UPDATE source_cache SET payload=?,expires_at=?,checked_at=?,last_error=NULL WHERE key=?').bind(JSON.stringify(result),Date.now()+CACHE_MS,Date.now(),key).run();
    return {deals:result,cached:false};
  }catch(error){
    const failure=sourceError(error);
    await db.prepare('UPDATE source_cache SET checked_at=?,last_error=? WHERE key=?').bind(Date.now(),failure.code,key).run();
    if(['SOURCE_BLOCKED','SOURCE_LAYOUT_CHANGED'].includes(failure.code))await db.prepare('INSERT INTO source_cache (key,fetch_after,checked_at,last_error) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET fetch_after=excluded.fetch_after,checked_at=excluded.checked_at,last_error=excluded.last_error').bind('__google_circuit',Date.now()+900000,Date.now(),failure.code).run();
    console.warn(JSON.stringify({event:'flight_source_failed',source:'google-direct',code:failure.code}));
    throw failure;
  }
}
export async function sourceHealth(){
  const db=database();
  const stats=await db.prepare("SELECT MAX(CASE WHEN expires_at>0 THEN expires_at-? END) AS last_success,MAX(CASE WHEN last_error IS NOT NULL THEN checked_at END) AS last_failure FROM source_cache WHERE key <> '__google_circuit'").bind(CACHE_MS).first<{last_success:number|null;last_failure:number|null}>();
  const circuit=await db.prepare('SELECT fetch_after FROM source_cache WHERE key=?').bind('__google_circuit').first<{fetch_after:number}>();
  return {status:circuit&&circuit.fetch_after>Date.now()?'cooling-down':'ready',lastSuccessAt:stats?.last_success?new Date(stats.last_success).toISOString():null,lastFailureAt:stats?.last_failure?new Date(stats.last_failure).toISOString():null};
}
export async function scan(pr:Profile):Promise<ScanResult>{
  const db=database(),p=storedPreferences(pr.preferences),now=Date.now();
  const slots=searchSlots(p);if(!slots.length)throw new AppError('NO_SEARCH_DATES','Choose future travel months within the next 11 months.',400);
  // Separate the in-flight lease from the post-completion cooldown.
  const locked=await db.prepare('UPDATE profiles SET scan_after=? WHERE user_id=? AND scan_after<? RETURNING user_id').bind(now+180000,pr.user_id,now).first();
  if(!locked){const existing=await db.prepare('SELECT scan_after FROM profiles WHERE user_id=?').bind(pr.user_id).first<{scan_after:number}>();throw new AppError('SCAN_COOLDOWN','A search is running or just finished. Please wait before checking the next batch.',429,Math.max(1,Math.ceil(((existing?.scan_after??now+60000)-now)/1000)));}
  const selected=Array.from({length:Math.min(4,slots.length)},(_,i)=>slots[(pr.cursor+i)%slots.length]);
  try{
    const checks:SearchCheck[]=[],fresh:Deal[]=[];
    let stopped:string|undefined;
    for(const slot of selected){
      if(stopped){checks.push({...slot,status:'unavailable',cached:false,offers:0,code:stopped});continue}
      try{const result=await fetchSlot(slot,p);fresh.push(...result.deals);checks.push({...slot,status:result.deals.length?'ok':'empty',cached:result.cached,offers:result.deals.length})}
      catch(error){const failure=sourceError(error);checks.push({...slot,status:'unavailable',cached:false,offers:0,code:failure.code});if(['SOURCE_BLOCKED','SOURCE_LAYOUT_CHANGED'].includes(failure.code))stopped=failure.code;}
    }
    const errors=checks.filter(c=>c.status==='unavailable').length;
    const old=await db.prepare('SELECT payload FROM scans WHERE user_id=?').bind(pr.user_id).first<{payload:string}>();
    const previous:Deal[]=old?JSON.parse(old.payload).deals??[]:[];
    // Replace complete route/date snapshots so unavailable old options are not
    // presented alongside a freshly checked, more expensive itinerary.
    const refreshed=new Set(checks.filter(c=>c.status!=='unavailable').map(c=>[c.destination,c.depart,c.returnDate].join('|')));
    const retained=freshDeals(previous).filter(d=>!refreshed.has([d.destination,d.depart,d.returnDate].join('|')));
    const unique=new Map(retained.map(d=>[d.id,d]));fresh.forEach(d=>unique.set(d.id,d));
    const current=await db.prepare('SELECT preferences FROM profiles WHERE user_id=?').bind(pr.user_id).first<{preferences:string}>();
    if(current?.preferences!==pr.preferences)throw new AppError('PREFERENCES_CHANGED','Your preferences changed during this search. Start a new batch with the updated settings.',409);
    const retryAt=Date.now()+60000;
    const result:ScanResult={deals:[...unique.values()].sort((a,b)=>Date.parse(b.checkedAt)-Date.parse(a.checkedAt)).slice(0,240),checkedAt:new Date().toISOString(),retryAt,status:errors===checks.length?'unavailable':errors?'partial':'ok',checks,coverage:{checked:checks.length-errors,total:slots.length,errors,cached:checks.filter(c=>c.cached).length,description:'Each batch checks up to 4 route/date searches, spread across destinations and selected months. Searches rotate through 3 departure days and up to 3 stay lengths; coverage is sampled, not exhaustive.'}};
    await db.batch([db.prepare('INSERT INTO scans (user_id,payload,checked_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,checked_at=excluded.checked_at').bind(pr.user_id,JSON.stringify(result),result.checkedAt),db.prepare('UPDATE profiles SET cursor=?,scan_after=? WHERE user_id=?').bind((pr.cursor+selected.length)%slots.length,retryAt,pr.user_id)]);
    return result;
  }catch(error){await db.prepare('UPDATE profiles SET scan_after=? WHERE user_id=?').bind(Date.now()+60000,pr.user_id).run();throw error;}
}
