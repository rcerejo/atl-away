import { directSlot } from '../../../lib/monitor';
import { defaults } from '../../../lib/deals';
export const dynamic='force-dynamic';
// Owner-private hosting gate protects this fixed public-data diagnostic.
// No visitor identity or account records are read or written here.
export async function GET(){
  const day=new Date();day.setUTCDate(day.getUTCDate()+33);
  const end=new Date(day);end.setUTCDate(end.getUTCDate()+7);
  const slot={destination:'LIS',depart:day.toISOString().slice(0,10),returnDate:end.toISOString().slice(0,10)};
  try{const {deals,cached}=await directSlot(slot,{...defaults,stops:'any'});return Response.json({ok:true,source:'google-direct',route:'ATL-LIS',...slot,results:deals.length,cached,deals},{headers:{'Cache-Control':'no-store'}})}
  catch(e){return Response.json({ok:false,error:e instanceof Error?e.message:'Direct source unavailable'},{status:502,headers:{'Cache-Control':'no-store'}})}
}
