import type { Deal,Preferences } from './deals';
import {AppError} from './errors';
import {limitedText} from './http';
// Public tfs wire layout and ds:1 indexes cross-checked against MIT projects:
// punitarani/fli and janik4321sdfa/google-flights-python. See THIRD_PARTY_NOTICES.md.
const text=new TextEncoder();
function varint(n:number){const out:number[]=[];do{let byte=n&127;n=Math.floor(n/128);if(n)byte|=128;out.push(byte)}while(n);return out;}
function integer(field:number,n:number){return [...varint(field*8),...varint(n)];}
function bytes(field:number,payload:number[]){return [...varint(field*8+2),...varint(payload.length),...payload];}
function string(field:number,s:string){return bytes(field,[...text.encode(s)]);}
type Slot={destination:string;depart:string;returnDate:string};
export function googleFlightURL(slot:Slot,p?:Pick<Preferences,'stops'|'excludeBudget'>){
  const segment=(from:string,to:string,date:string)=>{
    const body=[...string(2,date)];
    if(p?.stops&&p.stops!=='any')body.push(...integer(5,p.stops==='nonstop'?0:1));
    if(p?.excludeBudget)for(const code of ['F9','NK','G4','FR','U2','W6'])body.push(...string(7,code));
    body.push(...bytes(13,[...integer(1,1),...string(2,from)]),...bytes(14,[...integer(1,1),...string(2,to)]));
    return bytes(3,body);
  };
  const wire=[...integer(1,28),...integer(2,2),...segment('ATL',slot.destination,slot.depart),...segment(slot.destination,'ATL',slot.returnDate),...integer(8,1),...integer(9,1),...integer(14,1),...integer(19,1)];
  const tfs=btoa(String.fromCharCode(...wire)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  return `https://www.google.com/travel/flights?tfs=${tfs}&hl=en&gl=us&curr=USD`;
}
function at(value:any,...indexes:number[]):any{for(const i of indexes){if(!Array.isArray(value)||i>=value.length)return null;value=value[i]}return value;}
function iso(value:unknown){return Array.isArray(value)&&value.length>=3&&value.slice(0,3).every(Number.isInteger)?`${value[0]}-${String(value[1]).padStart(2,'0')}-${String(value[2]).padStart(2,'0')}`:null;}
export function parseGoogleFlights(html:string,slot:Slot,p:Preferences,checkedAt=new Date().toISOString()):Deal[]{
  // Never evaluate page scripts. The captured array must be strict JSON.
  if(!/aria-label=["']Currency USD["']/.test(html))throw new AppError('SOURCE_LAYOUT_CHANGED','Google did not confirm USD currency. No prices were accepted.',503);
  const block=html.match(/AF_initDataCallback\(\{key:\s*'ds:1',\s*hash:\s*'\d+',\s*data:([\s\S]*?),\s*sideChannel:\s*\{\}\}\);/);
  if(!block)throw new AppError('SOURCE_LAYOUT_CHANGED','Google changed or withheld its flight results. No prices were accepted.',503);
  let data:any;try{data=JSON.parse(block[1])}catch{throw new AppError('SOURCE_LAYOUT_CHANGED','Google flight results could not be parsed.',503);}
  const rawLow=at(data,5,4,1),rawHigh=at(data,5,5,1);
  const valid=Number.isFinite(rawLow)&&Number.isFinite(rawHigh)&&rawLow>0&&rawHigh>=rawLow;
  const historyData=at(data,5,10,0);
  const history:[number,number][]=(Array.isArray(historyData)?historyData:[]).filter((r:any)=>Array.isArray(r)&&r.length>=2&&Number.isFinite(r[0])&&Number.isFinite(r[1])&&r[0]>0&&r[1]>0&&r[0]<Date.parse(checkedAt)+86400000).map((r:number[]):[number,number]=>[Math.floor(r[0]/1000),r[1]]).sort((a:number[],b:number[])=>a[0]-b[0]).slice(-180);
  const best=at(data,2,0),other=at(data,3,0);
  if(!Array.isArray(best)&&!Array.isArray(other))throw new AppError('SOURCE_LAYOUT_CHANGED','Google returned no recognizable flight list.',503);
  const rows=[...(Array.isArray(best)?best:[]),...(Array.isArray(other)?other:[])];
  const output:Deal[]=[];
  let validated=0;
  for(const row of rows){
    const info=at(row,0),price=at(row,1,0,1),legs=at(info,2);
    if(!Number.isFinite(price)||price<=0||!Array.isArray(legs)||!legs.length)continue;
    // Fail closed on array-layout drift or an ignored query.
    if(at(info,3)!=='ATL'||at(info,6)!==slot.destination||iso(at(info,4))!==slot.depart)continue;
    const airlines=at(info,1),airline=Array.isArray(airlines)?airlines.filter(v=>typeof v==='string').join(' / '):'';
    if(!airline)continue;
    validated++;
    const stops=legs.length-1;
    if(p.stops!=='any'&&stops>(p.stops==='nonstop'?0:1))continue;
    if(p.excludeBudget&&/spirit|frontier|allegiant|ryanair|easyjet|wizz/i.test(airline))continue;
    output.push({id:`${slot.destination}-${slot.depart}-${slot.returnDate}-${airline}`, ...slot,price,typicalLow:valid?rawLow:null,typicalHigh:valid?rawHigh:null,airline,stops,duration:Number.isFinite(at(info,9))?at(info,9):0,history,checkedAt,source:'google-direct',bags:'Carry-on allowance and fees are not verified by the direct source. Add any baggage costs before judging the deal.',link:googleFlightURL(slot,p),restrictions:['Direct Google Flights scrape; the page format can change or requests can be blocked.','Round-trip search estimate. Select return flights and confirm the final fare.','Typical prices cover the route/date search, not an identical airline, baggage allowance or fare family.']});
  }
  const unique=new Map<string,Deal>();for(const deal of output){const old=unique.get(deal.id);if(!old||deal.price<old.price)unique.set(deal.id,deal);}
  if(rows.length&&!validated)throw new AppError('SOURCE_LAYOUT_CHANGED','Google returned fares that could not be validated against the requested route and date.',503);
  return [...unique.values()].sort((a,b)=>a.price-b.price).slice(0,10);
}
export async function requestGoogleFlights(slot:Slot,p:Preferences){
  const response=await fetch(googleFlightURL(slot,p),{headers:{'Accept-Language':'en-US,en;q=0.9','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'},signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new AppError([403,429].includes(response.status)?'SOURCE_BLOCKED':'SOURCE_UNAVAILABLE','Google could not complete this flight check.',503);
  if(new URL(response.url).hostname!=='www.google.com'||response.url.includes('/sorry/'))throw new AppError('SOURCE_BLOCKED','Google redirected or blocked this flight check.',503);
  if(Number(response.headers.get('content-length')??0)>5000000)throw new AppError('SOURCE_LAYOUT_CHANGED','Unexpectedly large flight response.',503);
  const html=await limitedText(response.body,5000000);
  return parseGoogleFlights(html,slot,p);
}
