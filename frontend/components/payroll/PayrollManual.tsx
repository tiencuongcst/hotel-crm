'use client';

import {useEffect,useState} from 'react';
import styles from './PayrollManual.module.css';
import type {ManualAccess} from '../../lib/payroll-manual';

type Option={bu_code:string;bu_name:string;payroll_month:string;department_code:string;department_name:string};
type Person={employee_code:string;full_name:string;department_code:string};
type Revision={employee_code:string;revision_no:number;note:string|null};
type Daily=Revision&{work_date:string;ot_hours:number|null;adjusted_work_days:number|null};
type Monthly=Revision&{turn_down_count:number|null;night_shift_manual:number|null;holiday_workdays:number|null};
type Score=Revision&{svc_1:number|null;svc_2:number|null;change_reason?:string;created_at?:string};
type SvcAction='submit'|'lock'|'review'|'final';
type SvcStage='draft'|'submitted'|'locked'|'reviewed'|'final';
type ScorePair=Pick<Score,'svc_1'|'svc_2'>;
type AuditMilestone={actor:string;recorded_at:string;rows:Record<string,ScorePair>};
type HiddenScoreData={stage:'submitted';hidden:true;round_no?:number;rows:Pick<Person,'employee_code'|'full_name'>[]};
type VisibleScoreData={rows:(Score&Person)[];closed?:boolean;missing_score_count?:number;
 stage:SvcStage;hidden:false;can_edit?:boolean;next_action?:SvcAction;round_no?:number;can_reopen?:boolean;
 admin_adjustment?:boolean;can_reopen_admin?:boolean;
 previous_rounds?:{round_no:number;stage:SvcStage;reason:string;reopened_at:string;actor:string}[];
 audit?:Partial<Record<'locked'|'reviewed'|'final',AuditMilestone>>;
};
type ScoreData=HiddenScoreData|VisibleScoreData;
const stageLabels={draft:'Chưa nộp',submitted:'Đã nộp',locked:'HRM đang kiểm tra · Chưa chốt',
 reviewed:'HRM đã chốt · Chờ ADMIN',final:'Đã chốt cuối cùng'};
const actionLabels={submit:'Nộp SVC',lock:'Tiếp nhận và khóa để audit',review:'Chốt và gửi ADMIN',final:'Chốt cuối cùng'};
const auditSteps=[{stage:'locked',label:'Điểm gốc'},{stage:'reviewed',label:'Điểm HRM đã chốt'},
 {stage:'final',label:'Điểm chốt cuối'}] as const;
const auditDate=new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'});

type WorkData={
 roster:(Person&{eligible_dates?:string[]})[];daily:Daily[];monthly:Monthly[];
 night_shift_auto:{employee_code:string;night_shift_auto:number}[];
 registrations:{employee_code:string;work_date:string;shift_code:string;is_leave:boolean}[];
};
type ReopenAction='reopen'|'reopen_admin';
type Submit=(action:'work'|'svc'|ReopenAction|SvcAction,change?:object)=>Promise<void>;

const endpoint='/api/payroll/manual';
const periodKey=(option:Option)=>option.payroll_month+'|'+option.bu_code;
const numeric=(value:string)=>value.trim()===''?null:Number(value);
const failure=(e:unknown)=>e instanceof Error?e.message:'Không xử lý được yêu cầu.';
class RequestError extends Error {
 constructor(message:string,readonly code?:string){super(message);}
}
async function request<T>(query:Record<string,string>,payload?:object,signal?:AbortSignal):Promise<T>{
 const result=await fetch(endpoint+'?'+new URLSearchParams(query),{
  cache:'no-store',signal,
  ...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{}),
 });
 const data=await result.json();
 if(!result.ok)throw new RequestError(data.error||'Không xử lý được yêu cầu.',data.code);
 return data as T;
}

