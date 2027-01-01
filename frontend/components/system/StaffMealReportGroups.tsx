'use client';
import {useEffect,useRef,useState} from 'react';
import {UiActionButton,UiActions,UiTableFrame} from '../ui/UiLayout';
import {SetupStatus,SetupStatusSwitch} from './SetupStatus';
import type {ReportGroup,ReportGroupAction,ReportGroupData} from '../../lib/staff-meal-report-groups';
import styles from './StaffMealOrganization.module.css';
type Unit={code:string;name:string;active:boolean};
export function useStaffMealReportGroups(enabled:boolean){
 const [data,setData]=useState<ReportGroupData|null>(null),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 async function reload(){
  setLoading(true);setError('');
  try{const r=await fetch('/api/system/staff-meal-report-groups',{cache:'no-store'});const b=await r.json();if(!r.ok||!Array.isArray(b.groups)||!Array.isArray(b.memberships))throw Error(b.error||'Không tải được nhóm báo cáo.');setData(b);return true;}
  catch(e){setError(e instanceof Error?e.message:'Không tải được nhóm báo cáo.');return false;}finally{setLoading(false);}
 }
 useEffect(()=>{if(enabled)void reload();else{setData(null);setError('');}},[enabled]);
 async function save(action:ReportGroupAction){
  if(lock.current||loading||error)throw Error('Tải lại trước khi lưu.');
  lock.current=true;setSaving(true);
  try{const r=await fetch('/api/system/staff-meal-report-groups',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)});const b=await r.json();if(!r.ok)throw Error(b.error||'Không thể lưu.');
   if(!await reload())setError('Đã lưu nhưng chưa tải lại được nhóm báo cáo. Bấm Tải lại.');
  }finally{lock.current=false;setSaving(false);}
 }
 return {data,loading,saving,error,reload,save};
}
type Shared={data:ReportGroupData;canEdit:boolean;disabled:boolean;save:(action:ReportGroupAction)=>Promise<void>};
export function StaffMealReportGroupCell({data,canEdit,disabled,save,buCode,departmentCode}:Shared&{buCode:string;departmentCode:string}){
 const member=data.memberships.find(m=>m.bu_code===buCode&&m.department_code===departmentCode);
 const group=data.groups.find(g=>g.bu_code===buCode&&g.group_code===member?.group_code);
 const options=data.groups.filter(g=>g.bu_code===buCode&&(g.is_active||g.group_code===member?.group_code));
 const [draft,setDraft]=useState<{code:string;expected:string|null}|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function submit(){if(!draft||busy||disabled||!canEdit)return;setBusy(true);setMessage('');
  try{await save({kind:'membership',buCode,departmentCode,groupCode:draft.code||null,expected:draft.expected});setDraft(null);}
  catch(e){setMessage(e instanceof Error?e.message:'Không thể lưu.');}finally{setBusy(false);}
 }
 return <div className={styles.cell}>{!draft?<><span>{group?.group_name||member?.group_code||'Không gộp'}</span>{canEdit&&(options.length>0||member)&&<UiActionButton variant="edit" type="button" disabled={disabled||busy} onClick={()=>{setDraft({code:member?.group_code||'',expected:member?.membership_id||null});setMessage('');}}>Chọn nhóm</UiActionButton>}</>:<>
  <select aria-label="Nhóm báo cáo" value={draft.code} disabled={disabled||busy} onChange={e=>setDraft(d=>d?{...d,code:e.target.value}:d)}><option value="">Không gộp</option>{options.map(g=><option key={g.group_code} value={g.group_code}>{g.group_name} ({g.group_code})</option>)}</select>
  <UiActions className={styles.actions}><button className="phase-primary" type="button" disabled={disabled||busy||draft.code===(member?.group_code||'')} onClick={()=>void submit()}>{busy?'Đang lưu…':'Lưu'}</button><button type="button" disabled={busy} onClick={()=>{setDraft(null);setMessage('');}}>Hủy</button></UiActions></>}
  {message&&<small role="alert" className={styles.error}>{message}</small>}</div>;
}
type Draft={buCode:string;code:string;name:string;order:number;active:boolean;expected:string|null};
export function StaffMealReportGroupsPanel({data,canEdit,disabled,save,units,filterBu}:Shared&{units:Unit[];filterBu:string}){
 const [draft,setDraft]=useState<Draft|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const groups=data.groups.filter(g=>!filterBu||g.bu_code===filterBu);
 const nextOrder=(bu:string)=>Math.min(2147483647,Math.max(0,...data.groups.filter(g=>g.bu_code===bu).map(g=>g.display_order))+1);
 function edit(g?:ReportGroup){setMessage('');setDraft(g?{buCode:g.bu_code,code:g.group_code,name:g.group_name,order:g.display_order,active:g.is_active,expected:g.updated_at}:{buCode:filterBu,code:'',name:'',order:nextOrder(filterBu),active:true,expected:null});}
 const change=(p:Partial<Draft>)=>setDraft(d=>d?{...d,...p}:d);
 async function submit(){if(!draft||!canEdit||disabled||busy)return;setBusy(true);setMessage('');try{await save({kind:'group',...draft});setDraft(null);}catch(e){setMessage(e instanceof Error?e.message:'Không thể lưu.');}finally{setBusy(false);}}
 return <details className={styles.kitchenPanel}><summary>Nhóm tổng hợp báo cáo suất cơm ({groups.length})</summary>
 <p className={styles.muted}>Chỉ dùng để tổng hợp báo cáo; bộ phận vẫn đăng ký riêng.</p>
 {canEdit&&<UiActions className={styles.actions}><button type="button" className="phase-primary" disabled={disabled||busy||!!draft} onClick={()=>edit()}>+ Thêm nhóm</button></UiActions>}
 {draft&&<form className={styles.form} onSubmit={e=>{e.preventDefault();void submit();}}>
 <fieldset disabled={disabled||busy}><legend>{draft.expected?'Sửa nhóm':'Thêm nhóm'}</legend><div className="wf-toolbar">
  <label>BU<select required value={draft.buCode} disabled={!!draft.expected} onChange={e=>change({buCode:e.target.value,order:nextOrder(e.target.value)})}><option value="">Chọn BU</option>{units.filter(u=>u.active||u.code===draft.buCode).map(u=><option key={u.code} value={u.code}>{u.name}</option>)}</select></label>
  <label>Mã nhóm<input required maxLength={64} value={draft.code} disabled={!!draft.expected} onChange={e=>change({code:e.target.value})}/></label>
  <label>Tên nhóm<input required maxLength={150} value={draft.name} onChange={e=>change({name:e.target.value})}/></label>
  <label>Thứ tự<input required type="number" min={1} max={2147483647} step={1} value={draft.order||''} onChange={e=>change({order:Number(e.target.value)})}/></label>
  <label>Trạng thái<SetupStatusSwitch active={draft.active} onChange={active=>change({active})}/></label>
 </div><UiActions className={styles.actions}><button className="phase-primary" type="submit" disabled={busy||disabled}>{busy?'Đang lưu…':'Lưu'}</button><button type="button" disabled={busy} onClick={()=>{setDraft(null);setMessage('');}}>Hủy</button></UiActions></fieldset></form>}
 {message&&<p role="alert" className={styles.error}>{message}</p>}
 <UiTableFrame className="tablewrap"><table className={styles.kitchens}><thead><tr><th>BU</th><th>Mã nhóm</th><th>Tên nhóm</th><th>Bộ phận</th><th>Thứ tự</th><th>Trạng thái</th>{canEdit&&<th/>}</tr></thead>
 <tbody>{groups.map(g=><tr key={g.bu_code+'|'+g.group_code}><td>{g.bu_code}</td><td>{g.group_code}</td><td>{g.group_name}</td><td>{data.memberships.filter(m=>m.bu_code===g.bu_code&&m.group_code===g.group_code).map(m=>m.bu_code+m.department_code).join(', ')||'—'}</td><td>{g.display_order}</td><td><SetupStatus active={g.is_active}/></td>{canEdit&&<td><UiActionButton variant="edit" type="button" disabled={disabled||busy||!!draft} onClick={()=>edit(g)}>Sửa</UiActionButton></td>}</tr>)}</tbody></table></UiTableFrame>
 </details>;
}
