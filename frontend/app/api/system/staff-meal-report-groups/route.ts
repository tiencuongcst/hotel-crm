import {cookies} from 'next/headers';
import {currentAccount,ACCESS,sameOrigin} from '../../../../lib/server/auth';
import {withApiTiming,measuredFetch as fetch} from '../../../../lib/server/api-timing.ts';
import {systemSetupAccess} from '../../../../lib/system-catalog';
import {validateReportGroupAction} from '../../../../lib/staff-meal-report-groups';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function account(action:'view'|'edit'){const c=await cookies();const a=await currentAccount(c.get(ACCESS)?.value||'');return a&&!a.mustChangePassword&&systemSetupAccess(a.grant,'catalog',action)?a:null;}
async function rpc(name:'tgp_10474_staff_meal_report_groups_read'|'tgp_10474_staff_meal_report_groups_write',body:object){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
 if(!url||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||!key?.startsWith('sb_secret_'))throw Error('config');
 return fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
}
function error(message:unknown){
 if(message==='FORBIDDEN')return reply({error:'Không có quyền thiết lập nhóm báo cáo.'},403);
 if(message==='CONFLICT')return reply({error:'Cấu hình đã thay đổi. Tải lại trước khi lưu.'},409);
 if(message==='GROUP_IN_USE')return reply({error:'Nhóm còn bộ phận. Bỏ hoặc chuyển nhóm trước khi ngừng.'},409);
 if(message==='INVALID'||message==='INACTIVE_GROUP')return reply({error:'Kiểm tra nhóm, BU và bộ phận.'},400);
 return reply({error:'Không thể xác nhận dữ liệu. Kiểm tra migration 10474.'},503);
}
export async function GET(){return withApiTiming(async()=>{try{const a=await account('view');if(!a)return error('FORBIDDEN');const r=await rpc('tgp_10474_staff_meal_report_groups_read',{p_actor:a.username});const b=await r.json().catch(()=>null);return r.ok&&b&&typeof b==='object'?reply(b):error(b?.message);}catch{return error(null);}});}
export async function POST(req:Request){return withApiTiming(async()=>{try{
 if(!sameOrigin(req))return error('FORBIDDEN');const a=await account('edit');if(!a)return error('FORBIDDEN');
 let p;try{p=validateReportGroupAction(await req.json());}catch{return error('INVALID');}
 const r=await rpc('tgp_10474_staff_meal_report_groups_write',{p_actor:a.username,p});return r.ok?reply({ok:true}):error((await r.json().catch(()=>null))?.message);
 }catch{return error(null);}});}