export default function PayrollManual({access}:{access:ManualAccess}){
 const [options,setOptions]=useState<Option[]|null>(null);
 const [error,setError]=useState('');
 const [mode,setMode]=useState(access.work?'work':'svc');
 const [period,setPeriod]=useState('');
 const [unit,setUnit]=useState('');
 const [department,setDepartment]=useState('');
 const [dirty,setDirty]=useState(false);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  void request<Option[]>({mode:'options',entryMode:mode},undefined,controller.signal).then(rows=>{
   if(!controller.signal.aborted)setOptions(rows);
  }).catch(e=>{if(!controller.signal.aborted)setError(failure(e));});
  return()=>controller.abort();
 },[mode]);
 useEffect(()=>{
  const prevent=(event:BeforeUnloadEvent)=>{if(dirty||busy){event.preventDefault();event.returnValue='';}};
  const report=(value:boolean)=>window.dispatchEvent(new CustomEvent('tgp-workforce-dirty',{detail:value}));
  report(dirty||busy);
  window.addEventListener('beforeunload',prevent);
  return()=>{window.removeEventListener('beforeunload',prevent);report(false);};
 },[dirty,busy]);

 const periods=[...new Set((options??[]).map(option=>option.payroll_month))].sort((a,b)=>b.localeCompare(a));
 const selectedPeriod=periods.includes(period)?period:periods[0];
 const periodOptions=(options??[]).filter(option=>option.payroll_month===selectedPeriod);
 const units=[...new Map(periodOptions.map(option=>[option.bu_code,option])).values()];
 const selected=units.find(option=>option.bu_code===unit)??units[0];
 const departments=periodOptions.filter(option=>option.bu_code===selected?.bu_code);
 const dept=departments.find(option=>option.department_code===department)??departments[0];
 const allDepartments=mode==='work'&&department==='';
 function change(commit:()=>void){
  if(busy||(dirty&&!window.confirm('Bỏ thay đổi chưa lưu?')))return;
  setDirty(false);commit();
 }
 function switchMode(next:string){
  if(mode!==next)change(()=>{setOptions(null);setError('');setMode(next);setDepartment('');});
 }

 return <section className="panel">
  <div className="phase-tabs" role="group" aria-label="Nghiệp vụ nhập lương">
   {access.work&&<button type="button" aria-pressed={mode==='work'} onClick={()=>switchMode('work')}>Công & tăng ca</button>}
   {access.svc&&<button type="button" aria-pressed={mode==='svc'} onClick={()=>switchMode('svc')}>SVC</button>}
  </div>
  {error&&<p role="alert">{error}</p>}
  {!options&&!error&&<p role="status">Đang tải kỳ lương…</p>}
  {options?.length===0&&<p>Chưa có kỳ lương trong phạm vi được cấp.</p>}
  {selected&&dept&&<>
   <div className="phase-filter">
    <label>Kỳ lương<select disabled={busy} value={selectedPeriod} onChange={e=>change(()=>{
     setPeriod(e.target.value);setUnit('');setDepartment('');
    })}>
     {periods.map(month=><option key={month} value={month}>{month.slice(5,7)}/{month.slice(0,4)}</option>)}
    </select></label>
    <label>BU<select disabled={busy} value={selected.bu_code} onChange={e=>change(()=>{
     setUnit(e.target.value);setDepartment('');
    })}>
     {units.map(option=><option key={option.bu_code} value={option.bu_code}>{option.bu_code} — {option.bu_name}</option>)}
    </select></label>
    <label>Bộ phận<select disabled={busy} value={allDepartments?'':dept.department_code} onChange={e=>change(()=>setDepartment(e.target.value))}>
     {mode==='work'&&<option value="">Tất cả bộ phận</option>}
     {departments.map(option=><option key={option.department_code} value={option.department_code}>{option.department_name}</option>)}
    </select></label>
   </div>
   <Inputs key={mode+'|'+periodKey(selected)+'|'+(allDepartments?'all':dept.department_code)} mode={mode}
    option={dept} workDepartments={allDepartments?departments:[dept]} busy={busy} dirty={dirty} onBusy={setBusy} onDirty={setDirty} change={change}/>
  </>}
 </section>;
}

