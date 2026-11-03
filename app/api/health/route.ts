import {database,sourceHealth} from '../../../lib/monitor';
import {responseHeaders} from '../../../lib/http';
export const dynamic='force-dynamic';
export async function GET(){
 try{await database().prepare('SELECT 1 AS healthy').first();return Response.json({status:'ok',database:'available',source:await sourceHealth(),checks:'on-demand',version:'manual-search-v1'},{headers:responseHeaders})}
 catch{return Response.json({status:'unavailable',database:'unavailable'},{status:503,headers:responseHeaders})}
}
