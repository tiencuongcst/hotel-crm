'use client';
import {UiActionButton} from "../ui/UiLayout";
import {organizationLabel} from '../../lib/organization-label';
import {useWorkspacePreference} from '../../lib/workspace-preferences';
import {ErpLoading,ErpPending} from '../ErpLoading';
import {Fragment,useEffect,useState} from 'react';
import {catalog,keyOf,type CatalogRow,type Field} from '../../lib/system-catalog';
import styles from './CatalogSetup.module.css';
import StaffMealSettingCell from './StaffMealSettingCell';
import {useStaffMealOrganization,StaffMealKitchenPanel,StaffMealKitchenLinkCell,StaffMealResponsibilityCell} from './StaffMealOrganization';
import {useStaffMealReportGroups,StaffMealReportGroupsPanel,StaffMealReportGroupCell} from './StaffMealReportGroups';
import {SetupStatus,SetupStatusSwitch,setupStatusLabel} from './SetupStatus';
type Data=Record<string,CatalogRow[]>;
const names:Record<string,string>={companies:'company_name',units:'bu_name',departments:'department_name',levels:'level_name',positions:'position_name_vi'};
const shortLabels:Record<string,string>={
 company_name:'Tên tiếng Việt',company_name_en:'Tên tiếng Anh',congdoan:'Công đoàn',is_active:'Trạng thái',
};
const personFields=new Set(['dir','company_hrm','company_acm','bu_gm']);
const contactFields=new Set(['company_phone','bu_hotline','bu_email']);
const addressFields=new Set(['company_add','bu_address']);
function columnStyle(keys:readonly string[],field:Field){
 if(field.key==='display_order'||field.kind==='boolean')return styles.center;
 if(personFields.has(field.key)||field.key==='bu_name')return styles.name;
 if(contactFields.has(field.key)||field.key==='title'||field.reference==='units')return styles.nowrap;
 if(addressFields.has(field.key))return styles.address;
 if(field.key==='company_name'||field.key==='company_name_en'||field.reference==='companies')return styles.companyText;
 if(keys.includes(field.key)&&!field.reference)return styles.code;
 return undefined;
}
export default function CatalogSetup({id,canEdit}:{id:string;canEdit:boolean}){const c=catalog(id)!;const [data,setData]=useState<Data|null>(null),[draft,setDraft]=useState<CatalogRow|null>(null),[expected,setExpected]=useState<CatalogRow|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[query,setQuery]=useWorkspacePreference<string>("CatalogSetup.query", ''),[bu,setBu]=useWorkspacePreference<string>("CatalogSetup.bu", ''),[collapsed,setCollapsed]=useWorkspacePreference<string[]>("CatalogSetup.collapsed", []);
 const [renamingPosition,setRenamingPosition]=useState(false);
 const positionFields=catalog('positions')!.fields;
 const hasMealColumn=id==='units'||id==='departments';
 const mealOrg=useStaffMealOrganization(hasMealColumn);
 const mealOrgDisabled=busy||!!draft||mealOrg.loading||mealOrg.saving||!!mealOrg.error;
 const mealReport=useStaffMealReportGroups(id==='departments');
 const mealReportDisabled=busy||!!draft||mealReport.loading||mealReport.saving||!!mealReport.error;
 const editorFields=renamingPosition
  ?positionFields.filter(f=>['position_code','position_name','position_name_vi'].includes(f.key))
  :c.fields;
 const closeEditor=()=>{setDraft(null);setExpected(null);setRenamingPosition(false);};
 const notify=(v:boolean)=>window.dispatchEvent(new CustomEvent('tgp-workforce-dirty',{detail:v}));
 useEffect(()=>{let live=true;setBusy(true);fetch('/api/system/catalog',{cache:'no-store'}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error);if(live)setData(b);}).catch(e=>{if(live)setMessage(e.message||'Không tải được danh mục.');}).finally(()=>{if(live)setBusy(false);});return()=>{live=false;};},[]);
 useEffect(()=>{notify(!!draft);const protect=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};if(draft)window.addEventListener('beforeunload',protect);return()=>{notify(false);window.removeEventListener('beforeunload',protect);};},[!!draft]);
 async function reload(){setBusy(true);try{const r=await fetch('/api/system/catalog',{cache:'no-store'});const b=await r.json();if(!r.ok)throw Error(b.error);setData(b);return true;}catch(e){setMessage(e instanceof Error?e.message:'Không thể tải danh mục.');return false;}finally{setBusy(false);}}
 function edit(row:CatalogRow|null){if(!canEdit)return;setMessage('');setRenamingPosition(false);setExpected(row?Object.fromEntries(c.fields.map(f=>[f.key,row[f.key]])):null);const next=c.fields.reduce<CatalogRow>((a,f)=>{a[f.key]=f.key==='congdoan'?row?.[f.key]===true:row?row[f.key]:f.kind==='boolean'?true:f.kind==='number'?Math.min(2147483647,Math.max(0,...(data?.[id]||[]).map(r=>Number(r.display_order)||0))+1):'';return a;},{});if(!row&&'bu_code'in next&&bu)next.bu_code=bu;setDraft(next);}
 function renamePosition(row:CatalogRow){
  if(!canEdit)return;
  const position=data?.positions.find(item=>item.position_code===row.position_code);
  if(!position)return;
  setMessage('');setRenamingPosition(true);setExpected({...position});setDraft({...position});
 }
 function update(f:Field,value:string|boolean){setDraft(d=>{if(!d)return d;const next={...d,[f.key]:f.kind==='number'?(value===''?null:Number(value)):value};if(f.key==='bu_code'&&!expected&&c.id==='position-departments')next.department_code='';return next;});}
 async function save(){if(!canEdit||!draft||busy)return;setBusy(true);setMessage('');try{const r=await fetch('/api/system/catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:renamingPosition?'positions':id,values:draft,expected})});const b=await r.json();if(!r.ok)throw Error(b.error);closeEditor();if(await reload())setMessage('Đã lưu danh mục.');}catch(e){setMessage(e instanceof Error?e.message:'Không thể lưu.');}finally{setBusy(false);}}
 const departmentOrder=(r:CatalogRow)=>Number(data?.departments.find(d=>d.bu_code===r.bu_code&&d.department_code===r.department_code)?.display_order??10000);
 const posOrder=(r:CatalogRow)=>Number(data?.positions.find(d=>d.position_code===r.position_code)?.display_order??10000);
 const rows=(data?.[id]||[]).filter(r=>(!bu||r.bu_code===bu)&&Object.values(r).join(' ').toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'))).sort((a,b)=>id==='position-departments'?departmentOrder(a)-departmentOrder(b)||(String(a.bu_code)+String(a.department_code)).localeCompare(String(b.bu_code)+String(b.department_code))||posOrder(a)-posOrder(b)||keyOf(c,a).localeCompare(keyOf(c,b)):Number(a.display_order??0)-Number(b.display_order??0)||keyOf(c,a).localeCompare(keyOf(c,b)));
 const options=(f:Field)=>{const target=catalog(f.reference);if(!target)return [];return (data?.[target.id]||[]).filter(r=>target.id!=='departments'||r.bu_code===draft?.bu_code).map(r=>{const k=target.keys[target.keys.length-1];return {value:String(r[k]),label:(target.id==='units'||target.id==='companies'?organizationLabel(r,target.id==='units'?'bu':'company',data?.[target.id]||[]):String(r[k])+' - '+String(r[names[target.id]]||r[k]))+(r.is_active===false?` (${setupStatusLabel(false)})`:'')};});};
 const display=(f:Field,r:CatalogRow)=>{const v=r[f.key];
  if(f.key==='is_active')return <SetupStatus active={v===true}/>;
  if((v==null||v==='')&&f.key!=='congdoan')return <span className={styles.empty} aria-label="Chưa có thông tin">—</span>;
  if(f.key==='congdoan')return v===true?'Có':v===false?'Không':'Chưa thiết lập';if(f.reference){const target=catalog(f.reference)!;const item=data?.[target.id].find(x=>x[target.keys[target.keys.length-1]]===v&&(target.id!=='departments'||x.bu_code===r.bu_code));return item?`${v} - ${item[names[target.id]]||v}`:String(v??'');}return String(v??'');};
 const groupKey=(r:CatalogRow)=>String(r.bu_code)+String(r.department_code);
 const groupName=(r:CatalogRow)=>String(r.bu_code)+' - '+String(data?.departments.find(d=>d.bu_code===r.bu_code&&d.department_code===r.department_code)?.department_name||r.department_code);
 return <section className="panel"><div className="wf-toolbar" data-erp-ui-filter="true"><label>Tìm kiếm<input data-erp-ui-standard="I" placeholder="Mã/tên..." value={query} onChange={e=>setQuery(e.target.value)}/></label>{c.fields.some(f=>f.key==='bu_code')&&<label>Đơn vị<select value={bu} onChange={e=>setBu(e.target.value)}><option value="">All</option>{data?.units.map(u=><option key={String(u.bu_code)} value={String(u.bu_code)}>{organizationLabel(u,'bu',data?.units??[])}</option>)}</select></label>}{canEdit&&!c.orderOnly&&<button disabled={busy||!!draft||!data} onClick={()=>edit(null)}>+ Thêm mới</button>}<button disabled={busy||!!draft} onClick={()=>void reload()}>Tải lại</button></div>{(message||!busy)&&<p className={styles.recordCount} role="status">{message||`${rows.length} bản ghi`}</p>}{(busy&&!draft||!data&&!message)&&<ErpLoading/>}{canEdit&&draft&&<form onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy} style={{border:'1px solid #ccd6dc',padding:16,marginBottom:16}}><legend>{renamingPosition?'Sửa tên chức danh':expected?'Chỉnh sửa':'Thêm mới'}</legend>{renamingPosition&&<p>Tên mới áp dụng ở mọi nơi dùng mã chức danh này.</p>}{id==='companies'&&<p>Tick ô Tham gia công đoàn để lưu Có. Bỏ tick để lưu Không.</p>}<div className="filters">{editorFields.map(f=><label key={f.key}>{f.key==='is_active'?'Trạng thái':f.label}{f.key==='is_active'
   ?<SetupStatusSwitch active={draft[f.key]===true} onChange={active=>update(f,active)}/>:f.kind==='boolean'?<input type="checkbox" style={{width:20,minHeight:20}} checked={draft[f.key]===true} onChange={e=>update(f,e.target.checked)}/>:f.kind==='reference'?<select required disabled={!!expected&&c.keys.includes(f.key)} value={String(draft[f.key]??'')} onChange={e=>update(f,e.target.value)}><option value="">Chọn</option>{options(f).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<input required={f.required} type={f.kind==='number'||f.kind==='tel'||f.kind==='email'?f.kind:'text'} min={f.kind==='number'?1:undefined} step={f.kind==='number'?1:undefined} disabled={!!expected&&c.keys.includes(f.key)} value={String(draft[f.key]??'')} onChange={e=>update(f,e.target.value)}/>}</label>)}</div><div className="wf-toolbar" data-erp-ui-filter="true"><button type="submit" disabled={busy}>{busy?<ErpPending kind="save"/>:'Lưu'}</button><button type="button" onClick={closeEditor}>Hủy</button></div></fieldset></form>}{id==='position-departments'&&<div className="wf-toolbar" data-erp-ui-filter="true"><button onClick={()=>setCollapsed([])}>+ Mở tất cả</button><button onClick={()=>setCollapsed([...new Set(rows.map(groupKey))])}>− Thu gọn tất cả</button></div>}{hasMealColumn&&mealOrg.error&&<p role="alert">{mealOrg.error} <button type="button" disabled={mealOrg.loading||mealOrg.saving} onClick={()=>void mealOrg.reload()}>Tải lại thiết lập cơm</button></p>}{id==='units'&&mealOrg.data&&<StaffMealKitchenPanel data={mealOrg.data} canEdit={canEdit} disabled={mealOrgDisabled} save={mealOrg.save} units={(data?.units||[]).map(u=>({code:String(u.bu_code),name:String(u.bu_short_name||u.bu_name||u.bu_code),active:u.is_active===true}))}/>}{id==='departments'&&mealReport.error&&<p role="alert">{mealReport.error} <button type="button" disabled={mealReport.loading||mealReport.saving} onClick={()=>void mealReport.reload()}>Tải lại nhóm báo cáo</button></p>}{id==='departments'&&mealReport.data&&<StaffMealReportGroupsPanel data={mealReport.data} canEdit={canEdit} disabled={mealReportDisabled} save={mealReport.save} filterBu={bu} units={(data?.units||[]).map(u=>({code:String(u.bu_code),name:String(u.bu_short_name||u.bu_name||u.bu_code),active:u.is_active===true}))}/>}<div className={`tablewrap ${styles.tableFrame}`} role="region" aria-label={c.label} tabIndex={0}>
  <table className={styles.catalogTable} data-erp-raw-values>
   <thead><tr>
    {c.fields.map(f=><th key={f.key} scope="col" className={columnStyle(c.keys,f)}>{shortLabels[f.key]??f.label}</th>)}
    {hasMealColumn&&<th scope="col" className={styles.center}>Cơm nhân viên</th>}
    {id==='units'&&<th scope="col">Bếp cung cấp</th>}
    {hasMealColumn&&<th scope="col">Phụ trách báo cơm</th>}
    {id==='departments'&&<th scope="col">Nhóm báo cáo</th>}
    {canEdit&&<th scope="col" aria-label="Thao tác"/>}
   </tr></thead>
   <tbody>{rows.map((r,i)=>{
    const g=groupKey(r),grouped=id==='position-departments';
    const first=grouped&&(i===0||groupKey(rows[i-1])!==g),closed=grouped&&collapsed.includes(g);
    return <Fragment key={keyOf(c,r)}>
     {first&&<tr><th colSpan={c.fields.length+(canEdit?1:0)}>
      <button type="button" aria-expanded={!closed} onClick={()=>setCollapsed(old=>old.includes(g)?old.filter(x=>x!==g):[...old,g])}>
       {closed?'+':'−'} {groupName(r)} ({rows.filter(x=>groupKey(x)===g).length})
      </button>
     </th></tr>}
     {!closed&&<tr>
      {c.fields.map(f=><td key={f.key} className={columnStyle(c.keys,f)}>{display(f,r)}</td>)}
      {hasMealColumn&&<td className={styles.center}>{typeof r.staff_meals_enabled==='boolean'?<StaffMealSettingCell setting={id==='units'?{kind:'unit',buCode:String(r.bu_code),expected:r.staff_meals_enabled,value:r.staff_meals_enabled}:{kind:'department',buCode:String(r.bu_code),departmentCode:String(r.department_code),expected:r.staff_meals_enabled,value:r.staff_meals_enabled}} canEdit={canEdit} disabled={busy||!!draft} inactiveParent={id==='departments'&&data?.units.find(u=>u.bu_code===r.bu_code)?.staff_meals_enabled===false} onSaved={reload}/>:<span>Chưa tải được</span>}</td>}
      {id==='units'&&<td>{mealOrg.data?<StaffMealKitchenLinkCell data={mealOrg.data} canEdit={canEdit} disabled={mealOrgDisabled} save={mealOrg.save} buCode={String(r.bu_code)} enabled={r.staff_meals_enabled===true&&r.is_active===true}/>:<span className={styles.empty}>{mealOrg.loading?'Đang tải…':'—'}</span>}</td>}
      {hasMealColumn&&<td>{mealOrg.data?<StaffMealResponsibilityCell data={mealOrg.data} canEdit={canEdit} disabled={mealOrgDisabled} save={mealOrg.save} scopeType={id==='units'?'BU':'DEPARTMENT'} scopeKey={id==='units'?String(r.bu_code):String(r.bu_code)+'|'+String(r.department_code)}/>:<span className={styles.empty}>{mealOrg.loading?'Đang tải…':'—'}</span>}</td>}
      {id==='departments'&&<td>{mealReport.data?<StaffMealReportGroupCell data={mealReport.data} canEdit={canEdit} disabled={mealReportDisabled} save={mealReport.save} buCode={String(r.bu_code)} departmentCode={String(r.department_code)}/>:<span className={styles.empty}>{mealReport.loading?'Đang tải…':'—'}</span>}</td>}
      {canEdit&&<td className={styles.actions}><div className={styles.actionGroup}>
       {grouped&&<button type="button" className="erp-detail-action erp-row-detail" disabled={busy||!!draft||!data?.positions.some(p=>p.position_code===r.position_code)} onClick={()=>renamePosition(r)}>Sửa tên</button>}
       <UiActionButton variant="edit" type="button" className="erp-detail-action erp-row-detail" disabled={busy||!!draft} onClick={()=>edit(r)}>Sửa</UiActionButton>
      </div></td>}
     </tr>}
    </Fragment>;
   })}</tbody>
  </table>
 </div><p>Không đổi mã hoặc xóa danh mục đã sử dụng. Ngừng sử dụng không xóa dữ liệu lịch sử. Thứ tự trùng nhau được sắp tiếp theo mã.</p>{id==='positions'&&<p>Phạm vi áp dụng được quản lý tại Phân bổ chức danh.</p>}{c.orderOnly&&id!=='uniform-order'&&<p>Giờ làm việc, màu và phân bổ ca tiếp tục quản lý tại Thiết lập ca làm việc.</p>}{(id==='units'||id==='departments')&&<p>Mã BU và bộ phận mới sử dụng 2 ký tự in hoa hoặc chữ số.</p>}</section>;
}
