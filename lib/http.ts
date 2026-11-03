import {AppError} from './errors';
export async function limitedText(stream:ReadableStream<Uint8Array>|null,maxBytes:number){
  if(!stream)return '';
  const reader=stream.getReader(),decoder=new TextDecoder();let total=0,value='';
  try{for(;;){const next=await reader.read();if(next.done)break;total+=next.value.byteLength;if(total>maxBytes){await reader.cancel();throw new AppError('RESPONSE_TOO_LARGE','The response exceeded the supported size.',413)}value+=decoder.decode(next.value,{stream:true})}return value+decoder.decode()}finally{reader.releaseLock()}
}
export const responseHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'};
