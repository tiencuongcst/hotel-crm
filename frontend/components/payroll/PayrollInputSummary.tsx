'use client';
import {departmentLabel} from '../../lib/department-label';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import styles from './PayrollInputSummary.module.css';
import {validYear,type Unit} from '../../lib/payroll-periods';
import {cell,columns,groups,tables,tsv,validSummary,canonicalSummary,type Summary} from '../../lib/payroll-input-summary';
import {fourTabPreview,periodDays,warningText} from '../../lib/payroll-four-tab-preview';
import {comparePayrollCode,comparePayrollDepartment,departmentOrderKey,type PayrollExportOrder} from '../../lib/payroll-export-order';
const allCols=Object.values(groups).flat();
const primaryTabs=['01_NHAN_VIEN','02_LUONG_BAO_HIEM','03_CONG_SVC','04_CHAM_CONG','05_DOANH_THU_CHI_PHI_BU'];
const names=['01. Nhân viên','02. Lương & bảo hiểm','03. Công & SVC','04. Chấm công','05. Doanh thu & chi phí BU'];
export default function PayrollInputSummary({canExport=true}:{canExport?:boolean}={}){
 const [year,setYear]=useState(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())),[units,setUnits]=useState<Unit[]>([]),[monthNumber,setMonthNumber]=useState(''),[checked,setChecked]=useState<string[]|null>(null),[previewSelection,setPreviewSelection]=useState<string[]|null>(null),[order,setOrder]=useState<PayrollExportOrder|null>(null),[summaries,setSummaries]=useState<Summary[]>([]),[busy,setBusy]=useState(false),[loadingPeriods,setLoadingPeriods]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[tab,setTab]=useState('EMPLOYEE_INPUT'),[dept,setDept]=useState(''),[query,setQuery]=useState(''),[group,setGroup]=useState('Tất cả');
 const seq=useRef(0),periodSeq=useRef(0);
 const [retry,setRetry]=useState(0);
 const [periodError,setPeriodError]=useState('');
 const [exporting,setExporting]=useState(false),[exportStatus,setExportStatus]=useState('');
 const [departmentExclusions,setDepartmentExclusions]=useState<Record<string,boolean>>({});
 const [scopeOpen,setScopeOpen]=useState(false);
 const [previewOpen,setPreviewOpen]=useState(false);
 const [activePreviewBU,setActivePreviewBU]=useState('');
 const scopeId=useId(),previewId=useId();
 const [view,setView]=useState(primaryTabs[0]),[advanced,setAdvanced]=useState(false);
 const month=monthNumber&&/^\d{1,4}$/.test(year)&&validYear(Number(year)) ? `${year.padStart(4,'0')}-${monthNumber}-01` : '';
 const listedBUs=units.map(unit=>unit.bu_code);
 const selectedBUs=month?listedBUs.filter(bu=>checked===null||checked.includes(bu)):[];
 const excludedDepartments=useMemo(()=>{
  const activeBUs=new Set(selectedBUs);
  return new Set(Object.keys(order?.departments??{}).filter(key=>{
   const [bu,code]=key.split('|');
   return activeBUs.has(bu)&&canExport&&(departmentExclusions[key]??(code==='PT'));
  }));
 },[order,selectedBUs,departmentExclusions,canExport]);
 const exportDepartments=Object.keys(order?.departments??{}).sort((a,b)=>comparePayrollCode(a.split('|')[0],b.split('|')[0],order?.units)||comparePayrollCode(a,b,order?.departments));
 const hasExportDepartments=canExport&&exportDepartments.some(key=>selectedBUs.includes(key.split('|')[0]));
 const defaultPreviewBU=listedBUs.includes('GD')?'GD':listedBUs[0];
 const previewBUs=month?listedBUs.filter(bu=>previewSelection===null?bu===defaultPreviewBU:previewSelection.includes(bu)):[];
 const data=summaries.find(summary=>summary.period.bu_code===activePreviewBU)??summaries[0]??null;
 const allSelected=listedBUs.length>0&&selectedBUs.length===listedBUs.length;

 function resetPreview(){
  seq.current++;setSummaries([]);setBusy(false);setError('');setMessage('');setDept('');
  setQuery('');setTab('EMPLOYEE_INPUT');setView(primaryTabs[0]);setAdvanced(false);setExportStatus('');
 }
 function chooseBU(bu:string, enabled:boolean){
  setDept('');
  setChecked(previous=>enabled?[...new Set([...(previous??listedBUs),bu])]:(previous??listedBUs).filter(code=>code!==bu));
  setExportStatus('');
 }
 useEffect(()=>{
  const id=++periodSeq.current;
  const controller=new AbortController();
  setSummaries([]);setChecked(null);setPreviewSelection(null);setUnits([]);setOrder(null);setDepartmentExclusions({});
  setError('');setPeriodError('');setBusy(false);setExportStatus('');setLoadingPeriods(true);
  const options={cache:'no-store' as const,signal:controller.signal};
  void(async()=>{
   try{
    const [periodResponse,orderResponse]=await Promise.all([
     fetch('/api/payroll/units',options),
     fetch('/api/payroll/sheets-export',options),
    ]);
    const [periodResult,orderResult]=await Promise.all([periodResponse.json(),orderResponse.json()]);
    if(!periodResponse.ok)throw Error(periodResult.error);
    if(!orderResponse.ok)throw Error(orderResult.error);
    if(id===periodSeq.current){
     if(!Array.isArray(periodResult.units)||!orderResult.units||!orderResult.departments)throw Error('Danh mục đơn vị không hợp lệ.');
     setUnits(periodResult.units.filter((u:Unit)=>u.is_active));
     setOrder(orderResult);
    }
   }catch(e){
    if(id===periodSeq.current&&!controller.signal.aborted)setPeriodError(e instanceof Error?e.message:'Không tải được danh mục đơn vị.');
   }finally{if(id===periodSeq.current)setLoadingPeriods(false);}
  })();
  return()=>{controller.abort();periodSeq.current++;seq.current++;};
 },[retry]);
 async function load(){
  if(!previewBUs.length||!month||busy||exporting)return;
  setPreviewOpen(false);
  resetPreview();
  const id=seq.current;
  setBusy(true);
  try{
   const results=await Promise.allSettled(previewBUs.map(async bu=>{
    const response=await fetch('/api/payroll/input-summary?'+new URLSearchParams({bu,month}),{cache:'no-store'});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Không tải được dữ liệu.');
    if(!validSummary(result,bu,month))throw Error('Dữ liệu trả về không hợp lệ.');
    return canonicalSummary(result);
   }));
   if(id!==seq.current)return;
   setSummaries(results.flatMap(result=>result.status==='fulfilled'?[result.value]:[]));
   setActivePreviewBU(previewBUs.includes('GD')?'GD':previewBUs[0]);
   setError(results.flatMap((result,index)=>result.status==='rejected'?
    [previewBUs[index]+' · '+(result.reason instanceof Error?result.reason.message:'Không tải được dữ liệu.')]:[]).join(' | '));
  }finally{if(id===seq.current)setBusy(false);}
 }
 const sets=data?tables(data):{},source=sets[tab]||[],departments=[...new Set((sets.EMPLOYEE_INPUT||[]).map(r=>cell(r.department_code)).filter(Boolean))].sort((a,b)=>comparePayrollDepartment(String(data?.period.bu_code??''),a,b,order??undefined));
 const rows=tab==='EMPLOYEE_INPUT'?source.filter(r=>(!dept||r.department_code===dept)&&(!query||`${cell(r.employee_code)} ${cell(r.full_name)}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))):source;
 const fullCols=columns(source,tab==='EMPLOYEE_INPUT'?[...allCols,'warnings']:[]),cols=tab==='EMPLOYEE_INPUT'&&group!=='Tất cả'?[...new Set(['employee_code','full_name',...groups[group]])]:fullCols;
 async function copy(){if(!canExport)return;try{await navigator.clipboard.writeText(tsv(source,fullCols));setMessage('Đã sao chép toàn bộ bảng '+tab+' (không áp dụng bộ lọc).');}catch{setMessage('Không sao chép được. Kiểm tra quyền clipboard.');}}
 function download(){if(!data||!canExport)return;const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`PAYROLL_INPUT_${data.period.bu_code}_${data.period.payroll_month}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function exportSheets() {
  if(!canExport)return;
  if (!selectedBUs.length || !month || exporting) return;
  const id = seq.current;
  setExporting(true);
  setExportStatus('');
  try {
   const response = await fetch('/api/payroll/sheets-export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ buCodes:selectedBUs, month, excludedDepartmentKeys:[...excludedDepartments] }),
   });
   const result = await response.json();
   if (!response.ok) throw new Error(result.error || 'Xuất dữ liệu thất bại.');
   if (id === seq.current) setExportStatus(`Đã cập nhật 5 tab cho ${selectedBUs.join(', ')} · ${month.slice(0,7)}.`);
  } catch (error) {
   if (id === seq.current) setExportStatus(error instanceof Error ? error.message : 'Xuất dữ liệu thất bại.');
  } finally { setExporting(false); }
 }
 const preview=useMemo(()=>{if(!data)return {tables:[],error:''};try{return {tables:fourTabPreview(data,order??undefined,excludedDepartments),error:''};}catch(e){return {tables:[],error:e instanceof Error?e.message:'Không tạo được bảng xem trước.'};}},[data,order,excludedDepartments]);
 const visible=preview.tables.find(t=>t.name===view);
 const roster=new Map((data?.employee_rows??[]).map(row=>[row.employee_code,row]));
 const visibleRoster=preview.tables[0]?.rows??[];
 const visibleDepartmentCodes=new Set(visibleRoster.map(row=>roster.get(row.employee_code)?.department_code));
 const previewDepartments=departments.filter(code=>visibleDepartmentCodes.has(code));
 const departmentNames=new Map((data?.employee_rows??[]).flatMap(row=>
  typeof row.department_code==='string'&&typeof row.department_name==='string'&&row.department_name
   ?[[row.department_code,row.department_name] as const]:[]));
 const matches=(r:Record<string,unknown>)=>{const employee=roster.get(r.employee_code);return (!dept||employee?.department_code===dept)&&(!query||`${cell(r.employee_code)} ${cell(r.full_name)}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')));};
 function renderTable(table:NonNullable<typeof visible>,filter:boolean){
  return <PayrollPreviewTable key={table.name} table={table}
   rows={filter?table.rows.filter(matches):table.rows} period={String(data?.period.payroll_month??'')}/>;
 }
 return <>
 <section className="panel" aria-label="Kỳ lương và phạm vi xuất">
  <div className={styles.toolbar}>
   <label className={styles.year}>Năm<input type="number" min="1" max="9999" value={year} disabled={exporting}
    onChange={e=>{resetPreview();setYear(e.target.value);setScopeOpen(false);setPreviewOpen(false);}}/></label>
   <label className={styles.month}>Tháng<select value={monthNumber} disabled={exporting||loadingPeriods} onChange={e=>{
    resetPreview();setMonthNumber(e.target.value);setChecked(null);setPreviewSelection(null);setDepartmentExclusions({});setScopeOpen(false);setPreviewOpen(false);
   }}><option value="">Chọn tháng</option>{Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0')).map(m=>
    <option key={m} value={m}>{m}</option>)}</select></label>
   <div className={styles.actions}>
    {month&&listedBUs.length>0&&<button className="phase-secondary" type="button"
     aria-expanded={previewOpen} aria-controls={previewId} disabled={busy||exporting}
     onClick={()=>{setPreviewOpen(value=>!value);setScopeOpen(false);}}>
     BU xem trước · {previewBUs.length===1?previewBUs[0]:previewBUs.length+' BU'}
    </button>}
    {canExport&&month&&order&&listedBUs.length>0&&
     <button className="phase-secondary" type="button" aria-expanded={scopeOpen} aria-controls={scopeId}
      onClick={()=>{setScopeOpen(value=>!value);setPreviewOpen(false);}}>
      Phạm vi xuất · {selectedBUs.length} BU
     </button>}
    <button className="phase-secondary" type="button" disabled={!previewBUs.length||busy||exporting||loadingPeriods} onClick={()=>void load()}>
     {busy?'Đang tải…':`Xem trước${previewBUs.length===1?' '+previewBUs[0]:previewBUs.length?' · '+previewBUs.length+' BU':''}`}
    </button>
    {canExport&&<button className="phase-primary phase-secondary" type="button" disabled={!selectedBUs.length||exporting||busy||!order} onClick={()=>void exportSheets()}>
     {exporting?'Đang xuất…':`Xuất 5 tab${selectedBUs.length?' · '+selectedBUs.length+' BU':''}`}
    </button>}
   </div>
  </div>
  {month&&order&&!listedBUs.length&&<p>Chưa có đơn vị đang hoạt động.</p>}
  {month&&listedBUs.length>0&&<div id={previewId} hidden={!previewOpen} className={styles.previewOptions}>
   <fieldset disabled={busy||exporting}>
    <legend>Chọn BU xem trước</legend>
    <div className={styles.choices}>
     {listedBUs.map(bu=><label key={bu}>
      <input type="checkbox" checked={previewBUs.includes(bu)} onChange={event=>{
       resetPreview();
       setPreviewSelection(event.target.checked?[...previewBUs,bu]:previewBUs.filter(code=>code!==bu));
      }}/>{bu}
     </label>)}
    </div>
   </fieldset>
  </div>}
  {canExport&&month&&order&&listedBUs.length>0&&<div id={scopeId} hidden={!scopeOpen} className={styles.scopePanel}>
   <fieldset disabled={exporting||busy}>
    <legend>Đơn vị xuất</legend>
    <div className={styles.choices}>
     <label><input type="checkbox" checked={allSelected}
      onChange={e=>{setDept('');setExportStatus('');setChecked(e.target.checked?null:[]);}}/>Tất cả đơn vị</label>
     {units.map(unit=><label key={unit.bu_code}>
      <input type="checkbox" checked={selectedBUs.includes(unit.bu_code)}
       onChange={e=>chooseBU(unit.bu_code,e.target.checked)}/>
      {unit.bu_code}
     </label>)}
    </div>
   </fieldset>
   {hasExportDepartments&&<fieldset disabled={exporting||busy} className={styles.exclusions}>
    <legend>Bộ phận không xuất{excludedDepartments.size>0?` · ${excludedDepartments.size}`:''}</legend>
    <p>Áp dụng cho bảng nhân viên ở tab 01–04. Tab 05 tổng hợp theo BU.</p>
    {selectedBUs.map(bu=>{
     const keys=exportDepartments.filter(key=>key.startsWith(bu+'|'));
     if(!keys.length)return null;
     const skipped=keys.filter(key=>excludedDepartments.has(key)).map(key=>key.slice(bu.length+1));
     return <details key={bu}>
      <summary className={skipped.length?styles.excludedSummary:undefined}>
       {bu} · {skipped.length?`Không xuất ${skipped.join(', ')}`:'Xuất tất cả bộ phận'}
      </summary>
      <div className={styles.choices}>
       {keys.map(key=>{
        const code=key.slice(bu.length+1);
        const name=order.departmentNames?.[key];
        return <label key={key}><input type="checkbox" checked={excludedDepartments.has(key)} onChange={e=>{
         const excluded=e.target.checked;
         setDepartmentExclusions(previous=>({...previous,[key]:excluded}));
         setDept('');setExportStatus('');
        }}/>{name?`${code} — ${name}`:code}</label>;
       })}
      </div>
     </details>;
    })}
   </fieldset>}
  </div>}
  {loadingPeriods&&<p role="status">Đang tải danh mục đơn vị…</p>}{periodError&&<p role="alert">{periodError} <button className="phase-secondary" type="button" onClick={()=>setRetry(n=>n+1)}>Thử lại</button></p>}{error&&<p role="alert">{error}</p>}{exportStatus&&<p role="status">{exportStatus}</p>}
 </section>{data&&<div className="panel">
  {summaries.length>1&&<div className={styles.resultUnits} role="group" aria-label="Kết quả xem trước theo BU">
   {summaries.map(summary=>{
    const bu=cell(summary.period.bu_code);
    const active=summary===data;
    return <button key={bu} type="button" className={active?'phase-primary phase-secondary':'phase-secondary'}
     aria-pressed={active} onClick={()=>{setActivePreviewBU(bu);setDept('');setMessage('');}}>{bu}</button>;
   })}
  </div>}
  <div className={styles.previewHeading}>
   <h2>{cell(data.period.bu_code)} · {cell(data.period.payroll_month).slice(0,7)}</h2>
   <span>{visibleRoster.length} nhân viên trong bảng xem trước</span>
   <details className={styles.warnings}>
    <summary>{data.warnings.length?`Cảnh báo dữ liệu · ${data.warnings.length}`:'Ghi chú dữ liệu'}</summary>
    {data.warnings.length>0&&<ul>{data.warnings.map((w,i)=><li key={i}>{warningText(w)}</li>)}</ul>}
    <p>Ô trống khác số 0. Tổng công hoặc điều kiện SVC còn thiếu dữ liệu sẽ để trống khi xuất sang Google Sheets.</p>
   </details>
  </div>
  {preview.error&&<p role="alert">{preview.error}</p>}
  <div className={styles.previewFilters}><label>Bộ phận<select value={dept} onChange={e=>setDept(e.target.value)}><option value="">All</option>{previewDepartments.map(d=><option key={d} value={d}>{departmentLabel(cell(data.period.bu_code),order?.departmentNames?.[departmentOrderKey(cell(data.period.bu_code),d)]??departmentNames.get(d)??d)}</option>)}</select></label><label>Tìm nhân viên<input placeholder="Mã hoặc tên" value={query} onChange={e=>setQuery(e.target.value)}/></label></div><div className="phase-tabs" role="group" aria-label="Năm bảng dữ liệu">{primaryTabs.map((k,i)=><button key={k} type="button" aria-pressed={view===k} onClick={()=>setView(k)}>{names[i]}</button>)}</div>{visible&&renderTable(visible,visible.name!=='05_DOANH_THU_CHI_PHI_BU')}{view==='02_LUONG_BAO_HIEM'&&<p>Tỷ lệ bảo hiểm lấy theo chính sách. Nếu công ty không tham gia công đoàn, hai cột công đoàn bằng 0. Nếu nhân viên không là đoàn viên, đoàn phí nhân viên bằng 0.</p>}<details open={advanced} onToggle={e=>setAdvanced(e.currentTarget.open)} style={{marginTop:24}}><summary>Kiểm tra nâng cao – dữ liệu kỹ thuật</summary>{advanced&&<><p>Chỉ dùng để đối chiếu; JSON chứa dữ liệu lương nhạy cảm, chỉ lưu tại nơi được cấp quyền.</p><div className="filters"><label>Bảng kỹ thuật<select value={tab} onChange={e=>{setTab(e.target.value);setMessage('');}}>{Object.keys(sets).map(k=><option key={k}>{k}</option>)}</select></label>{tab==='EMPLOYEE_INPUT'&&<label>Nhóm cột<select value={group} onChange={e=>setGroup(e.target.value)}>{['Tất cả',...Object.keys(groups)].map(g=><option key={g}>{g}</option>)}</select></label>}{canExport&&<><button type="button" disabled={!fullCols.length} onClick={()=>void copy()}>Sao chép bảng kỹ thuật (TSV)</button><button type="button" onClick={download}>Tải JSON đầy đủ</button></>}</div>{message&&<p role="status">{message}</p>}<p>{rows.length}/{source.length} dòng · {cols.length} cột</p><div className="tablewrap phase-fixed-first"><table><thead><tr>{cols.map(k=><th key={k} style={{position:'sticky',top:0,background:'#f1f4f6',whiteSpace:'nowrap'}}>{k}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{cols.map(k=><td key={k} title={cell(r[k])} style={{whiteSpace:'nowrap',maxWidth:350,overflow:'hidden',textOverflow:'ellipsis'}}>{cell(r[k])}</td>)}</tr>)}</tbody></table></div></>}</details></div>}</>;
}

export function PayrollPreviewTable({table:t,rows,period}:{
 table:ReturnType<typeof fourTabPreview>[number];rows:Record<string,unknown>[];period:string;
}){
  const codes=t.codes.filter(code=>t.name!=='04_CHAM_CONG'||!/^\d+$/.test(code)||Number(code)<=periodDays(period));
  const pin=(code:string)=>code==='employee_code'||code==='full_name'?code:undefined;
  const hasEmployeeCode=codes.includes('employee_code');
  return <div className="tablewrap payroll-preview-table" data-erp-custom-pins
   data-has-employee-code={hasEmployeeCode} role="region" aria-label={t.name} tabIndex={0}>
   <table><thead><tr>{codes.map(code=><th key={code} data-payroll-pin={pin(code)} scope="col">
    {t.labels[t.codes.indexOf(code)]}<br/><small>{code}</small>
    {t.name==='04_CHAM_CONG'&&/^\d+$/.test(code)&&<><br/><small>
     {['CN','T2','T3','T4','T5','T6','T7'][new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7))-1,Number(code))).getUTCDay()]}
    </small></>}
   </th>)}</tr></thead>
   <tbody>{rows.map((row,i)=><tr key={i}>{codes.map(code=><td key={code} data-payroll-pin={pin(code)}>
    <span title={cell(row[code])}>{cell(row[code])}</span>
   </td>)}</tr>)}</tbody></table>
   <p>{rows.length}/{t.rows.length} dòng</p>
  </div>;
 }
