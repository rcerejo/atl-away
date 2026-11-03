import {getChatGPTUser} from '../../chatgpt-auth';
import {database,connections,profile,scan,sourceHealth} from '../../../lib/monitor';
import {preferenceSchema,storedPreferences,freshDeals,flightLink,type Deal} from '../../../lib/deals';
import {AppError} from '../../../lib/errors';
import {limitedText,responseHeaders} from '../../../lib/http';
export const dynamic='force-dynamic';
const json=(data:unknown,status=200,extra:Record<string,string>={})=>Response.json(data,{status,headers:{...responseHeaders,...extra}});
function publicDeal(d:Deal){return {...d,link:flightLink(d)}}
export async function GET(){
  const user=await getChatGPTUser();
  if(!user)return json({signedIn:false,localMode:Boolean(import.meta.env?.DEV),connections:connections()});
  try{
    const pr=await profile(user.userId,user.email),db=database();
    const saved=await db.prepare('SELECT deal FROM bookmarks WHERE user_id=? ORDER BY created_at DESC LIMIT 100').bind(user.userId).all<{deal:string}>();
    const last=await db.prepare('SELECT payload FROM scans WHERE user_id=?').bind(user.userId).first<{payload:string}>();
    const payload=last?JSON.parse(last.payload):null;
    if(payload)payload.deals=freshDeals(payload.deals??[]).map(publicDeal);
    const pref=storedPreferences(pr.preferences);
    return json({signedIn:true,localMode:Boolean(import.meta.env?.DEV),email:user.email,name:user.fullName,preferences:pref,saved:saved.results.map(r=>JSON.parse(r.deal)).filter(d=>d.source!=='sample').map(publicDeal),lastScan:payload,connections:connections(),health:await sourceHealth(),retryAt:(pr as typeof pr & {scan_after:number}).scan_after});
  }catch{console.error(JSON.stringify({event:'account_load_failed'}));return json({error:'Could not load your account. Please retry.',code:'DATABASE_UNAVAILABLE'},503);}
}
export async function POST(request:Request){
  if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Invalid request origin.'},403);
  const user=await getChatGPTUser();if(!user)return json({error:'Sign in to use your saved travel preferences.'},401);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Send a JSON request.'},415);
  try{
    if(Number(request.headers.get('content-length')??0)>30000)throw new AppError('REQUEST_TOO_LARGE','Request too large.',413);
    let input:unknown;try{input=JSON.parse(await limitedText(request.body,30000))}catch(e){if(e instanceof AppError)throw e;throw new AppError('INVALID_JSON','This request could not be read.',400)}
    if(!input||typeof input!=='object'||Array.isArray(input))throw new AppError('INVALID_ACTION','Invalid request.',400);
    const {action,value}=input as {action:string;value:any};const db=database();
    const pr=await profile(user.userId,user.email);
    if(action==='preferences'){
      const checked=preferenceSchema.safeParse(value);if(!checked.success)return json({error:checked.error.issues[0]?.message??'Invalid preferences'},400);
      const next={...checked.data,destinations:[...new Set(checked.data.destinations)],months:[...new Set(checked.data.months)].sort()};
      await db.batch([db.prepare('UPDATE profiles SET preferences=?,email=?,updated_at=?,cursor=0 WHERE user_id=?').bind(JSON.stringify(next),user.email,new Date().toISOString(),user.userId),db.prepare('DELETE FROM scans WHERE user_id=?').bind(user.userId)]);
      return json({ok:true,preferences:next});
    }
    if(action==='bookmark'){
      if(typeof value?.id!=='string'||value.id.length>300)throw new AppError('INVALID_DEAL','Invalid deal.',400);
      const id=user.userId+':'+value.id;
      const existing=await db.prepare('SELECT id FROM bookmarks WHERE id=? AND user_id=?').bind(id,user.userId).first();
      if(existing){await db.prepare('DELETE FROM bookmarks WHERE id=? AND user_id=?').bind(id,user.userId).run();return json({saved:false});}
      const row=await db.prepare('SELECT payload FROM scans WHERE user_id=?').bind(user.userId).first<{payload:string}>();
      const deal=row&&freshDeals(JSON.parse(row.payload).deals??[]).find(d=>d.id===value.id);
      if(!deal)throw new AppError('DEAL_UNAVAILABLE','This fare has expired. Run a new search before saving it.',404);
      const inserted=await db.prepare('INSERT INTO bookmarks (id,user_id,deal,created_at) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM bookmarks WHERE user_id=?)<100 ON CONFLICT(id) DO NOTHING RETURNING id').bind(id,user.userId,JSON.stringify(publicDeal(deal)),new Date().toISOString(),user.userId).first();
      if(!inserted)throw new AppError('BOOKMARK_LIMIT','You can save up to 100 fares. Remove one before saving another.',409);
      return json({saved:true,deal:publicDeal(deal)});
    }
    if(action==='scan')return json(await scan(pr));
    throw new AppError('INVALID_ACTION','Unknown action.',400);
  }catch(error){
    if(error instanceof AppError)return json({error:error.message,code:error.code,retryAfter:error.retryAfter},error.status,error.retryAfter?{'Retry-After':String(error.retryAfter)}:{});
    console.error(JSON.stringify({event:'account_action_failed'}));return json({error:'Could not complete this action. Please retry.',code:'INTERNAL_ERROR'},500);
  }
}