function Inputs({mode,option,workDepartments,busy,dirty,onBusy,onDirty,change}:{
 mode:string;option:Option;workDepartments:Option[];busy:boolean;dirty:boolean;
 onBusy:(value:boolean)=>void;onDirty:(value:boolean)=>void;change:(commit:()=>void)=>void;
}){
 const [data,setData]=useState<ScoreData|WorkData|null>(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
 const [history,setHistory]=useState<{person:Person;rows:Score[]}|null>(null);
 const {bu_code:bu,payroll_month:month,department_code:department}=option;
 useEffect(()=>{
  const controller=new AbortController();
  void request<ScoreData|WorkData>({mode,bu,month,department},undefined,controller.signal).then(result=>{
   if(!controller.signal.aborted)setData(result);
  }).catch(e=>{if(!controller.signal.aborted)setError(failure(e));});
  return()=>controller.abort();
 },[mode,bu,month,department,revision]);

 const scores=data&&'rows' in data?data:null;
 const work=data&&'roster' in data?data:null;
 const round=scores?.round_no??1;
 const hidden=scores?.hidden;
 const watchForStatus=!!scores&&(scores.hidden||(!scores.audit&&
  (scores.stage==='draft'||scores.stage==='submitted')));

 useEffect(()=>{
  if(!watchForStatus||busy)return;
  const controller=new AbortController();
  let checking=false;
  function refreshStatus(){
   if(document.hidden||checking)return;
   checking=true;
   void request<ScoreData>({mode:'svc',bu,month,department},undefined,controller.signal).then(result=>{
    if(!controller.signal.aborted&&(!!result.hidden!==!!hidden||(result.round_no??1)!==round)){
     setData(result);setHistory(null);onDirty(false);setError('');setNotice('');
    }
   }).catch(()=>{}).finally(()=>{checking=false;});
  }
  const timer=window.setInterval(refreshStatus,10000);
  window.addEventListener('focus',refreshStatus);
  return()=>{
   controller.abort();window.clearInterval(timer);window.removeEventListener('focus',refreshStatus);
  };
 },[watchForStatus,busy,bu,month,department,hidden,round,onDirty]);

 const submit:Submit=async (action,entry)=>{
  onBusy(true);setError('');setNotice('');
  try{
   const payload=action==='reopen'||action==='reopen_admin'?{...entry,stage:scores?.stage}:entry?{changes:entry}:{};
   await request({}, {action,bu,month,department,...(action==='work'?{}:{round}),...payload});
   onDirty(false);setHistory(null);setData(null);setRevision(i=>i+1);
   setNotice(action==='reopen_admin'?'Đã mở vòng để ADMIN điều chỉnh điểm SVC.':action==='reopen'?'Đã mở vòng SVC mới để HOD sửa và nộp lại.':'Đã lưu dữ liệu.');
  }catch(e){
   setError(failure(e));
   if(e instanceof RequestError&&(e.code==='SVC_STAGE_CHANGED'||e.code==='SVC_ROUND_CHANGED'||e.code==='SVC_FINAL_REQUIRES_OTHER_REVIEWER'||
    (action==='svc'&&e.code==='SVC_EDIT_UNAVAILABLE'))){
    onDirty(false);setHistory(null);setData(null);setRevision(i=>i+1);
   }
  }finally{onBusy(false);}
 };
 async function loadHistory(person:Person){
  onBusy(true);setHistory(null);
  try{
   const rows=await request<Score[]>({mode:'history',bu,month,department,employee:person.employee_code});
   setHistory({person,rows});
  }
  catch(e){setError(failure(e));}finally{onBusy(false);}
 }


 return <>
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!data&&!error&&<p role="status">Đang tải danh sách…</p>}
  {error&&<button type="button" className="phase-secondary" disabled={busy} onClick={()=>change(()=>{setError('');setData(null);setRevision(i=>i+1);})}>Tải lại</button>}
  {scores?.hidden&&<SubmittedScoreRoster rows={scores.rows} round={round}/>}
  {scores&&!scores.hidden&&<>
   <ScoreOverview key={round} scores={scores} busy={busy} dirty={dirty} onDirty={onDirty} submit={submit} onHistory={loadHistory}/>
   {history&&<section className={styles.svcHistory} aria-label="Lịch sử điểm">
    <div className="phase-actions"><strong>Lịch sử điểm · {history.person.full_name}</strong>
     <button type="button" className="phase-secondary" onClick={()=>setHistory(null)}>Đóng lịch sử</button>
    </div>
    {history.rows.length===0?<p>Chưa có phiên bản điểm.</p>:<div className="tablewrap"><table>
     <thead><tr><th>Phiên bản</th><th>Incentive</th><th>KPI</th><th>Lý do</th><th>Ghi chú</th></tr></thead>
     <tbody>{history.rows.map(row=><tr key={row.revision_no}>
      <td>{row.revision_no}</td><td>{row.svc_1??'—'}</td><td>{row.svc_2??'—'}</td>
      <td>{row.change_reason??'—'}</td><td>{row.note??'—'}</td>
     </tr>)}</tbody>
    </table></div>}
   </section>}
  </>}
  {work&&<WorkMatrix data={work} month={month} departments={workDepartments}
   busy={busy} dirty={dirty} onDirty={onDirty} submit={submit}/>}
 </>;
}

