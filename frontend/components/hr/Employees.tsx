'use client';
import {useEffect,useState,useRef} from 'react';
import {fields,fullRights,statuses} from '../../lib/employee-profile';
import EmployeeProfile from './EmployeeProfile';
import type {ProfileView} from '../../lib/workspace-navigation';
import type {Grant} from '../../lib/preview';
type Row=Record<string,string|number|boolean|null>;
type Data={employees:Row[];units:Row[];departments:Row[];positions:Row[];allocations:Row[]};
const s=(v:unknown)=>String(v??'');
const editGroups=[
 ['Công việc',['full_name','bu_code','department_code','position_code','status','join_date','termination_date','document_status','note','workplace_count']],
 ['Cá nhân & Liên hệ',['birth_date','gender','national_id','id_issue_date','id_issue_place','ethnicity','education','phone','phone_emergency','permanent_address','temporary_address']],
 ['Bảo hiểm, Thuế & Công đoàn',['tax_code','social_insurance_no','insurance_hospital','bhxh_note','tax_dependent_count','congdoan']],
 ['Thông tin nhận lương',['payment_method','bank_name','bank_number']],
] as const satisfies readonly (readonly [string,readonly (typeof fields)[number][0][]])[];
const fieldByKey=new Map(fields.map(field=>[field[0],field] as const));
const banks=['Vietcombank','VietinBank','BIDV','Agribank','Techcombank','MB','ACB','VPBank','TPBank','Sacombank','HDBank','VIB','SHB','MSB','OCB','LPBank','Eximbank','SeABank','Nam A Bank'];
const blank=()=>Object.fromEntries(fields.map(([k])=>[k,k==='status'?'NVTV':k==='workplace_count'?1:null])) as Row;
export default function Employees({grant,onProfileName,employeeCode,profileView,onProfileNavigate,onProfileEditEnd}:{
 grant:Grant;onProfileName?:(name:string)=>void;employeeCode?:string;profileView:ProfileView;
 onProfileNavigate:(code?:string,view?:ProfileView,allowDirty?:boolean)=>void;
 onProfileEditEnd:(code:string)=>void;
}){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[bu,setBu]=useState(''),[dep,setDep]=useState(''),[status,setStatus]=useState<string[]>(['NVHD','NVTV']),[retired,setRetired]=useState<Row[]>([]),[loading,setLoading]=useState(true),[query,setQuery]=useState(''),[collapsed,setCollapsed]=useState<string[]>([]),[draft,setDraft]=useState<Row|null>(null),[original,setOriginal]=useState<Row|null>(null),[previous,setPrevious]=useState(''),[history,setHistory]=useState<Row[]>([]);
 const [adding,setAdding]=useState(false),[otherBank,setOtherBank]=useState(false);
 const canEditFields=fullRights.every(right=>grant.rights.includes(right));
 const canEditProfile=canEditFields&&grant.rights.includes('hr.employees.edit');
 const canCreateProfile=canEditFields&&grant.rights.includes('hr.employees.create');
 const editing=employeeCode?profileView==='edit'&&canEditProfile:adding;
 const [profileError,setProfileError]=useState('');
 const [profileRevision,bumpProfileRevision]=useState(0);
 const previousView=useRef(profileView);
 const activeProfile=useRef({employeeCode,profileView});
 activeProfile.current={employeeCode,profileView};
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);

 const [editGroup,setEditGroup]=useState(0);
 const [profileCompanyUnion,setProfileCompanyUnion]=useState(false);
 const sequence=useRef(0),savingProfile=useRef(false);
 const [unionEdit,setUnionEdit]=useState<boolean|null>(null);
 const [editingUnion,setEditingUnion]=useState(false);
 const draftBU=draft?.bu_code;
 const companyUnion=original?profileCompanyUnion:data?.units.find(unit=>unit.bu_code===draftBU)?.company_congdoan===true;
 const statusKey=status.join(',');
 const load=async()=>{const seq=++sequence.current;setLoading(true);try{const r=await fetch('/api/hr/employees?statuses='+encodeURIComponent(statusKey),{cache:'no-store'});const b=await r.json();if(!r.ok)throw Error(b.error);if(seq===sequence.current)setData(b);}catch(e){if(seq===sequence.current)setError(e instanceof Error?e.message:'Lỗi tải hồ sơ');}finally{if(seq===sequence.current)setLoading(false);}};
 useEffect(()=>{void load();return()=>{sequence.current++;};},[statusKey]);
 const add=async()=>{if(!canCreateProfile)return;setBusy(true);setError('');try{const r=await fetch('/api/hr/employees?statuses=NVNV',{cache:'no-store'});const b=await r.json();if(!r.ok)throw Error(b.error);setRetired(b.employees);setData(current=>current?{...current,units:b.units}:current);setDraft(blank());setOriginal(null);setAdding(true);setOtherBank(false);setPrevious('');setHistory([]);}catch(e){setError(e instanceof Error?e.message:'Lỗi tải hồ sơ cũ');}finally{setBusy(false);}};
 const profileChanged=!!draft&&!!original&&fields.some(([key])=>draft[key]!== (original[key]??null));
 const dirty=(adding&&!!draft)||(editing&&profileChanged)||(editingUnion&&unionEdit!==draft?.congdoan);useEffect(()=>{window.dispatchEvent(new CustomEvent('tgp-workforce-dirty',{detail:dirty}));const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{window.removeEventListener('beforeunload',warn);window.dispatchEvent(new CustomEvent('tgp-workforce-dirty',{detail:false}));};},[dirty]);
 useEffect(()=>{
  setProfileError('');
  setEditingUnion(false);
  setOtherBank(false);
  setAdding(false);
  if(!employeeCode){setOriginal(null);setDraft(null);setHistory([]);return;}
  const controller=new AbortController();
  async function loadProfile(code:string){
   try{
    const response=await fetch('/api/hr/employees?code='+encodeURIComponent(code),{cache:'no-store',signal:controller.signal});
    const payload=await response.json();
    if(!response.ok)throw Error(payload.error);
    if(controller.signal.aborted)return;
    setOriginal(payload.employee);setProfileCompanyUnion(payload.company_congdoan===true);
    setDraft(Object.fromEntries(fields.map(([key])=>[key,payload.employee[key]??null])));
    setHistory(payload.history);setPrevious('');
   }catch(error){
    if(!controller.signal.aborted)setProfileError(error instanceof Error?error.message:'Không tải được hồ sơ.');
   }
  }
  void loadProfile(employeeCode);
  return()=>controller.abort();
 },[employeeCode,profileRevision]);

 useEffect(()=>{
  if(previousView.current==='edit'&&profileView!=='edit'&&original){
   setDraft(Object.fromEntries(fields.map(([key])=>[key,original[key]??null])));
   setOtherBank(false);
  }
  if(profileView==='edit')setEditGroup(0);
  setEditingUnion(false);
  previousView.current=profileView;
 },[profileView,original]);

 const save=async(unionOnly=false)=>{
  if(!draft||busy||savingProfile.current||(!editing&&!(unionOnly&&original&&editingUnion&&companyUnion&&canEditProfile)))return;
  if(!unionOnly&&draft.workplace_count!=null&&Number(draft.workplace_count)<1){setError('Số nơi làm việc phải từ 1 trở lên.');return;}
  if(!unionOnly&&draft.tax_dependent_count!=null&&Number(draft.tax_dependent_count)<0){setError('Số người phụ thuộc không được âm.');return;}
  savingProfile.current=true;setBusy(true);setError('');
  try{
   const response=await fetch('/api/hr/employees',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({code:original?.employee_code??null,expected:original?.updated_at??null,previous:previous||null,
     values:unionOnly?{...draft,congdoan:unionEdit}:companyUnion?draft:{...draft,congdoan:false}})});
   const payload=await response.json();
   if(!response.ok)throw Error(payload.error);
   if(!mounted.current)return;
   void load();
   if(activeProfile.current.employeeCode!==employeeCode||activeProfile.current.profileView!==profileView)return;
   if(original){
    if(!unionOnly)onProfileEditEnd(s(payload.code));
    bumpProfileRevision(revision=>revision+1);
   }else{
    setAdding(false);setDraft(null);
    onProfileNavigate(s(payload.code),'overview',true);
   }
  }catch(error){setError(error instanceof Error?error.message:'Lỗi lưu');}finally{savingProfile.current=false;setBusy(false);}
 };
 const currentProfile=!!employeeCode&&original?.employee_code===employeeCode;
 const profileName=currentProfile?s(original?.full_name||employeeCode):'';
 useEffect(()=>{onProfileName?.(profileName);return()=>onProfileName?.('');},[onProfileName,profileName]);
 const closeProfile=()=>{
  if((editing||editingUnion)&&!window.confirm('Đóng hồ sơ và bỏ thay đổi chưa lưu?'))return;
  if(employeeCode){onProfileNavigate(undefined,'overview',true);return;}
  setDraft(null);setOriginal(null);setAdding(false);setEditingUnion(false);setOtherBank(false);
 };
 if(employeeCode&&(!currentProfile||profileError)){
  return <div className="panel">
   {profileError?<><p role="alert">{profileError}</p><button type="button" onClick={closeProfile}>Về danh sách hồ sơ</button></>:
    <p role="status">Đang tải hồ sơ...</p>}
  </div>;
 }
 if(!data)return <div className="panel">{error||'Đang tải hồ sơ...'}</div>;
 const rows=data.employees.filter(e=>(!bu||e.bu_code===bu)&&(!dep||s(e.bu_code)+s(e.department_code)===dep)&&status.includes(s(e.status))&&`${e.employee_code} ${e.full_name}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')));
 const name=(code:unknown)=>s(data.positions.find(p=>p.position_code===code)?.position_name_vi||code);
 const canEdit=original?canEditProfile:canCreateProfile;
 const set=(key:string,value:Row[string])=>{if(!editing||!canEdit||busy)return;setDraft(d=>d?{...d,[key]:value,...(key==='bu_code'?{department_code:null,position_code:null,...(data.units.some(unit=>unit.bu_code===value&&unit.company_congdoan===true)?{}:{congdoan:false})}:key==='department_code'?{position_code:null}:{})}:d);};
 const fieldValue=(key:string)=>{
  const raw=draft?.[key];
  const value=key==='bu_code'?data.units.find(r=>r.bu_code===raw)?.bu_name??raw
   :key==='department_code'?data.departments.find(r=>r.bu_code===draft?.bu_code&&r.department_code===raw)?.department_name??raw
   :key==='position_code'?name(raw)
   :key==='payment_method'?raw==='bank_transfer'?'Chuyển khoản':raw==='cash'?'Tiền mặt':raw
   :raw;
  return typeof value==='boolean'?(value?'Có':'Không'):s(value)||'—';
 };
 const opts=(list:Row[],key:string,label:string)=>list.map(r=><option key={s(r[key])} value={s(r[key])}>{s(r[label])}</option>);
 if(currentProfile&&original&&draft&&!editing){
  const unionControls=canEdit&&grant.scope.all?(
 <div className="ep-union-controls">
 {editingUnion?<><label className="phase-label">Công đoàn<select value={unionEdit===null?'':String(unionEdit)} disabled={busy||!companyUnion}
  onChange={e=>setUnionEdit(e.target.value===''?null:e.target.value==='true')}>
  <option value="">Chưa khai báo</option><option value="true">Có</option><option value="false">Không</option>
 </select></label><button type="button" disabled={busy} onClick={()=>setEditingUnion(false)}>Hủy</button>
 <button className="phase-primary" type="button" disabled={busy||unionEdit===draft.congdoan} onClick={()=>void save(true)}>Lưu công đoàn</button></>:<>
 {companyUnion&&<button type="button" disabled={busy} onClick={()=>{setUnionEdit(draft.congdoan===true?true:draft.congdoan===false?false:null);setEditingUnion(true);}}>Sửa công đoàn</button>}
 {!companyUnion&&<small>Công ty chưa bật tham gia công đoàn.</small>}
 </>}
 </div>
  ):null;
  return <EmployeeProfile key={s(original.employee_code)} employee={original} fieldValue={fieldValue}
   history={history} canEdit={canEdit} busy={busy} error={error} allowSensitiveModules={canEdit&&grant.scope.all}
   canViewCompensation={canEdit&&grant.scope.all||grant.rights.includes('payroll.data.view')}
   canEditCompensation={canEdit&&grant.scope.all||grant.rights.includes('payroll.data.view')&&grant.rights.includes('payroll.data.edit')}
   unionEditing={editingUnion} unionControls={unionControls}
   view={profileView==='edit'?'overview':profileView} onViewChange={view=>onProfileNavigate(employeeCode,view)}
   onEdit={()=>onProfileNavigate(employeeCode,'edit')} onClose={closeProfile}/>;
 }
 const renderFields=(definition:readonly (typeof fields)[number][])=>draft&&(
  <div className={original?'ep-edit-fields':'phase-filter'}>{definition.map(([key,label,type])=><label key={key} data-field={key}>{original&&key==='payment_method'?'Phương thức nhận lương':label}{key==='bu_code'?<select disabled={!!original||busy||!canEdit||!editing} value={s(draft[key])} onChange={e=>set(key,e.target.value||null)}><option value="">Chọn</option>{opts(data.units.filter(r=>r.is_active||r.bu_code===draft[key]),'bu_code','bu_name')}</select>:key==='department_code'?<select disabled={!!original||busy||!canEdit||!editing} value={s(draft[key])} onChange={e=>set(key,e.target.value||null)}><option value="">Chọn</option>{opts(data.departments.filter(r=>r.bu_code===draft.bu_code&&(r.is_active||r.department_code===draft[key])),'department_code','department_name')}</select>:key==='position_code'?<select disabled={busy||!canEdit||!editing} value={s(draft[key])} onChange={e=>set(key,e.target.value||null)}><option value="">Chọn</option>{opts(data.positions.filter(r=>r.position_code===draft[key]||(r.is_active&&data.allocations.some(a=>a.is_active&&a.bu_code===draft.bu_code&&a.department_code===draft.department_code&&a.position_code===r.position_code))),'position_code','position_name_vi')}</select>:key==='status'?<select disabled={busy||!canEdit||!editing} value={s(draft[key])} onChange={e=>set(key,e.target.value)}>{statuses.filter(v=>original||v==='NVTV'||v==='NVHD').map(v=><option key={v} value={v}>{v==='NVNN'?'NVNN – Nghỉ ngang':v==='NVNV'?'NVNV – Nghỉ hợp lệ':v}</option>)}</select>:key==='payment_method'?<select disabled={busy||!canEdit||!editing} value={s(draft[key])} onChange={e=>set(key,e.target.value||null)}><option value="">Chưa chọn</option><option value="bank_transfer">{original?'Chuyển khoản':'Chuyển khoản (bank_transfer)'}</option><option value="cash">{original?'Tiền mặt':'Tiền mặt (cash)'}</option>{s(draft[key])&&!['bank_transfer','cash'].includes(s(draft[key]))&&<option value={s(draft[key])} disabled>{s(draft[key])} (dữ liệu cũ)</option>}</select>:key==='bank_name'?<><select disabled={busy||!canEdit||!editing} value={otherBank?'__other__':s(draft[key])} onChange={e=>{const v=e.target.value;setOtherBank(v==='__other__');set(key,v==='__other__'?null:v||null);}}><option value="">Chưa chọn</option>{[...new Set([...banks,...(s(draft[key])?[s(draft[key])]:[])])].map(v=><option key={v} value={v}>{v}</option>)}<option value="__other__">Ngân hàng khác</option></select>{otherBank&&<input placeholder="Tên ngân hàng khác" disabled={busy||!canEdit||!editing} value={s(draft[key])} onChange={e=>set(key,e.target.value||null)}/>}</>:key==='congdoan'&&!companyUnion?<><select disabled value="false"><option value="false">Không</option></select><small>{draftBU?'Công ty chưa bật tham gia công đoàn.':'Chọn đơn vị để kiểm tra công đoàn.'}</small></>:type==='boolean'?<select disabled={busy||!canEdit||!editing} value={draft[key]===null?'':s(draft[key])} onChange={e=>set(key,e.target.value===''?null:e.target.value==='true')}><option value="">Chưa khai báo</option><option value="true">Có</option><option value="false">Không</option></select>:<input disabled={busy||!canEdit||!editing} type={type} min={type==='number'?(key==='workplace_count'?1:0):undefined} value={s(draft[key])} onChange={e=>set(key,e.target.value===''?null:type==='number'?Number(e.target.value):e.target.value)}/>}</label>)}</div>
 );
 const showEditor=!!draft&&(adding||editing);
 return <div className={original&&showEditor?'panel ep-editor':'panel'}>{error&&<p role="alert">{error}</p>}{showEditor?<><div className="phase-summary-head"><h2>{original?`${s(original.full_name)} · ${original.employee_code}`:'Thêm nhân viên'}</h2>{original&&<span>{fieldValue('bu_code')} · {fieldValue('department_code')} · {fieldValue('position_code')} · {fieldValue('status')}</span>}{original&&editing&&<span>Đang chỉnh sửa hồ sơ</span>}</div>{!original&&<label>Liên kết cá nhân cũ (không bắt buộc)<select value={previous} disabled={busy} onChange={e=>setPrevious(e.target.value)}><option value="">Cá nhân mới</option>{retired.map(e=><option key={s(e.employee_code)} value={s(e.employee_code)}>{e.employee_code} – {e.full_name}</option>)}</select></label>}
 {original?<><div className="ep-edit-groups" role="group" aria-label="Nhóm thông tin chỉnh sửa">
  {editGroups.map(([title],index)=><button key={title} type="button" aria-pressed={editGroup===index}
   onClick={()=>setEditGroup(index)}>{title}</button>)}
 </div><section className="ep-edit-section" aria-label={editGroups[editGroup][0]}>
  {renderFields(editGroups[editGroup][1].flatMap(key=>{const field=fieldByKey.get(key);return field?[field]:[];}))}
 </section></>:(
 [[0,9,'Công việc'],[9,20,'Cá nhân'],[20,24,'Bảo hiểm và thuế'],[24,27,'Thanh toán'],[27,30,'Thông tin bổ sung']].map(([start,end,title])=>
  <details key={s(title)} className="phase-disclosure" open={title==='Công việc'||editing}><summary>{title}</summary>
   {renderFields(fields.slice(Number(start),Number(end)))}
  </details>)
 )}

 <div className="phase-actions">{canEdit&&editing&&<button disabled={busy} className="phase-primary" onClick={()=>void save()}>Lưu hồ sơ</button>}{original&&editing&&<button disabled={busy} onClick={()=>{setDraft(Object.fromEntries(fields.map(([k])=>[k,original[k]??null])));setOtherBank(false);if(employeeCode)onProfileEditEnd(employeeCode);}}>Hủy chỉnh sửa</button>}<button disabled={busy} onClick={closeProfile}>{original?'Đóng':'Hủy thêm mới'}</button></div> </>:<><div className="phase-filter"><label>Đơn vị<select value={bu} onChange={e=>{setBu(e.target.value);setDep('');}}><option value="">Tất cả</option>{opts(data.units,'bu_code','bu_name')}</select></label><label>Bộ phận<select value={dep} onChange={e=>setDep(e.target.value)}><option value="">Tất cả</option>{data.departments.filter(d=>!bu||d.bu_code===bu).map(d=><option key={s(d.bu_code)+s(d.department_code)} value={s(d.bu_code)+s(d.department_code)}>{!bu?d.bu_code+' - ':''}{d.department_name}</option>)}</select></label><div style={{position:'relative',flex:1,minWidth:0}}><div>Trạng thái</div><details style={{position:'relative'}}><summary style={{cursor:'pointer',border:'1px solid #cbd5e1',borderRadius:5,padding:'10px 12px',background:'white'}}>{status.length===statuses.length?'Tất cả':status.length===2&&status.includes('NVHD')&&status.includes('NVTV')?'Đang làm việc':status.length?status.join(', '):'Chưa chọn trạng thái'}</summary><div style={{position:'absolute',top:'100%',left:0,right:0,zIndex:20,background:'white',border:'1px solid #cbd5e1',borderRadius:5,padding:10,boxShadow:'0 4px 12px #0002'}}>{statuses.map(v=><label key={v} style={{display:'flex',flexDirection:'row',alignItems:'center',gap:8,padding:'6px 0'}}><input type="checkbox" style={{width:'auto',minWidth:0}} checked={status.includes(v)} onChange={e=>{const checked=e.target.checked;setError('');setStatus(old=>checked?[...old,v]:old.filter(x=>x!==v));}}/>{v} – {v==='NVHD'?'Hợp đồng':v==='NVTV'?'Thử việc':v==='NVNN'?'Nghỉ ngang':'Nghỉ việc hợp lệ'}</label>)}</div></details></div><label>Tìm kiếm<input value={query} onChange={e=>setQuery(e.target.value)}/></label></div><div className="quick">{canCreateProfile&&<button disabled={busy} onClick={add}>Thêm nhân viên</button>}<button onClick={()=>setCollapsed([])}>+ Mở tất cả</button><button onClick={()=>setCollapsed(data.departments.map(d=>s(d.bu_code)+s(d.department_code)))}>− Thu gọn</button><span>{loading?'Đang tải...':`${rows.length} hồ sơ`}</span></div><div className="tablewrap phase-fixed-first" aria-busy={loading}>{loading?<p>Đang tải hồ sơ...</p>:<table><thead><tr>{['Mã NV','Họ và tên','Chức danh','Trạng thái','Ngày vào làm','Ngày nghỉ','Hồ sơ'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.departments.flatMap(d=>{const key=s(d.bu_code)+s(d.department_code),people=rows.filter(e=>e.bu_code===d.bu_code&&e.department_code===d.department_code);if(!people.length)return [];return [<tr key={key}><th colSpan={7}><button onClick={()=>setCollapsed(old=>old.includes(key)?old.filter(x=>x!==key):[...old,key])}>{collapsed.includes(key)?'+':'−'}</button> {d.bu_code} - {d.department_name} ({people.length})</th></tr>,...(!collapsed.includes(key)?people.map(e=><tr key={s(e.employee_code)}><td>{e.employee_code}</td><td>{e.full_name}</td><td>{name(e.position_code)}</td><td>{e.status}</td><td>{e.join_date}</td><td>{e.termination_date}</td><td><button disabled={busy} onClick={()=>onProfileNavigate(s(e.employee_code))}>Chi tiết</button></td></tr>):[])];})}</tbody></table>}</div></>}</div>;
}
