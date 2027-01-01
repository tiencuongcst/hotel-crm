import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateReportGroupAction} from '../lib/staff-meal-report-groups.ts';
const group={kind:'group',buCode:'GD',code:'OFFICE',name:'Office',order:1,active:true,expected:null};
const membership={kind:'membership',buCode:'GD',departmentCode:'AC',groupCode:'OFFICE',expected:'1'};
test('strict group/member configuration; separate BU key and no registration changes',()=>{
 for(const p of [group,membership,{...membership,groupCode:null,expected:null}])assert.deepEqual(validateReportGroupAction(p),p);
 for(const p of [{...group,order:0},{...group,active:'true'},{...membership,expected:1},{...membership,departmentCode:'GD|AC'},{...membership,actor:'admin'},{...membership,registerGroup:'Office'}])assert.throws(()=>validateReportGroupAction(p),/INVALID/);
});
test('separate report configuration only in department catalog; seed only GD Office',()=>{
 const ui=readFileSync(new URL('../components/system/CatalogSetup.tsx',import.meta.url),'utf8');
 assert.match(ui,/useStaffMealReportGroups\(id==='departments'\)/);assert.match(ui,/StaffMealResponsibilityCell/);assert.match(ui,/StaffMealSettingCell/);
 const sql=readFileSync(new URL('../../supabase/migrations/20270101093000_10474_staff_meal_report_groups.sql',import.meta.url),'utf8');
 assert.match(sql,/'GD','OFFICE','Office',1/);assert.match(sql,/FOREIGN KEY \(bu_code,group_code\)/);assert.match(sql,/WHERE valid_to IS NULL/);assert.match(sql,/ENABLE ROW LEVEL SECURITY/);
 assert.doesNotMatch(sql,/UPDATE public\.(business_units|departments|shift_definitions|shift_registrations|staff_meal_responsibilities|staff_meal_bu_kitchens|users|user_roles|role_permissions)|CREATE OR REPLACE FUNCTION/);
});
test('API view/edit authorization, origin, session actor, invalid and stale requests',async()=>{
 const {registerHooks}=await import('node:module');
 const hooks=registerHooks({resolve(specifier,context,next){
  const sources={'next/headers':'export const cookies=async()=>({get:()=>({value:"test"})})','../../../../lib/server/auth':'export const ACCESS="access";export const sameOrigin=()=>globalThis.grpOrigin;export const currentAccount=async()=>globalThis.grpAccount'};
  const s=Object.hasOwn(sources,specifier)?sources[specifier]:undefined;return s?{url:'data:text/javascript,'+encodeURIComponent(s),shortCircuit:true}:next(specifier.startsWith('.')&&!/\.[a-z]+$/.test(specifier)?specifier+'.ts':specifier,context);
 }});
 const before=globalThis.fetch,url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://test.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_test';globalThis.grpOrigin=true;
 const calls=[];let conflict=false;
 globalThis.fetch=async(u,opts)=>{calls.push({url:u,body:JSON.parse(opts.body)});return conflict?Response.json({message:'CONFLICT'},{status:400}):Response.json(u.endsWith('_read')?{groups:[],memberships:[]}:null);};
 const account=(rights,all=false,mustChangePassword=false)=>({username:'verified-user',mustChangePassword,grant:{rights,scope:{all}}});
 const req=p=>new Request('https://erp.test',{method:'POST',body:JSON.stringify(p)});
 try{
  const {GET,POST}=await import('../app/api/system/staff-meal-report-groups/route.ts');
  globalThis.grpAccount=account([]);assert.equal((await GET()).status,403);assert.equal(calls.length,0);
  globalThis.grpAccount=account(['system.setup.view']);assert.equal((await GET()).status,200);assert.equal((await POST(req(membership))).status,403);
  globalThis.grpAccount=account(['workforce.setup.manage'],true);assert.equal((await POST(req(group))).status,403);
  globalThis.grpAccount=account(['system.setup.edit'],false,true);assert.equal((await POST(req(group))).status,403);
  globalThis.grpAccount=account(['system.setup.edit']);globalThis.grpOrigin=false;assert.equal((await POST(req(group))).status,403);globalThis.grpOrigin=true;
  assert.equal((await POST(req({...group,actor:'admin'}))).status,400);
  assert.equal((await POST(req(group))).status,200);assert.equal(calls.at(-1).body.p_actor,'verified-user');assert.deepEqual(calls.at(-1).body.p,group);
  conflict=true;assert.equal((await POST(req(membership))).status,409);
 }finally{hooks.deregister();globalThis.fetch=before;for(const [k,v] of [['NEXT_PUBLIC_SUPABASE_URL',url],['SUPABASE_SECRET_KEY',key]])if(v===undefined)delete process.env[k];else process.env[k]=v;delete globalThis.grpOrigin;delete globalThis.grpAccount;}
});