function SubmittedScoreRoster({rows,round}:{rows:HiddenScoreData['rows'];round:number}){
 return <>
  <div className={styles.svcToolbar}><strong>Vòng {round} · Đã nộp</strong></div>
  {rows.length>0&&<div className="tablewrap"><table className={styles.svcTable}>
   <thead><tr><th scope="col">Mã NV</th><th scope="col">Họ và tên</th>
    <th scope="col">Incentive</th><th scope="col">KPI</th></tr></thead>
   <tbody>{rows.map(row=><tr key={row.employee_code}>
    <th scope="row">{row.employee_code}</th><td>{row.full_name}</td>
    <td>Đã nộp</td><td>Đã nộp</td>
   </tr>)}</tbody>
  </table></div>}
 </>;
}

type FormProps={busy:boolean;dirty:boolean;onDirty:(value:boolean)=>void;submit:Submit};
type ScoreDraft={svc_1:string;svc_2:string;note:string;change_reason:string};
const scoreFields=['svc_1','svc_2'] as const;
const scoreDraft=(row:Score):ScoreDraft=>({
 svc_1:String(row.svc_1??''),svc_2:String(row.svc_2??''),note:row.note??'',change_reason:'',
});

function ScoreOverview({scores,busy,dirty,onDirty,submit,onHistory}:FormProps&{
 scores:VisibleScoreData;onHistory:(person:Person)=>Promise<void>;
}){
 const [drafts,setDrafts]=useState<Record<string,ScoreDraft>>({});
 const [reopenAction,setReopenAction]=useState<ReopenAction|null>(null);
 const [reopenReason,setReopenReason]=useState('');
 const canReopenSelected=reopenAction==='reopen_admin'?scores.can_reopen_admin:scores.can_reopen;
 const action=scores.next_action;
 const missing=scores.missing_score_count??0;
 const columns=scores.audit?auditSteps:[];
 const canEdit=scores.can_edit===true;
 const changes=scores.rows.filter(row=>drafts[row.employee_code]);
 const needsReason=(row:Score)=>scores.closed===true||row.revision_no>0;
 function edit(row:Score,field:keyof ScoreDraft,value:string){
  const key=row.employee_code;
  const original=scoreDraft(row);
  const next={...(drafts[key]??original),[field]:value};
  const updated={...drafts};
  if(next.svc_1===original.svc_1&&next.svc_2===original.svc_2&&next.note===original.note)delete updated[key];
  else updated[key]=next;
  setDrafts(updated);onDirty(Object.keys(updated).length>0);
 }
 function confirmAction(next:SvcAction){
  const details=next==='lock'?' Sau khi khóa, người nộp chỉ thấy Đã nộp trong ô điểm.':
   next==='review'?' Sau khi chốt, bảng điểm sẽ được gửi sang bước ADMIN.':
   next==='final'?' Sau khi chốt cuối cùng, bảng điểm sẽ chỉ đọc.':'';
  const warning=missing?' Còn '+missing+' nhân viên thiếu điểm.':'';
  if(window.confirm(actionLabels[next]+'?'+details+warning))void submit(next);
 }
 return <form onSubmit={event=>{
  event.preventDefault();
  if(!canEdit||busy||!changes.length)return;
  void submit('svc',changes.map(row=>{
   const change=drafts[row.employee_code];
   return {employee_code:row.employee_code,expected_revision:row.revision_no,
    svc_1:numeric(change.svc_1),svc_2:numeric(change.svc_2),note:change.note.trim()||null,
    change_reason:change.change_reason.trim()||null};
  }));
 }}>
  <div className={styles.svcToolbar}>
   <div className={styles.svcStatus}>
    <strong>Vòng {scores.round_no??1} · {scores.audit&&scores.stage==='submitted'?'HOD đã nộp · HRM chưa chốt':
     scores.stage==='reviewed'&&scores.admin_adjustment?'ADMIN đang điều chỉnh':
     scores.stage==='draft'&&(scores.round_no??1)>1?'Đã mở lại để HOD sửa':stageLabels[scores.stage]}</strong><span>{missing} nhân viên thiếu điểm</span>
   </div>
   <div className={styles.svcActions}>
    {canEdit&&<button type="submit" className="phase-secondary" disabled={busy||!dirty}>Lưu điểm SVC</button>}
    {action&&<button type="button" className={styles.svcSubmit}
     disabled={busy||dirty||!scores.rows.length} onClick={()=>confirmAction(action)}>{actionLabels[action]}</button>}
    {scores.can_reopen_admin&&reopenAction===null&&<button type="button" className={styles.svcSubmit}
     disabled={busy||dirty} onClick={()=>setReopenAction('reopen_admin')}>ADMIN trực tiếp sửa</button>}
    {scores.can_reopen&&reopenAction===null&&<button type="button" className="phase-secondary"
     disabled={busy||dirty} onClick={()=>setReopenAction('reopen')}>Trả lại HOD để sửa</button>}
   </div>
   {canReopenSelected&&reopenAction&&<div className="phase-actions">
    <label>{reopenAction==='reopen_admin'?'Lý do ADMIN điều chỉnh':'Lý do mở vòng mới'} <input value={reopenReason} maxLength={4000} disabled={busy}
     onChange={event=>setReopenReason(event.target.value)}/></label>
    <button type="button" className={styles.svcSubmit} disabled={busy||dirty||!reopenReason.trim()}
     onClick={()=>void submit(reopenAction,{reason:reopenReason.trim()})}>Mở vòng mới</button>
    <button type="button" className="phase-secondary" disabled={busy} onClick={()=>{setReopenAction(null);setReopenReason('');}}>Hủy</button>
   </div>}
   {scores.stage==='submitted'&&scores.audit&&!action&&
    <small className={styles.svcSaveHint}>Tiếp nhận yêu cầu kỳ DRAFT và quyền Khóa SVC để audit trong bộ phận này.</small>}
   {action==='submit'&&dirty&&<small className={styles.svcSaveHint}>Lưu điểm trước khi nộp.</small>}
  </div>
  {!!scores.previous_rounds?.length&&<details className={styles.svcHistory}>
   <summary>Lịch sử các vòng SVC</summary>
   <ul>{scores.previous_rounds.map(round=><li key={round.round_no}>
    <strong>Vòng {round.round_no} · {stageLabels[round.stage]}</strong>
    <div>{round.actor} mở lại lúc {auditDate.format(new Date(round.reopened_at))} · {round.reason}</div>
   </li>)}</ul>
  </details>}
  {scores.rows.length===0?<p>Bộ phận chưa có nhân viên trong danh sách kỳ này.</p>:
   <div className="tablewrap"><table className={styles.svcTable}>
    <thead><tr><th scope="col">Mã NV</th><th scope="col">Họ và tên</th><th scope="col">Incentive</th><th scope="col">KPI</th>
     <th scope="col">Ghi chú</th>{canEdit&&<th scope="col">Lý do điều chỉnh</th>}
     {columns.map(({stage,label})=>{
      const milestone=scores.audit?.[stage];
      return <th key={stage} scope="col">{label}{milestone&&<small style={{display:'block',fontWeight:'normal'}}>
       {milestone.actor} · {auditDate.format(new Date(milestone.recorded_at))}
      </small>}</th>;
     })}
     <th scope="col">Lịch sử</th>
    </tr></thead>
    <tbody>{scores.rows.map(row=>{
     const draft=drafts[row.employee_code]??scoreDraft(row);
     const requireReason=!!drafts[row.employee_code]&&needsReason(row);
     return <tr key={row.employee_code}>
      <th scope="row">{row.employee_code}</th><td>{row.full_name}</td>
      {scoreFields.map((field,index)=><td key={field}>{canEdit?
       <input aria-label={(index===0?'Incentive':'KPI')+' · '+row.employee_code}
        type="number" min="0" max="100" step="any" value={draft[field]} disabled={busy}
        onChange={e=>edit(row,field,e.target.value)}/>:row[field]??'—'}</td>)}
      <td>{canEdit?<input aria-label={'Ghi chú · '+row.employee_code} value={draft.note} maxLength={4000}
       disabled={busy} onChange={e=>edit(row,'note',e.target.value)}/>:row.note??'—'}</td>
      {canEdit&&<td>{needsReason(row)?<input aria-label={'Lý do điều chỉnh · '+row.employee_code}
       value={draft.change_reason} maxLength={4000} disabled={busy||!drafts[row.employee_code]} required={requireReason}
       pattern=".*\S.*" onChange={e=>edit(row,'change_reason',e.target.value)}/>: '—'}</td>}
      {columns.map(({stage})=>{
       const score=scores.audit?.[stage]?.rows[row.employee_code];
       return <td key={stage}>{score?(score.svc_1??'—')+' / '+(score.svc_2??'—'):'—'}</td>;
      })}
      <td><button type="button" className="phase-secondary" aria-label={'Lịch sử điểm · '+row.employee_code}
       disabled={busy} onClick={()=>void onHistory(row)}>Xem</button></td>
     </tr>;
    })}</tbody>
   </table></div>}
 </form>;
}

