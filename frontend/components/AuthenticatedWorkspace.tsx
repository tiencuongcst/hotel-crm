'use client';
import {useState,useEffect,useRef} from 'react';
import WorkspaceTables from './WorkspaceTables';
import PayrollManual from './payroll/PayrollManual';
import {payrollManualAccess} from '../lib/payroll-manual';
import PayrollPeriods from './payroll/PayrollPeriods';
import PayrollBuFinancials from './payroll/PayrollBuFinancials';
import PayrollInputSummary from './payroll/PayrollInputSummary';
import {canManagePeriods,canViewPayroll,canEditPayroll} from '../lib/payroll-periods';
import Uniforms from './hr/Uniforms';
import Leaves from './hr/Leaves';
import Employees from './hr/Employees';
import EmployeeMovements from './hr/EmployeeMovements';
import {fullRights} from '../lib/employee-profile';
import Contracts from './hr/Contracts';
import RoleSetup from './access/RoleSetup';
import StaffAccounts from './access/StaffAccounts';
import Dashboard from './hr/Dashboard';
import ShiftCalendar from './workforce/ShiftCalendar';
import ShiftSetup from './workforce/ShiftSetup';
import CatalogSetup from './system/CatalogSetup';
import {catalog} from '../lib/system-catalog';
import {visible,can} from '../lib/preview';
import {canonicalWorkspacePage,workspaceLocation,workspaceUrl,sameLocation,workspaceEntry,type WorkspaceEntry,type WorkspaceLocation,type ProfileView} from '../lib/workspace-navigation';
import type {Account} from '../lib/server/auth';
export default function Home({account,initialPage}:{account:Account;initialPage:string}){
 const mainRef=useRef<HTMLElement>(null);
 const [dirty,setDirty]=useState(false);
 const [profileName,setProfileName]=useState('');
 const [profileSidebarOpen,setProfileSidebarOpen]=useState(false);
 useEffect(()=>{setProfileSidebarOpen(false);},[profileName]);
 useEffect(()=>{const f=(e:Event)=>setDirty(!!(e as CustomEvent).detail);window.addEventListener('tgp-workforce-dirty',f);return()=>window.removeEventListener('tgp-workforce-dirty',f);},[]);
 const [location,setLocation]=useState<WorkspaceLocation>({page:canonicalWorkspacePage(initialPage)});
 const [open,setOpen]=useState(false),[collapsed,setCollapsed]=useState(false);
 const grant=account.grant;
 const manualAccess=payrollManualAccess(account);
 const canSeeMovements=grant.scope.all&&fullRights.every(right=>can(grant,right));
 const labels=['','Quản lý lịch','Quản lý nhân sự','Quản lý tiền lương','Thiết lập hệ thống','Quản lý phân quyền','Thay đổi trong kỳ'];
 const existing=visible(grant).filter(group=>group.name).map(group=>({
  name:group.name==='Quản lý công'?'Quản lý lịch':group.name,
  pages:group.pages.filter(page=>page.id!=='scopes'&&(page.id!=='roles'||!group.pages.some(item=>item.id==='permissions')))
   .map(page=>page.id==='roles'?{...page,id:'permissions',name:'Phân quyền chức năng'}:
    page.id==='shift-setup'?{...page,name:'Thiết lập ca'}:page),
 }));
 let access=existing.find(group=>group.name==='Quản lý phân quyền');
 if(account.isAdmin){
  if(!access){access={name:'Quản lý phân quyền',pages:[]};existing.push(access);}
  access.pages.push({id:'accounts',name:'Tài khoản',rights:[]});
 }
 const menu=[
  {name:'',pages:[{id:'dashboard',name:'Trang chủ',rights:[] as [string,string][]}]},
  ...existing,
  {name:'Quản lý tiền lương',pages:[
   ...(canViewPayroll(account)?[
    {id:'payroll-periods',name:'Kỳ lương',rights:[] as [string,string][]},
    {id:'payroll-bu-financials',name:'Tài chính đơn vị',rights:[] as [string,string][]},
    {id:'payroll-input-summary',name:'Dữ liệu tính lương',rights:[] as [string,string][]},
   ]:[]),
   ...((manualAccess.svc||manualAccess.work)?[{id:'payroll-manual',name:'Nhập SVC, OT và công',rights:[] as [string,string][] }]:[]),
  ]},
  ...(canSeeMovements?[{name:'Thay đổi trong kỳ',pages:[{id:'employee-movements',name:'Biến động nhân sự',rights:[] as [string,string][] }]}]:[]),
 ].filter(group=>group.pages.length).sort((a,b)=>labels.indexOf(a.name)-labels.indexOf(b.name));
 const available=menu.flatMap(group=>group.pages);
 const current=available.find(page=>page.id===location.page)??available[0];
 const currentGroup=menu.find(group=>group.pages.some(page=>page.id===current?.id))?.name;
 const [expandedGroup,setExpandedGroup]=useState<string|null|undefined>(undefined);
 const openGroup=expandedGroup===undefined?currentGroup:expandedGroup;
 const mobileToggle=useRef<HTMLButtonElement>(null);
 const navigationRef=useRef({dirty,location});
 navigationRef.current={dirty,location};
 const entryRef=useRef<WorkspaceEntry|null>(null);
 const restoringRef=useRef<WorkspaceEntry|null>(null);
 const editorEntry=useRef<WorkspaceEntry|null>(null);
 const approvedBack=useRef<WorkspaceEntry|null>(null);

 useEffect(()=>{
  const initial=workspaceLocation(new URL(window.location.href).searchParams);
  if(initial.page===canonicalWorkspacePage(initialPage))setLocation(initial);
  const entry=workspaceEntry(window.history.state)??{id:window.crypto.randomUUID?.()??String(Date.now()),index:0};
  entryRef.current=entry;
  const oldPage=new URL(window.location.href).searchParams.get('page');
  const isAlias=oldPage!==null&&oldPage!==initial.page;
  window.history.replaceState({...window.history.state,tgpWorkspace:entry},'',
   isAlias?workspaceUrl(window.location.href,initial):undefined);
  const restore=(event:PopStateEvent)=>{
   const next=workspaceLocation(new URL(window.location.href).searchParams);
   const target=workspaceEntry(event.state);
   const active=entryRef.current;
   const restoring=restoringRef.current;
   const approved=approvedBack.current;
   approvedBack.current=null;
   restoringRef.current=null;
   if(restoring&&restoring.id===target?.id&&restoring.index===target.index)return;
   const approvedTarget=approved&&approved.id===target?.id&&approved.index===target.index;
   if(!approvedTarget&&!sameLocation(next,navigationRef.current.location)&&navigationRef.current.dirty&&
      active&&target?.id===active.id&&target.index!==active.index&&
      !window.confirm('Rời màn hình và bỏ các thay đổi chưa lưu?')){
    restoringRef.current=active;
    window.history.go(active.index-target.index);
    return;
   }
   entryRef.current=target??{id:window.crypto.randomUUID?.()??String(Date.now()),index:0};
   if(!target)window.history.replaceState({...window.history.state,tgpWorkspace:entryRef.current},'');
   navigationRef.current.location=next;
   setLocation(next);setExpandedGroup(undefined);setOpen(false);
  };
  window.addEventListener('popstate',restore);
  return()=>window.removeEventListener('popstate',restore);
 },[initialPage]);
 useEffect(()=>{
  if(!open)return;
  const close=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){
    setOpen(false);
    mobileToggle.current?.focus();
   }
  };
  window.addEventListener('keydown',close);
  return()=>window.removeEventListener('keydown',close);
 },[open]);

 function navigate(next:WorkspaceLocation,options:{replace?:boolean;allowDirty?:boolean}={}){
  if(restoringRef.current||approvedBack.current)return false;
  const active=navigationRef.current.location;
  if(sameLocation(next,active))return true;
  if(navigationRef.current.dirty&&!options.allowDirty){
   window.alert('Lưu hoặc hủy thay đổi trước khi chuyển màn hình.');
   return false;
  }
  const previous=entryRef.current??{id:window.crypto.randomUUID?.()??String(Date.now()),index:0};
  const entry={...previous,index:previous.index+(options.replace?0:1)};
  const url=workspaceUrl(window.location.href,next);
  if(options.replace)window.history.replaceState({tgpWorkspace:entry},'',url);
  else window.history.pushState({tgpWorkspace:entry},'',url);
  entryRef.current=entry;
  navigationRef.current.location=next;
  setLocation(next);
  return true;
 }

 const go=(id:string)=>{
  if(!navigate({page:id}))return;
  setExpandedGroup(undefined);
  setOpen(false);
  if(open)mobileToggle.current?.focus();
 };

 function openProfile(employee?:string,view:ProfileView='overview',allowDirty=false){
  const next:WorkspaceLocation=employee?{page:'employees',employee,view}:{page:'employees'};
  if(navigate(next,{allowDirty})&&view==='edit')editorEntry.current=entryRef.current;
 }

 function finishProfileEdit(employee:string){
  const active=entryRef.current;
  const edit=editorEntry.current;
  if(active&&edit&&active.id===edit.id&&active.index===edit.index&&navigationRef.current.location.view==='edit'){
   approvedBack.current={id:active.id,index:active.index-1};
   window.history.back();
   return;
  }
  navigate({page:'employees',employee,view:'overview'},{replace:true,allowDirty:true});
 }

 async function logout(){
  if(dirty){
   window.alert('Lưu hoặc hủy thay đổi trước khi đăng xuất.');
   return;
  }
  try{
   const response=await fetch('/api/auth/logout',{method:'POST'});
   if(!response.ok)window.alert('Đã yêu cầu kết thúc phiên; hãy kiểm tra lại kết nối.');
   window.location.replace('/login');
  }catch{
   window.alert('Không thể đăng xuất. Thử lại.');
  }
 }

 const showingProfile=current.id==='employees'&&!!profileName;
 const sidebarCollapsed=showingProfile?!profileSidebarOpen:collapsed;
 return <div className={sidebarCollapsed?'shell sidebar-collapsed':'shell'}>
  <button className={open?'scrim shown':'scrim'} onClick={()=>{
   setOpen(false);
   mobileToggle.current?.focus();
  }} aria-label="Đóng menu" tabIndex={-1}/>
  <aside id="main-sidebar" className={open?'sidebar opened':'sidebar'}>
   <div className="brand">TGP ERP<small>HỆ THỐNG QUẢN TRỊ</small></div>
   <nav aria-label="Menu chính">
    {menu.map((group,index)=>{
     const isExpanded=group.name===openGroup;
     const isCurrent=!!group.name&&group.name===currentGroup;
     const panelId='sidebar-group-'+index;
     const pages=group.pages.map(page=><button type="button" key={page.id}
      className={current?.id===page.id?'nav active':'nav'}
      aria-current={current?.id===page.id?'page':undefined}
      onClick={()=>go(page.id)}>{page.name}</button>);
     return <section key={group.name||'home'} className="sidebar-group">
      {group.name?<><h2>
       <button type="button" className={isCurrent?'sidebar-group-button current':'sidebar-group-button'}
        aria-expanded={isExpanded} aria-controls={panelId}
        onClick={()=>setExpandedGroup(isExpanded?null:group.name)}>
        {group.name}<span className="sidebar-chevron" aria-hidden="true"/>
       </button>
      </h2><div id={panelId} hidden={!isExpanded} className="sidebar-pages">{pages}</div></>:pages}
     </section>;
    })}
   </nav>
   <div className="sidefoot">Phiên bản 0.6</div>
  </aside>
  <div className="workspace">
   <header className="workspace-header">
    <button type="button" className="menu-toggle" ref={mobileToggle} onClick={()=>setOpen(!open)}
     aria-label={open?'Đóng menu':'Mở menu'} aria-controls="main-sidebar" aria-expanded={open}>☰</button>
    <button type="button" className="desktop-toggle" onClick={()=>showingProfile?setProfileSidebarOpen(!profileSidebarOpen):setCollapsed(!collapsed)}
     aria-label={sidebarCollapsed?'Mở menu':'Thu gọn menu'} aria-controls="main-sidebar" aria-expanded={!sidebarCollapsed}>☰</button>
    <div className={showingProfile?'crumb ep-breadcrumb':'crumb'}>
     {currentGroup&&<span className="crumb-group">{currentGroup}</span>}
     {showingProfile?<><span aria-hidden="true">/</span><span>{current.name}</span><span aria-hidden="true">/</span><h1>{profileName}</h1></>:<h1>{current.name}</h1>}
    </div>
    <div className={showingProfile?'account ep-account':'account'}>
     {showingProfile&&<span className="ep-account-icon" aria-hidden="true">{account.name.trim().charAt(0).toLocaleUpperCase('vi')}</span>}
     <span>{account.name}</span><button type="button" onClick={logout}>Đăng xuất</button>
    </div>
   </header>
   <main ref={mainRef} className={current?.id==='shifts'?'workforce-main':undefined}>
    {current.id==='dashboard'?<Dashboard name={account.name}/>:
     current.id==='accounts'?<StaffAccounts currentUsername={account.username}/>:
     current.id==='permissions'?<RoleSetup/>:
     current.id==='payroll-bu-financials'?<PayrollBuFinancials canEdit={canEditPayroll(account)}/>:
     current.id==='payroll-input-summary'?<PayrollInputSummary canExport={canManagePeriods(account)}/>:
     current.id==='payroll-periods'?<PayrollPeriods canEdit={canEditPayroll(account)}/>:
     current.id==='payroll-manual'?<PayrollManual access={manualAccess}/>:
     current.id==='contracts'?<Contracts grant={grant}/>:
     current.id==='employee-movements'?<EmployeeMovements/>:
     current.id==='employees'?<Employees grant={grant} onProfileName={setProfileName} employeeCode={location.employee}
      profileView={location.view??'overview'} onProfileNavigate={openProfile} onProfileEditEnd={finishProfileEdit}/>:
     current.id==='uniforms'?<Uniforms grant={grant} section={location.section} onSection={section=>navigate({page:'uniforms',section:section==='balance'?undefined:section})}/>:
     current.id==='leave'?<Leaves grant={grant} section={location.section} onSection={section=>navigate({page:'leave',section:section==='balance'?undefined:section})}/>:
     catalog(current.id)?<CatalogSetup key={current.id} id={current.id}/>:
     current.id==='shift-setup'?<ShiftSetup/>:
     current.id==='shifts'?<ShiftCalendar grant={grant}/>:
     <section className="panel"><p>Chức năng này chưa được triển khai.</p></section>}
   </main>
   <WorkspaceTables main={mainRef}/>
  </div>
 </div>;
}
