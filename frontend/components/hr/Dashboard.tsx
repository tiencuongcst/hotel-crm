'use client';
import {useEffect,useState} from 'react';

type Section='staff'|'contracts'|'tasks'|'birthdays'|'uniforms';

type Counts={label:string;count:number}[];
type Person={code:string;name:string;bu:string;department:string;date:string};
type Data={
 companyMonitoring?:boolean;
 uniforms?:{code:string;name:string;bu:string;department:string;inUse:number}[]|null;
 overviewUnavailable?:'permission'|'scope'|null;
 summaryUnits?:{code:string;name:string}[];
 departments:{key:string;bu:string;name:string;total:number;working:number;statuses:Counts;genders:Counts}[];
 birthdays:(Person&{monthsWorked?:number|null})[]|null;
 contracts:(Person & {id:string;number:string;status:string})[]|null;
 tasks:(Person & {pending:string[]})[]|null;
};
const statusLabels:Record<string,string>={active:'Hiệu lực',expired:'Hết hạn',terminated:'Đã chấm dứt'};
const dashboardDate=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'});
const displayDate=(date:string)=>/^\d{4}-\d{2}-\d{2}$/.test(date)?date.split('-').reverse().join('/'):date||'—';
function list(counts:Counts){return counts.map(item=>item.label+' '+item.count).join(' · ')||'—';}
function ScopeSummary({departments,summaryUnits=[],contracts,tasks,birthdays}:Data){
 const unitNames=new Map(summaryUnits.map(unit=>[unit.code,unit.name]));
 const rows=new Map<string,{name:string;bu:string;working:number;total:number;contracts:number;tasks:number;birthdays:number}>();
 const departmentGroups=new Map<string,string>();
 for(const department of departments){
  const unitName=unitNames.get(department.bu);
  const key=unitName?'bu:'+department.bu:department.key;
  const row=rows.get(key)??{name:unitName||department.name,bu:department.bu,working:0,total:0,contracts:0,tasks:0,birthdays:0};
  row.working+=department.working;
  row.total+=department.total;
  rows.set(key,row);
  departmentGroups.set(department.key,key);
 }
 const indicators={contracts,tasks,birthdays};
 for(const indicator of ['contracts','tasks','birthdays'] as const){
  for(const item of indicators[indicator]??[]){
   const key=departmentGroups.get(item.bu+'|'+item.department);
   const row=key?rows.get(key):undefined;
   if(row)row[indicator]++;
  }
 }
 const unitCount=[...rows.keys()].filter(key=>key.startsWith('bu:')).length;
 const groupName=unitCount===0?'bộ phận':unitCount===rows.size?'BU':'phạm vi quản lý';
 return <section className="overview-summary" aria-labelledby="overview-summary-title">
  <h2 id="overview-summary-title">Chỉ số theo {groupName}</h2>
  <div className="tablewrap">
   <table>
    <thead><tr><th scope="col">{groupName==='BU'?'Đơn vị':groupName==='bộ phận'?'Bộ phận':'Đơn vị / Bộ phận'}</th>
     <th scope="col">Đang làm</th><th scope="col">Hồ sơ</th>
     {contracts&&<th scope="col">HĐ đến hạn</th>}
     {tasks&&<th scope="col">NVNV cần xử lý</th>}
     {birthdays&&<th scope="col">Sinh nhật</th>}
    </tr></thead>
    <tbody>{[...rows].map(([key,row])=><tr key={key}>
     <th scope="row"><span>{row.bu}</span> {row.name}</th>
     <td className="overview-working">{row.working}</td><td>{row.total}</td>
     {contracts&&<td>{row.contracts}</td>}
     {tasks&&<td>{row.tasks}</td>}
     {birthdays&&<td>{row.birthdays}</td>}
    </tr>)}</tbody>
   </table>
  </div>
 </section>;
}
export default function Dashboard({name}:{name:string}){
 const [expanded,setExpanded]=useState<Section|null>(null);
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setError('');
  fetch('/api/hr/dashboard',{signal:controller.signal}).then(async response=>{
   const body=await response.json();if(!response.ok)throw Error(body.error);
   if(!controller.signal.aborted)setData(body);
  }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return()=>controller.abort();
 },[attempt]);
 if(error)return <section className="panel"><p role="alert">{error}</p><button className="phase-secondary" onClick={()=>setAttempt(n=>n+1)}>Thử lại</button></section>;
 if(!data)return <p role="status">Đang tải tổng quan…</p>;
 const {departments,contracts,tasks,birthdays,uniforms,companyMonitoring,overviewUnavailable}=data;
 const unavailableMessage=overviewUnavailable==='permission'?'Tài khoản chưa có quyền Xem Trang chủ.':
  overviewUnavailable==='scope'?'Tài khoản chưa có BU hoặc bộ phận đang hoạt động trong phạm vi quản lý.':
  'Chưa có dữ liệu trong phạm vi được cấp.';
 const working=departments.reduce((sum,d)=>sum+d.working,0);
 const total=departments.reduce((sum,d)=>sum+d.total,0);
 const cards:{id:Section;title:string;count:number;caption:string}[]=[];
 if(departments.length)cards.push({id:'staff',title:'Tổng quan nhân sự',count:working,caption:`Đang làm việc · ${total} hồ sơ · ${departments.length} bộ phận`});
 if(contracts)cards.push({id:'contracts',title:'Hợp đồng đến hạn',count:contracts.length,caption:'Tháng này'});
 if(tasks)cards.push({id:'tasks',title:'Xử lý hồ sơ NVNV',count:tasks.length,caption:'Hồ sơ cần xử lý'});
 if(uniforms)cards.push({id:'uniforms',title:'Đồng phục đang sử dụng',count:uniforms.length,caption:'Nhân viên còn giữ đồng phục'});
 if(birthdays)cards.push({id:'birthdays',title:'Sinh nhật',count:birthdays.length,caption:'Tháng này'});
 return <div className="overview">
  <div className="overview-intro">
   <h2>Xin chào, {name}!</h2>
   <p>{dashboardDate.format(new Date())}</p>
  </div>
  {!departments.length&&!(companyMonitoring&&cards.length)&&<section className="panel overview-detail" aria-label="Tổng quan nhân sự">
   <h2>Tổng quan nhân sự</h2>
   <p>{unavailableMessage}</p>
  </section>}
  {cards.length>0&&<div className="overview-cards" role="group" aria-label="Tổng quan trang chủ">
   {cards.map(card=><button key={card.id} type="button" className={'overview-card overview-card-'+card.id}
    aria-expanded={expanded===card.id} aria-controls={'overview-'+card.id}
    onClick={()=>setExpanded(current=>current===card.id?null:card.id)}>
    <span className="overview-card-title">{card.title}<span aria-hidden="true">{expanded===card.id?'−':'+'}</span></span>
    <strong>{card.count}</strong><small>{card.caption}</small>
   </button>)}
  </div>}
  {cards.map(card=><section key={card.id} id={'overview-'+card.id} className="panel overview-detail"
   hidden={expanded!==card.id} aria-labelledby={'overview-title-'+card.id}>
   {expanded===card.id&&<>
    <h2 id={'overview-title-'+card.id}>{card.title}</h2>
    {card.id==='staff'&&<div className="tablewrap"><table><thead><tr><th>Bộ phận</th><th>Đang làm</th><th>Tình trạng hồ sơ</th><th>Giới tính đang làm</th></tr></thead>
     <tbody>{departments.map(d=><tr key={d.key}><td>{d.bu} · {d.name}</td><td>{d.working}</td><td>{list(d.statuses)}</td><td>{list(d.genders)}</td></tr>)}</tbody>
    </table></div>}
    {card.id==='contracts'&&contracts&&(contracts.length?<ul>{contracts.map(e=><li key={e.id}>
     <strong>{e.name}</strong><span>{e.bu} · {displayDate(e.date)} · {statusLabels[e.status]??e.status}</span>
    </li>)}</ul>:<p>Không có hợp đồng đến hạn trong tháng.</p>)}
    {card.id==='tasks'&&tasks&&(tasks.length?<ul>{tasks.map(e=><li key={e.code}>
     <strong>{e.name} · {e.bu}</strong><span>{e.pending.join(' · ')}</span>
    </li>)}</ul>:<p>Không có hồ sơ cần xử lý.</p>)}
    {card.id==='uniforms'&&uniforms&&(uniforms.length?<div className="tablewrap"><table>
     <thead><tr><th>Mã NV</th><th>Họ và tên</th><th>BU</th><th>Bộ phận</th><th>Đang giữ</th></tr></thead>
     <tbody>{uniforms.map(e=><tr key={e.code}><td>{e.code}</td><td>{e.name}</td>
      <td>{e.bu}</td><td>{e.department}</td><td>{e.inUse}</td></tr>)}</tbody>
    </table></div>:<p>Không có nhân viên đang giữ đồng phục trong phạm vi theo dõi.</p>)}
    {card.id==='birthdays'&&birthdays&&(birthdays.length?<ul>{birthdays.map(e=><li key={e.code}>
     <strong>{e.name}</strong><span>{e.bu} · {e.date}{e.monthsWorked!=null&&<> · {e.monthsWorked} tháng làm việc</>}</span>
    </li>)}</ul>:<p>Không có sinh nhật trong tháng.</p>)}
   </>}
  </section>)}
  {departments.length>0&&<ScopeSummary {...data}/>}
 </div>;
}