type DayDraft = {employee_code:string;kind:'DAILY';work_date:string;expected_revision:number;value:string;note:string};
const monthlyFields = [
 {key:'turn_down_count',label:'Turndown',max:2147483647,step:'1'},
 {key:'night_shift_manual',label:'N bổ sung',max:2147483647,step:'1'},
 {key:'holiday_workdays',label:'Công lễ',max:100000,step:'any'},
] as const;
type MonthlyField = (typeof monthlyFields)[number]['key'];
type MonthDraft = Record<MonthlyField,string>&{employee_code:string;kind:'MONTHLY';expected_revision:number;note:string};
type Draft = DayDraft|MonthDraft;

function WorkMatrix({data,month,departments,busy,dirty,onDirty,submit}:FormProps&{
 data:WorkData;month:string;departments:Option[];
}){
 const [drafts,setDrafts]=useState<Record<string,Draft>>({});
 const [active,setActive]=useState<{person:Person;date:string}|null>(null);
 const days=Array.from({length:new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate()},(_,i)=>{
  const date=month.slice(0,8)+String(i+1).padStart(2,'0');
  const weekday=new Date(date+'T00:00:00Z').getUTCDay();
  return {date,number:i+1,weekday,dayLabel:weekday?'T'+(weekday+1):'CN'};
 });
 const dayKey=(employee:string,date:string)=>employee+'|'+date;
 const daily=new Map(data.daily.map(row=>[dayKey(row.employee_code,row.work_date),row]));
 const registrations=new Map(data.registrations.map(row=>[dayKey(row.employee_code,row.work_date),row]));
 const monthly=new Map(data.monthly.map(row=>[row.employee_code,row]));
 const nightAuto=new Map(data.night_shift_auto.map(row=>[row.employee_code,row.night_shift_auto]));
 const hasHoliday=new Set(data.registrations.filter(row=>row.shift_code==='NL').map(row=>row.employee_code));
 function initialDay(employee:string,date:string):DayDraft{
  const row=daily.get(dayKey(employee,date));
  return {kind:'DAILY',employee_code:employee,work_date:date,expected_revision:row?.revision_no??0,
   value:row?.adjusted_work_days!=null?'#'+row.adjusted_work_days:String(row?.ot_hours??''),note:row?.note??''};
 }
 function initialMonth(employee:string):MonthDraft{
  const row=monthly.get(employee);
  return {kind:'MONTHLY',employee_code:employee,expected_revision:row?.revision_no??0,
   turn_down_count:String(row?.turn_down_count??''),night_shift_manual:String(row?.night_shift_manual??''),
   holiday_workdays:String(row?.holiday_workdays??''),note:row?.note??''};
 }
 function edit(key:string,next:Draft,initial:Draft){
  const updated={...drafts};
  if(JSON.stringify(next)===JSON.stringify(initial))delete updated[key];
  else updated[key]=next;
  setDrafts(updated);onDirty(Object.keys(updated).length>0);
 }
 function validate(row:Draft){
  if(row.kind==='DAILY'){
   const entry=row.value.trim(),adjustment=entry.startsWith('#');
   const registration=registrations.get(dayKey(row.employee_code,row.work_date));
   if(entry&&!/^#?\d+(\.\d+)?$/.test(entry))return 'Nhập giờ OT hoặc công dạng #0.875.';
   if(entry&&!registration)return 'Cần đăng ký ca làm hoặc nghỉ trước khi nhập.';
   if(adjustment&&registration?.is_leave)return 'Ngày nghỉ chỉ nhận giờ OT.';
   if(adjustment&&Number(entry.slice(1))>1)return 'Công điều chỉnh không vượt quá 1 ngày.';
   if(!adjustment&&Number(entry)>24)return 'Giờ OT không vượt quá 24.';
   if((adjustment||row.expected_revision>0)&&!row.note.trim())return 'Cần nhập lý do theo ngày.';
  }else{
   for(const field of monthlyFields){
    const value=row[field.key];
    if((value&&!(field.step==='1'?/^\d+$/:/^\d+(\.\d+)?$/).test(value))||Number(value)>field.max)return field.label+' không hợp lệ.';
   }
   if((row.expected_revision>0||Number(row.night_shift_manual)>0||Number(row.holiday_workdays)>0)&&!row.note.trim()){
    return 'Cần nhập lý do bổ sung theo tháng.';
   }
  }
  return '';
 }
 const issues=new Map(Object.entries(drafts).map(([key,row])=>[key,validate(row)] as const).filter(([,error])=>error));
 const activeKey=active?dayKey(active.person.employee_code,active.date):null;
 const activeInitial=active?initialDay(active.person.employee_code,active.date):null;
 const activeDay=activeKey?(drafts[activeKey] as DayDraft|undefined)??activeInitial:null;
 const groups=departments.map(dept=>({dept,people:data.roster.filter(person=>person.department_code===dept.department_code)}))
  .filter(group=>group.people.length>0);
 if(!groups.length)return <p>Bộ phận chưa có nhân viên trong danh sách kỳ này.</p>;
 let sequence=0;
 return <form onSubmit={event=>{
  event.preventDefault();
  if(!dirty||busy||issues.size)return;
  const payload=Object.values(drafts).map(row=>row.kind==='DAILY'?{
   ...row,value:row.value.trim()||null,note:row.note.trim()||null,
  }:{
   ...row,note:row.note.trim()||null,turn_down_count:numeric(row.turn_down_count),
   night_shift_manual:numeric(row.night_shift_manual),holiday_workdays:numeric(row.holiday_workdays),
  });
  void submit('work',payload);
 }}>
  <p className={styles.instructions}>Nhập giờ OT bằng số, công thực nhận bằng <strong>#0.875</strong>.
   Ô chưa đăng ký ca được khóa. Ca đêm đã ghi mã N được tính tự động.</p>
  <div className="phase-actions">
   <button type="submit" className="phase-primary" disabled={!dirty||busy||issues.size>0}>Lưu dữ liệu công</button>
   <button type="button" className="phase-secondary" disabled={!dirty||busy} onClick={()=>{
    if(!window.confirm('Hủy các thay đổi công và OT chưa lưu?'))return;
    setDrafts({});setActive(null);onDirty(false);
   }}>Hủy chỉnh sửa</button>
   <span aria-live="polite">{Object.keys(drafts).length} dòng dữ liệu thay đổi{issues.size>0&&' · '+issues.size+' dòng cần kiểm tra'}</span>
  </div>
  <div className={styles.detail}>
   {active&&activeDay&&activeKey&&activeInitial?<label>
    Ghi chú / lý do theo ngày · <strong>{active.person.full_name} · {active.date.split('-').reverse().join('/')}</strong>
    <input maxLength={4000} disabled={busy} value={activeDay.note}
     onChange={e=>edit(activeKey,{...activeDay,note:e.target.value},activeInitial)}/>
    {issues.get(activeKey)&&<span className={styles.issue}>{issues.get(activeKey)}</span>}
   </label>:<span>Chọn ô ngày để xem hoặc nhập ghi chú / lý do.</span>}
  </div>
  <div className={styles.scroller} tabIndex={0} role="region" aria-label="Bảng nhập công theo tháng">
   <table className={styles.matrix}>
    <thead><tr>
     <th scope="col" className={styles.identity}>STT · Mã NV · Họ và tên</th>
     {days.map(day=><th scope="col" key={day.date} className={day.weekday===0?styles.sunday:undefined}>
      {day.number}<small>{day.dayLabel}</small>
     </th>)}
     {monthlyFields.map(field=><th scope="col" key={field.key}>{field.label}</th>)}
     <th scope="col">Ghi chú / lý do tháng</th>
    </tr></thead>
    {groups.map(({dept,people})=><tbody key={dept.department_code}>
     <tr><th scope="rowgroup" className={styles.group} colSpan={days.length+5}><span data-erp-group-name>{dept.department_name}</span></th></tr>
     {people.map(person=>{
      const employee=person.employee_code;
      const initial=initialMonth(employee);
      const draft=(drafts[employee] as MonthDraft|undefined)??initial;
      const automatic=nightAuto.get(employee)??0;
      return <tr key={employee}>
       <th scope="row" className={styles.identity}><small>{++sequence} · {employee}</small>{person.full_name}</th>
       {days.map(day=>{
        const key=dayKey(employee,day.date);
        if(person.eligible_dates&&!person.eligible_dates.includes(day.date)){
         return <td key={key} title="Ngoài thời gian làm việc">—</td>;
        }
        const original=initialDay(employee,day.date);
        const cell=(drafts[key] as DayDraft|undefined)??original;
        const registration=registrations.get(key);
        const disabled=busy||(!registration&&original.expected_revision===0);
        return <td key={key} className={registration?.is_leave?styles.leave:undefined}>
         <input aria-label={employee+' · Ngày '+day.number} aria-invalid={issues.has(key)||undefined}
          title={issues.get(key)||registration?.shift_code||'Chưa đăng ký ca hoặc nghỉ'} maxLength={30}
          data-changed={!!drafts[key]} disabled={disabled} value={cell.value}
          onFocus={()=>setActive({person,date:day.date})}
          onChange={e=>edit(key,{...cell,value:e.target.value},original)}/>
         {registration&&<small>{registration.shift_code}</small>}
        </td>;
       })}
       {monthlyFields.map(field=><td key={field.key}>
        <input aria-label={employee+' · '+field.label} data-changed={draft[field.key]!==initial[field.key]}
         aria-invalid={issues.has(employee)||undefined} type="number" min="0" max={field.max} step={field.step}
         disabled={busy} value={draft[field.key]} onChange={e=>edit(employee,{...draft,[field.key]:e.target.value},initial)}/>
        {field.key==='night_shift_manual'&&<small>N tự động {automatic}</small>}
       </td>)}
       <td className={styles.monthNote}>
        <input aria-label={employee+' · Ghi chú / lý do tháng'} maxLength={4000} disabled={busy}
         data-changed={draft.note!==initial.note} value={draft.note} onChange={e=>edit(employee,{...draft,note:e.target.value},initial)}/>
        {issues.has(employee)&&<small className={styles.issue}>{issues.get(employee)}</small>}
        {Number(draft.night_shift_manual)>0&&automatic>0&&<small>Đối chiếu với các ca đã ghi N.</small>}
        {Number(draft.holiday_workdays)>0&&hasHoliday.has(employee)&&<small>Đối chiếu với các ngày đã ghi NL.</small>}
       </td>
      </tr>;
     })}
    </tbody>)}
   </table>
  </div>
 </form>;
}
