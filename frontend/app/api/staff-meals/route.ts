import {cookies} from 'next/headers';
import {currentAccount,ACCESS,sameOrigin} from '../../../lib/server/auth';
import {vnDate} from '../../../lib/staff-meals-operations';
export const dynamic='force-dynamic';
const response=(x:unknown,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store'}});
async function rpc(name:string,body:object){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
 if(!url||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||!key?.startsWith('sb_secret_'))throw Error('CONFIG');
 const r=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
 const b=await r.json().catch(()=>null);if(!r.ok)throw Error(b?.message||'RPC');return b;
}
async function session(){const c=await cookies();const a=await currentAccount(c.get(ACCESS)?.value||'');return a&&!a.mustChangePassword?a:null;}
function fail(e:unknown){const m=e instanceof Error?e.message:'';return m==='FORBIDDEN'?response({error:'Không có quyền.'},403):m==='CONFLICT'?response({error:'Dữ liệu đã thay đổi. Tải lại trước khi lưu.'},409):m==='REASON_REQUIRED'?response({error:'Nhập lý do điều chỉnh sau 10:00.'},400):m==='INVALID'?response({error:'Dữ liệu không hợp lệ.'},400):response({error:'Không đọc/lưu được dữ liệu Staff Meals.'},503);}
export async function GET(req:Request){try{const a=await session();if(!a)return fail(Error('FORBIDDEN'));const u=new URL(req.url);
 if(u.searchParams.get('mode')==='access'){const rows=await rpc('tgp_10475_meal_access',{a:a.username});return response({allowed:Array.isArray(rows)&&rows.length>0});}
 const from=u.searchParams.get('from')??vnDate(),to=u.searchParams.get('to')??from;if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to))throw Error('INVALID');
 return response(await rpc('tgp_10475_meal_read',{a:a.username,p_from:from,p_to:to}));
 }catch(e){return fail(e);}}
export async function POST(req:Request){try{if(!sameOrigin(req))return fail(Error('FORBIDDEN'));const a=await session();if(!a)return fail(Error('FORBIDDEN'));const p=await req.json();
 if(!Array.isArray(p?.cells)||p.cells.length>1000||typeof p.reason!=='string'||p.reason.length>500||p.cells.some((c:any)=>!c||typeof c.bu_code!=='string'||typeof c.department_code!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(c.meal_date)||!['LUNCH','DINNER'].includes(c.meal_type)||!Number.isInteger(c.quantity)||c.quantity<0||c.quantity>10000||!(c.revision===null||Number.isInteger(c.revision))))throw Error('INVALID');
 await rpc('tgp_10475_meal_save',{a:a.username,p});return response({ok:true});
 }catch(e){return fail(e);}}
