import {timingSafeEqual} from 'node:crypto';
import {formatMealReport,type MealReport} from '../../../../lib/staff-meals-operations';
export const dynamic='force-dynamic';
export const maxDuration=60;
async function rpc(name:string,body:object){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
 if(!url||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||!key?.startsWith('sb_secret_'))throw Error('CONFIG');
 const r=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('RPC');return r.json().catch(()=>null);
}
export async function POST(req:Request){
 const secret=process.env.STAFF_MEALS_JOB_SECRET,received=req.headers.get('authorization')??'';
 const expected='Bearer '+secret;if(!secret||secret.length<32||Buffer.byteLength(expected)!==Buffer.byteLength(received)||!timingSafeEqual(Buffer.from(expected),Buffer.from(received)))return Response.json({error:'Forbidden'},{status:403});
 try{
  const tick=await rpc('tgp_10475_meal_tick',{});const token=process.env.STAFF_MEALS_TELEGRAM_BOT_TOKEN;
  if(!token||!/^\d+:[A-Za-z0-9_-]+$/.test(token))return Response.json({tick,delivery:'NOT_CONFIGURED'});
  let processed=0;const start=Date.now();
  while(processed<10&&Date.now()-start<35000){
   const job=await rpc('tgp_10475_meal_claim',{}) as (MealReport&{chat_id:string})|null;if(!job)break;
   let status='UNCERTAIN',result='Network outcome unknown';
   try{const message=formatMealReport(job);if(message.length>4000){status='FAILED';result='Message exceeds safe length';}
    else{const r=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:job.chat_id,text:message}),redirect:'error',signal:AbortSignal.timeout(8000)});
    const b=await r.json();if(r.ok&&b.ok===true){status='SENT';result=String(b.result?.message_id??'sent');}else if(b.ok===false&&r.status<500){status='FAILED';result='Telegram HTTP '+r.status;}}
   }catch{/* No automatic retry after ambiguous send. */}
   await rpc('tgp_10475_meal_finish',{p_id:job.id,p_status:status,p_result:result});processed++;
  }
  return Response.json({tick,processed});
 }catch{return Response.json({error:'Worker unavailable'},{status:503});}
}
