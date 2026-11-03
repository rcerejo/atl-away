import { z } from 'zod';
import { googleFlightURL } from './google-flights';
export const regions = ['Anywhere', 'Europe', 'Caribbean', 'North America', 'Asia'] as const;
export const preferenceSchema = z.object({
  budget:z.number().int().min(50).max(10000), minDiscount:z.number().int().min(10).max(80), region:z.enum(regions),
  destinations:z.array(z.string().regex(/^[A-Z]{3}$/)).max(12), months:z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).max(6),
  minNights:z.number().int().min(2).max(28), maxNights:z.number().int().min(2).max(28), stops:z.enum(['any','nonstop','one']),
  excludeBudget:z.boolean(),
}).refine(p=>p.minNights<=p.maxNights,{message:'Minimum trip length must not exceed the maximum.'})
  .refine(p=>!p.destinations.includes('ATL'),{message:'Choose a destination airport other than ATL.'});
export type Preferences=z.infer<typeof preferenceSchema>;
export const defaults:Preferences={budget:750,minDiscount:40,region:'Anywhere',destinations:[],months:[],minNights:3,maxNights:10,stops:'one',excludeBudget:false};
export const destinations=[
  {code:'LIS',city:'Lisbon',country:'Portugal',region:'Europe',image:'photo-1555881400-74d7acaacd8b',tag:'A little pastel de nata energy.'},
  {code:'SJU',city:'San Juan',country:'Puerto Rico',region:'Caribbean',image:'photo-1500375592092-40eb2168fd21',tag:'Your out-of-office looks good here.'},
  {code:'NRT',city:'Tokyo',country:'Japan',region:'Asia',image:'photo-1540959733332-eab4deabeeaf',tag:'Big city. Very small airfare.'},
  {code:'MEX',city:'Mexico City',country:'Mexico',region:'North America',image:'photo-1512813195386-6cf811ad3542',tag:'Tacos first. Everything else later.'},
  {code:'CDG',city:'Paris',country:'France',region:'Europe',image:'photo-1502602898657-3e91760cbb34',tag:'An excellent reason to pack light.'},
  {code:'JFK',city:'New York',country:'United States',region:'North America',image:'photo-1485871981521-5b1fd3805eee',tag:'A long weekend, a short flight.'},
  {code:'CUN',city:'Cancún',country:'Mexico',region:'Caribbean',image:'photo-1510414842594-a61c69b5ae57',tag:'Trade the traffic for turquoise.'},
  {code:'MAD',city:'Madrid',country:'Spain',region:'Europe',image:'photo-1543783207-ec64e4d95325',tag:'Late dinners. Early boarding.'},
  {code:'ICN',city:'Seoul',country:'South Korea',region:'Asia',image:'photo-1540959733332-eab4deabeeaf',tag:'Go a little farther.'},
  {code:'LAX',city:'Los Angeles',country:'United States',region:'North America',image:'photo-1534190760961-74e8c1c5c3da',tag:'A West Coast reset.'},
  {code:'MBJ',city:'Montego Bay',country:'Jamaica',region:'Caribbean',image:'photo-1500375592092-40eb2168fd21',tag:'Find your own island time.'},
  {code:'FCO',city:'Rome',country:'Italy',region:'Europe',image:'photo-1552832230-c0197dd311b5',tag:'Take the scenic route to dinner.'},
];
export type Deal={id:string;destination:string;depart:string;returnDate:string;price:number;typicalLow:number|null;typicalHigh:number|null;airline:string;stops:number;duration:number;history:[number,number][];checkedAt:string;source:'sample'|'serpapi'|'google-direct';bags:string;link:string;restrictions:string[]};
export function discount(d:Deal){return d.typicalLow&&d.typicalLow>0?Math.max(0,Math.round((1-d.price/d.typicalLow)*100)):null;}
export function matches(d:Deal,p:Preferences){
  const city=destinations.find(c=>c.code===d.destination),nights=Math.round((Date.parse(d.returnDate)-Date.parse(d.depart))/86400000);
  return d.price<=p.budget&&d.typicalLow!==null&&d.typicalLow>0&&((d.typicalLow-d.price)/d.typicalLow*100)>=p.minDiscount&&(!p.destinations.length||p.destinations.includes(d.destination))&&
    (p.destinations.length>0||p.region==='Anywhere'||city?.region===p.region)&&(!p.months.length||p.months.includes(d.depart.slice(0,7)))&&nights>=p.minNights&&nights<=p.maxNights&&
    (p.stops==='any'||d.stops<=(p.stops==='nonstop'?0:1))&&(!p.excludeBudget||!/spirit|frontier|allegiant|ryanair|easyjet|wizz/i.test(d.airline));
}
export function flightLink(d:Pick<Deal,'destination'|'depart'|'returnDate'>){return googleFlightURL(d);}
export function sampleDeals():Deal[]{
  const values=[['LIS',349,720,1040,'Delta / Air France',1,690],['SJU',129,280,425,'Delta',0,223],['NRT',589,1180,1690,'United',1,1090],['MEX',219,460,680,'Aeromexico',0,240],['CDG',399,770,1180,'Air France',0,515],['JFK',99,210,340,'Delta',0,140]];
  return values.map((v,i)=>{
    const start=new Date();start.setUTCDate(start.getUTCDate()+32+i*9);const end=new Date(start);end.setUTCDate(end.getUTCDate()+[7,4,9,5,7,3][i]);
    const depart=start.toISOString().slice(0,10),returnDate=end.toISOString().slice(0,10),price=Number(v[1]),typicalLow=Number(v[2]);
    const d:Deal={id:`sample-${v[0]}`,destination:String(v[0]),depart,returnDate,price,typicalLow,typicalHigh:Number(v[3]),airline:String(v[4]),stops:Number(v[5]),duration:Number(v[6]),history:Array.from({length:12},(_,n)=>[Math.floor(Date.now()/1000)-(11-n)*86400,Math.round(n===11?price:typicalLow*(0.93+[.12,.03,.09,0,.08,.02][n%6]))]),checkedAt:new Date().toISOString(),source:'sample',bags:'Carry-on selected; confirm fare rules with airline.',link:'',restrictions:['Illustrative fare and comparison data. Not a live offer.']};
    d.link=flightLink(d);return d;
  });
}
export function searchSlots(p:Preferences,now=new Date()){
  const codes=p.destinations.length?p.destinations:destinations.filter(d=>p.region==='Anywhere'||d.region===p.region).map(d=>d.code);
  const months=p.months.length?[...new Set(p.months)].sort():Array.from({length:3},(_,i)=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+i,1)).toISOString().slice(0,7));
  const nights=[p.minNights,Math.round((p.minNights+p.maxNights)/2),p.maxNights].filter((n,i,a)=>a.indexOf(n)===i);
  const slots:{destination:string;depart:string;returnDate:string}[]=[];
  // Diagonal traversal spreads the first batch across destinations, months,
  // departure days and stay lengths; later batches still cover every slot once.
  const combos=months.flatMap(month=>[8,15,22].flatMap(day=>nights.map(duration=>({month,day,duration}))));
  for(let offset=0;offset<combos.length;offset++)for(let route=0;route<codes.length;route++){
    const {month,day,duration}=combos[(offset+route*7)%combos.length],destination=codes[route];
    const start=new Date(`${month}-${String(day).padStart(2,'0')}T12:00:00Z`);
    if(start.getTime()<now.getTime()+86400000||start.getTime()>now.getTime()+330*86400000)continue;
    const end=new Date(start.getTime()+duration*86400000);slots.push({destination,depart:start.toISOString().slice(0,10),returnDate:end.toISOString().slice(0,10)});
  }return slots;
}
export type SearchCheck={destination:string;depart:string;returnDate:string;status:'ok'|'empty'|'unavailable';cached:boolean;offers:number;code?:string};
export type ScanResult={deals:Deal[];checkedAt:string;retryAt:number;status:'ok'|'partial'|'unavailable';checks:SearchCheck[];coverage:{checked:number;total:number;errors:number;cached:number;description:string}};
export function freshDeals(deals:Deal[],now=Date.now()){return deals.filter(d=>d.source!=='sample'&&Date.parse(d.checkedAt)>now-86400000&&Date.parse(d.depart+'T23:59:59Z')>now)}
export function storedPreferences(value:string):Preferences{try{const parsed=preferenceSchema.safeParse(JSON.parse(value));return parsed.success?parsed.data:defaults;}catch{return defaults;}}
