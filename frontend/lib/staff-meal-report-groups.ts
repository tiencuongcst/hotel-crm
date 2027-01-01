export type ReportGroup={bu_code:string;group_code:string;group_name:string;display_order:number;is_active:boolean;updated_at:string};
export type ReportMembership={membership_id:string;bu_code:string;department_code:string;group_code:string;valid_from:string};
export type ReportGroupData={groups:ReportGroup[];memberships:ReportMembership[]};
export type ReportGroupAction=
 |{kind:'group';buCode:string;code:string;name:string;order:number;active:boolean;expected:string|null}
 |{kind:'membership';buCode:string;departmentCode:string;groupCode:string|null;expected:string|null};
const key=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(v);
export function validateReportGroupAction(input:unknown):ReportGroupAction{
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('INVALID');
 const p=input as Record<string,unknown>;
 const fields=p.kind==='group'?['kind','buCode','code','name','order','active','expected']:p.kind==='membership'?['kind','buCode','departmentCode','groupCode','expected']:[];
 if(!fields.length||fields.length!==Object.keys(p).length||fields.some(k=>!Object.hasOwn(p,k))||!key(p.buCode))throw Error('INVALID');
 if(p.kind==='group'){
  if(!key(p.code)||typeof p.name!=='string'||!p.name.trim()||p.name.trim().length>150||typeof p.order!=='number'||!Number.isSafeInteger(p.order)||p.order<1||p.order>2147483647||typeof p.active!=='boolean'||(p.expected!==null&&(typeof p.expected!=='string'||p.expected.length>64||!Number.isFinite(Date.parse(p.expected)))))throw Error('INVALID');
  return {kind:'group',buCode:p.buCode,code:p.code,name:p.name.trim(),order:p.order,active:p.active,expected:p.expected};
 }
 if(p.kind==='membership'&&key(p.departmentCode)&&(p.groupCode===null||key(p.groupCode))&&(p.expected===null||(typeof p.expected==='string'&&/^[1-9][0-9]{0,18}$/.test(p.expected))))return {kind:'membership',buCode:p.buCode,departmentCode:p.departmentCode,groupCode:p.groupCode,expected:p.expected};
 throw Error('INVALID');
}
