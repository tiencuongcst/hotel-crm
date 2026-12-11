import {cookies} from 'next/headers';
import {ACCESS,currentAccount} from '../../../../lib/server/auth';
import {read} from '../../../../lib/server/workforce-live';
import {canViewDepartment} from '../../../../lib/department-scope';
import {contractMonth,endsInMonth} from '../../../../lib/contract-alerts';
import {vietnamDate} from '../../../../lib/contracts';
import {organizationOrder} from '../../../../lib/organization-order';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const s=(value:unknown)=>String(value??'');
const retired=(status:unknown)=>status==='NVNV'||status==='NVNN';
const statusNames:Record<string,string>={NVHD:'Hợp đồng',NVTV:'Thử việc',NVNV:'Nghỉ việc',NVNN:'Nghỉ ngang'};
function genderName(value:unknown){
 const gender=s(value).trim().toLowerCase();
 if(['nam','male','m'].includes(gender))return 'Nam';
 if(['nữ','nu','female','f'].includes(gender))return 'Nữ';
 return gender?'Khác':'Chưa cập nhật';
}
function count(values:string[]){
 const totals=new Map<string,number>();
 for(const value of values)totals.set(value,(totals.get(value)??0)+1);
 return [...totals].map(([label,count])=>({label,count}));
}
const emptyOverview={departments:[],summaryUnits:[],birthdays:null,contracts:null,tasks:null,uniforms:null};
export async function GET(){
 try{
  const account=await currentAccount((await cookies()).get(ACCESS)?.value||'');
  if(!account||account.mustChangePassword)return reply({error:'Phiên đăng nhập không hợp lệ.'},401);
  const {grant}=account,has=(right:string)=>grant.rights.includes(right);
  const overview=has('hr.employees.view')||has('dashboard.view');
  const companyMonitoring=has('dashboard.company_monitor.view');
  const birthdays=has('hr.employees.personal.view')||has('dashboard.birthdays.view');
  const contracts=has('hr.contracts.alerts.view')||has('hr.contracts.view');
  const uniforms=has('hr.uniforms.view');
  if(!overview&&!birthdays&&!contracts&&!uniforms)return reply({...emptyOverview,overviewUnavailable:'permission'});
  const today=vietnamDate(),month=contractMonth(today,0);
  const [units,departments,companies,employees,documents,balances]=await Promise.all([
   read('business_units','bu_code,bu_name,company_code,display_order,is_active','bu_code',{is_active:'eq.true'}),
   read('departments','bu_code,department_code,department_name,display_order','bu_code,department_code',{is_active:'eq.true'}),
   read('companies','company_code,display_order','company_code'),
   read('employees','employee_code,full_name,bu_code,department_code,status,termination_date'+(overview?',gender':'')+(birthdays?',birth_date,join_date':''),'employee_code'),
   contracts?read('employee_contracts','contract_id,employee_code,contract_no,contract_type,contract_end_date,contract_status','contract_id'):Promise.resolve([]),
   uniforms?read('employee_uniform_balance','employee_code,uniform_code,in_use','employee_code,uniform_code',{in_use:'gt.0'}):Promise.resolve([]),
  ]);
  const active=new Set(units.filter(unit=>unit.is_active!==false).map(unit=>unit.bu_code));
  const order=organizationOrder(companies,units,departments);
  const allowed=departments.filter(d=>active.has(d.bu_code)&&canViewDepartment(grant,s(d.bu_code),s(d.department_code))).sort(order.compareRows);
  if(!allowed.length)return reply({...emptyOverview,overviewUnavailable:overview?'scope':'permission'});
  const summaryUnits=overview?units.filter(unit=>{
   const bu=s(unit.bu_code);
   const unitDepartments=departments.filter(d=>d.bu_code===unit.bu_code);
   if(!unitDepartments.length)return false;
   if(grant.scope.all||grant.scope.units.includes(bu))return true;
   // Bulk BU grants are stored as department grants, so use the account summary convention.
   if(unitDepartments.length<2||!unitDepartments.every(d=>canViewDepartment(grant,bu,s(d.department_code))))return false;
   const editable=grant.scope.editableDepartments??[];
   const editCount=unitDepartments.filter(d=>editable.includes(bu+s(d.department_code))).length;
   return editCount===0||editCount===unitDepartments.length;
  }).sort(order.compareRows).map(unit=>({code:s(unit.bu_code),name:s(unit.bu_name)})):[];
  const scopeIds=new Set(allowed.map(d=>s(d.bu_code)+'|'+s(d.department_code)));
  const people=employees.filter(e=>scopeIds.has(s(e.bu_code)+'|'+s(e.department_code))).sort(order.compareRows);
  const companyByBU=new Map(units.map(u=>[s(u.bu_code),s(u.company_code)]));
  const assignedCompanies=new Set(allowed.map(d=>companyByBU.get(s(d.bu_code))).filter(code=>!!code));
  const monitoredPeople=companyMonitoring?employees.filter(e=>{
   if(scopeIds.has(s(e.bu_code)+'|'+s(e.department_code)))return true;
   const company=companyByBU.get(s(e.bu_code));
   return !!company&&assignedCompanies.has(company)&&active.has(e.bu_code);
  }).sort(order.compareRows):people;
  const working=(e:typeof people[number])=>!retired(e.status)&&(!e.termination_date||s(e.termination_date)>today);
  const byCode=new Map(monitoredPeople.filter(working).map(e=>[e.employee_code,e]));
  const monthsWorked=(value:unknown)=>{
   const joined=s(value);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(joined)||joined>today)return null;
   const [year,month,day]=today.split('-').map(Number);
   const [startYear,startMonth,startDay]=joined.split('-').map(Number);
   return (year-startYear)*12+month-startMonth-Number(day<startDay);
  };
  const view=(e:typeof people[number])=>({code:s(e.employee_code),name:s(e.full_name),bu:s(e.bu_code),department:s(e.department_code)});
  const uniformTotals=new Map<unknown,number>();
  for(const row of balances)uniformTotals.set(row.employee_code,(uniformTotals.get(row.employee_code)??0)+Number(row.in_use||0));
  return reply({
   overviewUnavailable:overview?null:'permission',
   summaryUnits,
   departments:overview?allowed.map(d=>{
    const staff=people.filter(e=>e.bu_code===d.bu_code&&e.department_code===d.department_code);
    const working=staff.filter(e=>!retired(e.status)&&(!e.termination_date||s(e.termination_date)>today));
    return {key:s(d.bu_code)+'|'+s(d.department_code),bu:s(d.bu_code),name:s(d.department_name),total:staff.length,working:working.length,
     statuses:count(staff.map(e=>statusNames[s(e.status)]||s(e.status)||'Chưa cập nhật')),
     genders:count(working.map(e=>genderName(e.gender)))};
   }):[],
   companyMonitoring,
   birthdays:birthdays?monitoredPeople.filter(e=>working(e)&&(!e.join_date||s(e.join_date)<=today)&&s(e.birth_date).slice(5,7)===month.slice(5,7))
    .map(e=>({...view(e),date:s(e.birth_date).slice(8,10)+'/'+month.slice(5,7),monthsWorked:monthsWorked(e.join_date)})).sort((a,b)=>a.date.localeCompare(b.date)):null,
   contracts:contracts?documents.filter(d=>byCode.has(d.employee_code)&&endsInMonth(d,month)&&['active','expired'].includes(s(d.contract_status))).map(d=>({
    ...view(byCode.get(d.employee_code)!),id:s(d.contract_id),date:s(d.contract_end_date),number:s(d.contract_no),status:s(d.contract_status),
   })).sort((a,b)=>a.date.localeCompare(b.date)):null,
   uniforms:uniforms?monitoredPeople.flatMap(e=>{
    const inUse=uniformTotals.get(e.employee_code)??0;
    return inUse>0?[{...view(e),inUse}]:[];
   }):null,
   tasks:uniforms||contracts?people.filter(e=>retired(e.status)&&(!e.termination_date||s(e.termination_date)<=today)).flatMap(e=>{
    const pending=[];
    const total=uniformTotals.get(e.employee_code)??0;
    if(total>0)pending.push('Thu hồi '+total+' đồng phục');
    if(documents.some(d=>d.employee_code===e.employee_code&&d.contract_status==='active'))pending.push('Đã nghỉ việc · hợp đồng vẫn ghi “Hiệu lực”');
    return pending.length?[{...view(e),date:s(e.termination_date),pending}]:[];
   }):null,
  });
 }catch{return reply({error:'Không tải được tổng quan. Vui lòng thử lại.'},503);}
}
