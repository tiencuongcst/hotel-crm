'use client';
import {UiTabs,UiActions} from "./ui/UiLayout";
import {useState,useEffect,useLayoutEffect,useRef} from 'react';
import dynamic from 'next/dynamic';
import {userGuideAccess} from '../lib/user-guide';
import {canViewRevenueHub} from '../lib/revenue-hub/distribution';
import WorkspaceTables from './WorkspaceTables';
import MobileWorkspaceNavigation from './MobileWorkspaceNavigation';
import {erpAlert,erpConfirm} from './ErpDialogs';
import {canMonitorSvc,payrollManualAccess} from '../lib/payroll-manual';
import {hasPayrollManagement,managementPages} from '../lib/payroll-management';
import {canManageAdvances,canReconcileAdvances,canViewAdvances} from '../lib/salary-advance-access';
import {canEditFinancialAdjustments,canViewFinancialAdjustments} from '../lib/financial-adjustment-access';
import {canManagePeriods,canViewPayroll,canViewBuFinancials,canEditBuFinancials} from '../lib/payroll-periods';
import {leaveAdjustmentNavigationMessage} from '../lib/leave';
import {directoryAccess} from '../lib/hr-directory';
import {contractReadRights} from '../lib/contracts';
import {profileReadRights} from '../lib/employee-profile';
import {hasFunctionalScope} from '../lib/functional-scope';
import Dashboard from './hr/Dashboard';
import DashboardIcon,{type DashboardIconName} from './hr/DashboardIcon';
import {workHoursAccess} from '../lib/work-hours-access';
import {catalog,systemSetupAccess} from '../lib/system-catalog';
import {visible,can} from '../lib/preview';
import {canonicalWorkspacePage,workspaceLoginUrl,workspaceLocation,workspaceUrl,sameLocation,workspaceEntry,type WorkspaceEntry,type WorkspaceLocation,type ProfileView} from '../lib/workspace-navigation';
import {installWorkspaceSession,withWorkspaceSessionLock,type WorkspaceSessionState} from '../lib/workspace-session';
import {WorkspacePreferences} from '../lib/workspace-preferences';
import {ErpLoading} from './ErpLoading';
import type {Account} from '../lib/server/auth';
import NotificationCenter from './notifications/NotificationCenter';
// Load only the selected module; authorization and navigation remain in the workspace.
const BreakfastReportSetup=dynamic(()=>import('./breakfast/BreakfastReportSetup'),{loading:()=> <ErpLoading/>});
const RevenueHub=dynamic(()=>import('./revenue-hub/RevenueWorkspace'),{loading:()=> <ErpLoading/>});
const StaffMeals=dynamic(()=>import('./staff-meals/StaffMeals'),{loading:()=> <ErpLoading/>});
const RoomHub=dynamic(()=>import('./room-hub/RoomHub'),{loading:()=> <ErpLoading/>});
const BreakfastMenu=dynamic(()=>import('./breakfast/BreakfastMenu'),{loading:()=> <ErpLoading/>});
const UserGuide=dynamic(()=>import('./guide/UserGuide'),{loading:()=> <ErpLoading/>});
const PayrollManual=dynamic(()=>import('./payroll/PayrollManual'),{loading:()=> <ErpLoading/>});
const SalaryAdvances=dynamic(()=>import('./payroll/SalaryAdvances'),{loading:()=> <ErpLoading/>});
const PayrollPeriods=dynamic(()=>import('./payroll/PayrollPeriods'),{loading:()=> <ErpLoading/>});
const PayrollManagement=dynamic(()=>import('./payroll/PayrollManagement'),{loading:()=> <ErpLoading/>});
const PayrollAnalytics=dynamic(()=>import('./payroll/PayrollAnalytics'),{loading:()=> <ErpLoading/>});
const PayrollYearEndBonus=dynamic(()=>import('./payroll/PayrollYearEndBonus'),{loading:()=> <ErpLoading/>});
const PayrollBuFinancials=dynamic(()=>import('./payroll/PayrollBuFinancials'),{loading:()=> <ErpLoading/>});
const PayrollFinancialAdjustments=dynamic(()=>import('./payroll/PayrollFinancialAdjustments'),{loading:()=> <ErpLoading/>});
const PayrollInputSummary=dynamic(()=>import('./payroll/PayrollInputSummary'),{loading:()=> <ErpLoading/>});
const Uniforms=dynamic(()=>import('./hr/Uniforms'),{loading:()=> <ErpLoading/>});
const Leaves=dynamic(()=>import('./hr/Leaves'),{loading:()=> <ErpLoading/>});
const Employees=dynamic(()=>import('./hr/Employees'),{loading:()=> <ErpLoading/>});
const EmployeeDirectory=dynamic(()=>import('./hr/EmployeeDirectory'),{loading:()=> <ErpLoading/>});
const Contracts=dynamic(()=>import('./hr/Contracts'),{loading:()=> <ErpLoading/>});
const RoleSetup=dynamic(()=>import('./access/RoleSetup'),{loading:()=> <ErpLoading/>});
const StaffAccounts=dynamic(()=>import('./access/StaffAccounts'),{loading:()=> <ErpLoading/>});
const ShiftCalendar=dynamic(()=>import('./workforce/ShiftCalendar'),{loading:()=> <ErpLoading/>});
const ShiftSetup=dynamic(()=>import('./workforce/ShiftSetup'),{loading:()=> <ErpLoading/>});
const SeasonalPayroll=dynamic(()=>import('./workforce/SeasonalPayroll'),{loading:()=> <ErpLoading/>});
const CatalogSetup=dynamic(()=>import('./system/CatalogSetup'),{loading:()=> <ErpLoading/>});
const sidebarMenuIcons:Record<string,DashboardIconName>={
 'Quản lý lịch':'calendar','Quản lý nhân sự':'people','Quản lý tiền lương':'layers','Quản lý lương':'layers',
 'Thiết lập hệ thống':'settings','Quản lý phân quyền':'shield',
};
const workspaceGroupLabel=(group:string)=>group==='Quản lý tiền lương'?'Chấm công & SVC':group;
const dashboardMonth=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',month:'2-digit',year:'numeric'});
export default function Home({account,initialPage}:{account:Account;initialPage:string}){
 const mainRef=useRef<HTMLElement>(null);
 const accountMenuRef=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const dismiss=(event:PointerEvent)=>{
   const menu=accountMenuRef.current;
   if(menu?.open&&event.target instanceof Node&&!menu.contains(event.target))menu.open=false;
  };
  document.addEventListener('pointerdown',dismiss);
  return ()=>document.removeEventListener('pointerdown',dismiss);
 },[]);
 const [dirty,setDirty]=useState(false);
 const [sessionState,setSessionState]=useState<WorkspaceSessionState>('ready');
 const session=useRef<ReturnType<typeof installWorkspaceSession>|null>(null);
 useLayoutEffect(()=>{
  const installed=installWorkspaceSession(account.username,setSessionState);
  session.current=installed;
  return ()=>{installed.dispose();session.current=null;};
 },[account.username]);
 const [profileName,setProfileName]=useState('');
 const [profileSidebarOpen,setProfileSidebarOpen]=useState(false);
 useEffect(()=>{setProfileSidebarOpen(false);},[profileName]);
 useEffect(()=>{const f=(e:Event)=>setDirty(!!(e as CustomEvent).detail);window.addEventListener('tgp-workforce-dirty',f);return()=>window.removeEventListener('tgp-workforce-dirty',f);},[]);
 const [locationReady,setLocationReady]=useState(false);
 const [location,setLocation]=useState<WorkspaceLocation>({page:canonicalWorkspacePage(initialPage)});
 const [open,setOpen]=useState(false),[collapsed,setCollapsed]=useState(false);
 const grant=account.grant;
 const manualAccess=payrollManualAccess(account);
 const directory=directoryAccess(grant,account.isAdmin);
 const canSeeMovements=can(grant,'dashboard.movements.view')&&directory.staff;
 const canSeeAlerts=can(grant,'dashboard.record_alerts.view')&&((hasFunctionalScope(grant,'employees')&&profileReadRights.every(right=>can(grant,right)))||
  (hasFunctionalScope(grant,'contracts')&&contractReadRights.every(right=>can(grant,right))));
 const labels=['','Quản lý lịch','Quản lý nhân sự','Quản lý tiền lương','Quản lý lương','Thiết lập hệ thống','Quản lý phân quyền'];
 const existing=visible(grant).filter(group=>group.name).map(group=>({
  name:group.name==='Quản lý công'?'Quản lý lịch':group.name,
  pages:group.pages.filter(page=>page.id!=='scopes'&&(page.id!=='roles'||!group.pages.some(item=>item.id==='permissions')))
   .map(page=>page.id==='roles'?{...page,id:'permissions',name:'Phân quyền chức năng'}:
    page.id==='shift-setup'?{...page,name:'Thiết lập ca'}:page),
 }));
 if(directory.staff){
  let hr=existing.find(group=>group.name==='Quản lý nhân sự');
  if(!hr){hr={name:'Quản lý nhân sự',pages:[]};existing.push(hr);}
  hr.pages.unshift({id:'employee-directory',name:'Danh sách NV',rights:[]});
 }
 let access=existing.find(group=>group.name==='Quản lý phân quyền');
 if(account.isAdmin){
  if(!access){access={name:'Quản lý phân quyền',pages:[]};existing.push(access);}
  access.pages.push({id:'accounts',name:'Tài khoản',rights:[]});
 }
 const payrollManagement=managementPages.filter(([id,,right])=>id!=='payroll-confirmations'&&(hasPayrollManagement(account,right)||
  id==='payroll-management-trend'&&hasPayrollManagement(account,'detail')));
 const [breakfastAccess,setBreakfastAccess]=useState<boolean|null>(null);
 const [roomHubAccess,setRoomHubAccess]=useState<boolean|null>(null);
 const [staffMealsAccess,setStaffMealsAccess]=useState<boolean|null>(null);
 useEffect(()=>{const c=new AbortController();setStaffMealsAccess(null);
  const load=()=>{if(account.mustChangePassword){setStaffMealsAccess(false);return;}void fetch('/api/staff-meals?mode=access',{cache:'no-store',signal:c.signal}).then(async r=>{const d=r.ok?await r.json():null;if(!c.signal.aborted)setStaffMealsAccess(d?.allowed===true);}).catch(()=>{if(!c.signal.aborted)setStaffMealsAccess(false);});};
  load();window.addEventListener('focus',load);return()=>{c.abort();window.removeEventListener('focus',load);};
 },[account.username,account.mustChangePassword]);
 useEffect(()=>{const c=new AbortController();setBreakfastAccess(null);setRoomHubAccess(null);
  if(account.mustChangePassword){setBreakfastAccess(false);setRoomHubAccess(false);return()=>c.abort();}
  // Bootstrap once for both menus; focus still revalidates Room Hub with its original endpoint.
  let pending=true;
  const initial=async()=>{
   try{
    const r=await fetch('/api/access/workspace',{cache:'no-store',signal:c.signal});
    const data=r.ok?await r.json():null;
    if(!c.signal.aborted){setBreakfastAccess(data?.breakfast===true);setRoomHubAccess(data?.roomHub===true);}
   }catch{if(!c.signal.aborted){setBreakfastAccess(false);setRoomHubAccess(false);}}
   finally{pending=false;}
  };
  const load=()=>{if(pending||c.signal.aborted)return;pending=true;
   void fetch('/api/room-hub/access',{cache:'no-store',signal:c.signal}).then(async r=>{
    if(c.signal.aborted)return;
    if(r.ok){const result=await r.json();if(!c.signal.aborted)setRoomHubAccess(result.allowed===true);}
    else if(r.status===401||r.status===403)setRoomHubAccess(false);else setRoomHubAccess(v=>v??false);
   }).catch(()=>{if(!c.signal.aborted)setRoomHubAccess(v=>v??false);}).finally(()=>{pending=false;});
  };
  void initial();window.addEventListener('focus',load);
  return()=>{c.abort();window.removeEventListener('focus',load)};
 },[account.username,account.mustChangePassword]);
 if(grant.rights.includes('breakfast.catalog.manage')){
  let settings=existing.find(group=>group.name==='Thiết lập hệ thống');
  if(!settings){settings={name:'Thiết lập hệ thống',pages:[]};existing.push(settings);}
  settings.pages.push({id:'breakfast-report-setup',name:'Menu Buffet',rights:[]});
 }
 const schedule=existing.flatMap(group=>group.pages.filter(page=>page.id==='shifts'));
 const menu=[
  {name:'',pages:[{id:'dashboard',name:'Trang chủ',rights:[] as [string,string][]},...schedule,...(staffMealsAccess?[{id:'staff-meals',name:'Cơm nhân viên',rights:[] as [string,string][] }]:[]),...(breakfastAccess?[{id:'breakfast',name:'Menu Buffet',rights:[] as [string,string][] }]:[]),...(roomHubAccess&&!account.mustChangePassword?[{id:'room-hub',name:'Room Hub',rights:[] as [string,string][] }]:[]),...(canViewRevenueHub(account)?[{id:'revenue-hub',name:'Sales Hub',rights:[] as [string,string][] }]:[])]},
  ...existing.map(group=>({...group,pages:group.pages.filter(page=>page.id!=='shifts')})),
  {name:'Quản lý tiền lương',pages:[
   ...((['hours','report','rates'] as const).some(tab=>workHoursAccess(account,tab).view)?
    [{id:'work-hours',name:'Thống kê giờ làm',rights:[] as [string,string][] }]:[]),
   ...(canViewBuFinancials(account)?[
    {id:'payroll-bu-financials',name:'Chi phí',rights:[] as [string,string][]},
   ]:[]),
   ...(canViewFinancialAdjustments(account)?[
    {id:'payroll-financial-adjustments',name:'Phát sinh tài chính',rights:[] as [string,string][]},
   ]:[]),
   ...(canViewPayroll(account)?[
    {id:'payroll-input-summary',name:'Dữ liệu tính lương',rights:[] as [string,string][]},
   ]:[]),
   ...(canViewAdvances(account)?[{id:'payroll-advances',name:'Tạm ứng lương',rights:[] as [string,string][] }]:[]),
   ...((manualAccess.svc||manualAccess.work)?[{id:'payroll-manual',name:'Nhập SVC, OT và công',rights:[] as [string,string][] }]:[]),
  ]},
  {name:'Quản lý lương',pages:[...((canManagePeriods(account)||hasPayrollManagement(account,'confirm'))?[{id:'payroll-periods',name:'Bảng lương',rights:[] as [string,string][] }]:[]),...payrollManagement.map(([id,name])=>({id,name,rights:[] as [string,string][] }))]},
 ].filter(group=>group.pages.length).sort((a,b)=>labels.indexOf(a.name)-labels.indexOf(b.name));
 if(userGuideAccess(account).view)menu.push({name:'',pages:[{id:'guide',name:'Hướng dẫn sử dụng',rights:[]}]});
 const available=menu.flatMap(group=>group.pages);
 const current=available.find(page=>page.id===location.page)??available[0];
 const managementPage=payrollManagement.find(([id])=>id===current.id)?.[0];
 const currentGroup=menu.find(group=>group.pages.some(page=>page.id===current?.id))?.name;
 const [expandedGroup,setExpandedGroup]=useState<string|null>(null);
 const [desktopNav,setDesktopNav]=useState(false);
 const [openDesktopGroups,setOpenDesktopGroups]=useState<string[]>([]);
 useEffect(()=>{
  const media=window.matchMedia('(min-width:1024px)');
  const update=()=>setDesktopNav(media.matches);
  update();media.addEventListener('change',update);
  return ()=>media.removeEventListener('change',update);
 },[]);
 const openGroup=expandedGroup;
 const browsedGroup=open&&typeof expandedGroup==='string'?expandedGroup:undefined;
 const highlightedMobileGroup=open?browsedGroup:currentGroup;
 const mobileToggle=useRef<HTMLButtonElement>(null);
 const sidebar=useRef<HTMLElement>(null);
 const bottomMenuTrigger=useRef<HTMLButtonElement|null>(null);
 const navigationRef=useRef({dirty,location});
 navigationRef.current={dirty,location};
 const entryRef=useRef<WorkspaceEntry|null>(null);
 const restoringRef=useRef<WorkspaceEntry|null>(null);
 const editorEntry=useRef<WorkspaceEntry|null>(null);
 const approvedBack=useRef<WorkspaceEntry|null>(null);
 const confirmingBack=useRef(false);

 useEffect(()=>{
  const initial=workspaceLocation(new URL(window.location.href).searchParams);
  navigationRef.current.location=initial;
  setLocation(initial);
  setLocationReady(true);
  const entry=workspaceEntry(window.history.state)??{id:window.crypto.randomUUID?.()??String(Date.now()),index:0};
  entryRef.current=entry;
  window.history.replaceState({...window.history.state,tgpWorkspace:entry},'');
  const restore=async(event:PopStateEvent)=>{
   if(confirmingBack.current)return;
   let next=workspaceLocation(new URL(window.location.href).searchParams);
   let target=workspaceEntry(event.state);
   const active=entryRef.current;
   const restoring=restoringRef.current;
   const approved=approvedBack.current;
   approvedBack.current=null;
   restoringRef.current=null;
   if(restoring&&restoring.id===target?.id&&restoring.index===target.index)return;
   const approvedTarget=approved&&approved.id===target?.id&&approved.index===target.index;
   if(!approvedTarget&&!sameLocation(next,navigationRef.current.location)&&navigationRef.current.dirty&&
      active&&target?.id===active.id&&target.index!==active.index){
    confirmingBack.current=true;
    let accepted=false;
    if(navigationRef.current.location.page==='payroll-bu-financials'){
     await erpAlert('Lưu số liệu hoặc bấm Hủy trước khi chuyển màn hình.');
    }else{
     accepted=await erpConfirm('Rời màn hình và bỏ các thay đổi chưa lưu?');
    }
    confirmingBack.current=false;
    // The browser can move again while the in-app dialog is open.
    target=workspaceEntry(window.history.state);
    next=workspaceLocation(new URL(window.location.href).searchParams);
    if(!accepted&&target?.id===active.id){
     if(target.index!==active.index){
      restoringRef.current=active;
      window.history.go(active.index-target.index);
     }
     return;
    }
   }
   entryRef.current=target??{id:window.crypto.randomUUID?.()??String(Date.now()),index:0};
   if(!target)window.history.replaceState({...window.history.state,tgpWorkspace:entryRef.current},'');
   navigationRef.current.location=next;
   setLocation(next);setExpandedGroup(null);setOpen(false);
  };
  window.addEventListener('popstate',restore);
  return()=>window.removeEventListener('popstate',restore);
 },[initialPage]);
 useEffect(()=>{
  if(!open)return;
  if(bottomMenuTrigger.current){
   const target=sidebar.current?.querySelector<HTMLButtonElement>('.sidebar-group-button[aria-expanded="true"]')??
    sidebar.current?.querySelector<HTMLButtonElement>('[aria-current="page"], .nav');
   target?.focus();
  }
  const close=(event:KeyboardEvent)=>{
   if(event.key==='Escape'&&!document.querySelector('.erp-dialog[open]')){
    setOpen(false);
    (bottomMenuTrigger.current??mobileToggle.current)?.focus();
    bottomMenuTrigger.current=null;
   }
  };
  window.addEventListener('keydown',close);
  return()=>window.removeEventListener('keydown',close);
 },[open]);

 function navigate(next:WorkspaceLocation,options:{replace?:boolean;allowDirty?:boolean}={}){
  if(restoringRef.current||approvedBack.current||confirmingBack.current)return false;
  const active=navigationRef.current.location;
  if(sameLocation(next,active))return true;
  if(navigationRef.current.dirty&&!options.allowDirty){
   void erpAlert(active.page==='leave'&&active.section!=='carry'
    ?leaveAdjustmentNavigationMessage:'Lưu hoặc hủy thay đổi trước khi chuyển màn hình.');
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
  setExpandedGroup(null);
  setOpen(false);
  if(open)(bottomMenuTrigger.current??mobileToggle.current)?.focus();
  bottomMenuTrigger.current=null;
 };

 function openMobileMenu(trigger:HTMLButtonElement,group?:string){
  bottomMenuTrigger.current=trigger;
  setExpandedGroup(group??null);
  setOpen(true);
 }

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
   void erpAlert('Lưu hoặc hủy thay đổi trước khi đăng xuất.');
   return;
  }
  try{
   await session.current?.pause();
   const response=await withWorkspaceSessionLock(()=>fetch('/api/auth/logout',{method:'POST'}));
   if(!response.ok)await erpAlert('Đã yêu cầu kết thúc phiên; hãy kiểm tra lại kết nối.');
   window.location.replace('/login');
  }catch{
   session.current?.resume();
   void erpAlert('Không thể đăng xuất. Thử lại.');
  }
 }

 const showingProfile=current.id==='employees'&&!!profileName;
 const sidebarCollapsed=showingProfile?!profileSidebarOpen:collapsed;
 const showingDashboard=current.id==='dashboard';
 return <div className={`shell${sidebarCollapsed?' sidebar-collapsed':''}${showingDashboard?' dashboard-shell':''}`}>
  <button className={open?'scrim shown':'scrim'} onClick={()=>{
   setOpen(false);
   (bottomMenuTrigger.current??mobileToggle.current)?.focus();
   bottomMenuTrigger.current=null;
  }} aria-label="Đóng menu" tabIndex={-1}/>
  <aside ref={sidebar} id="main-sidebar" data-browsing-group={browsedGroup!==undefined||undefined} className={open?'sidebar opened':'sidebar'} data-ui-release="10449">
   <div className="brand">
    <button type="button" className="brand-home" title="TGP ERP · 10449" aria-label="TGP ERP – Trang chủ" onClick={()=>go('dashboard')}><span className="erp-brand-mark" aria-hidden="true">TG</span><span>TGP ERP</span></button>
   </div>
   <nav aria-label="Menu chính">
    {menu.map((group,index)=>{
     const isExpanded=desktopNav?openDesktopGroups.includes(group.name):group.name===openGroup;
     const isCurrent=!!group.name&&group.name===currentGroup;
     const panelId='sidebar-group-'+index;
     const pages=group.pages.map(page=><button type="button" key={page.id}
      className={current?.id===page.id?'nav active':'nav'}
      aria-current={current?.id===page.id?'page':undefined}
      onClick={()=>go(page.id)}>{<DashboardIcon name={page.id==='dashboard'?'home':page.id==='shifts'||page.id==='leave'?'calendar':page.id==='room-hub'?'bed':(page.id==='breakfast'||page.id==='staff-meals')?'utensils':page.id==='uniforms'?'uniform':page.id==='employee-directory'||page.id==='employees'?'people':page.id==='accounts'?'shield':page.id==='payroll-bu-financials'?'wallet':sidebarMenuIcons[group.name]??'document'}/>}
      {page.name}</button>);
     return <section key={group.name||group.pages[0].id} className="sidebar-group" data-browsed={browsedGroup===group.name||undefined}>
      {group.name?<><h2>
       <button type="button" className={isCurrent?'sidebar-group-button current':'sidebar-group-button'}
        aria-expanded={isExpanded} aria-controls={panelId}
        onClick={()=>desktopNav?setOpenDesktopGroups(groups=>isExpanded?groups.filter(name=>name!==group.name):[...groups,group.name]):setExpandedGroup(isExpanded?null:group.name)}>
        <span className="sidebar-group-label">
         {sidebarMenuIcons[group.name]&&<DashboardIcon name={sidebarMenuIcons[group.name]}/>}
         {workspaceGroupLabel(group.name)}
        </span><span className="sidebar-chevron" aria-hidden="true"/>
       </button>
      </h2><div id={panelId} hidden={!isExpanded} className="sidebar-pages">{pages}</div></>:pages}
     </section>;
    })}
   </nav>
   <div className="sidefoot">10449</div>
  </aside>
  <div className="workspace">
   <header className="workspace-header">
    <button type="button" className="menu-toggle" ref={mobileToggle} onClick={()=>{bottomMenuTrigger.current=null;setExpandedGroup(null);setOpen(!open);}}
     aria-label={open?'Đóng menu':'Mở menu'} aria-controls="main-sidebar" aria-expanded={open}>☰</button>
    <button type="button" className="desktop-toggle" onClick={()=>showingProfile?setProfileSidebarOpen(!profileSidebarOpen):setCollapsed(!collapsed)}
     aria-label={sidebarCollapsed?'Mở menu':'Thu gọn menu'} aria-controls="main-sidebar" aria-expanded={!sidebarCollapsed}>☰</button>
    <div className={showingProfile?'crumb ep-breadcrumb':'crumb'}>
     {currentGroup&&<span className="crumb-group">{workspaceGroupLabel(currentGroup)}</span>}
     {showingProfile?<><span aria-hidden="true">/</span><span>{current.name}</span><span aria-hidden="true">/</span><h1>{profileName}</h1></>:<h1>{current.name}</h1>}
    </div>
    {showingDashboard&&<span className="dashboard-month"><DashboardIcon name="calendar"/>{dashboardMonth.format(new Date())}</span>}
    <div className={showingProfile?'account ep-account':'account'}>
     {sessionState==='ready'&&!account.mustChangePassword&&(can(grant,'workforce.notifications.view_all')||(can(grant,'workforce.notifications.view')&&can(grant,'workforce.shifts.access')))&&<NotificationCenter key={account.username} onOpenSchedule={can(grant,'workforce.shifts.access')?()=>go('shifts'):undefined}/>}
     <details ref={accountMenuRef} className="erp-account-menu" onKeyDown={event=>{if(event.key==='Escape'){event.currentTarget.open=false;event.currentTarget.querySelector('summary')?.focus();}}}>
      <summary aria-label={'Tài khoản '+account.name}><span className="erp-account-avatar" aria-hidden="true">{account.name.trim().replace(/([\p{Ll}])([\p{Lu}])/gu,'$1 $2').split(/\s+/).slice(0,2).map(x=>x.charAt(0).toLocaleUpperCase('vi')).join('')}</span><span className="erp-account-name">{account.name}</span><span className="erp-account-chevron" aria-hidden="true">⌄</span></summary>
      <div className="erp-account-popover"><button type="button" onClick={logout}>Đăng xuất</button></div>
     </details>
    </div>
   </header>
   <main ref={mainRef} className={current?.id==='shifts'?'workforce-main':current?.id==='room-hub'?'room-hub-main':undefined}>
    {sessionState!=='ready'&&<div className="notice" role="alert">
     {sessionState==='expired'?'Phiên đăng nhập đã hết hạn. Lưu ý các thay đổi đang nhập trước khi đăng nhập lại.':
      'Chưa kết nối lại được phiên ERP. Dữ liệu đang nhập vẫn ở trên màn hình.'}{' '}
     <button type="button" className="phase-secondary" onClick={()=>void session.current?.retry()}>Kiểm tra lại phiên</button>
     {sessionState==='expired'&&<button type="button" className="phase-secondary" onClick={async()=>{
      if(dirty&&!await erpConfirm('Đăng nhập lại sẽ đóng màn hình đang nhập. Tiếp tục?'))return;
      window.location.assign(workspaceLoginUrl('/'+window.location.search+window.location.hash));
     }}>Đăng nhập lại</button>}
    </div>}
    <WorkspacePreferences.Provider value={encodeURIComponent(account.username)+':'+(managementPage||current.id==='payroll-periods'?'payroll-management':current.id)}>
    {locationReady&&(managementPage||current.id==='payroll-periods')&&<UiTabs as="nav" className="phase-tabs" aria-label="Quản lý lương">
     {menu.find(g=>g.name==='Quản lý lương')?.pages.filter(p=>p.id!=='payroll-management-templates'||!payrollManagement.some(([id])=>id==='payroll-management-slips')).map(p=><button key={p.id} type="button" aria-pressed={current.id===p.id||current.id==='payroll-management-templates'&&p.id==='payroll-management-slips'}
      style={current.id===p.id||current.id==='payroll-management-templates'&&p.id==='payroll-management-slips'?undefined:{borderColor:'#c8d6da',background:'#f3f6f7'}} onClick={()=>go(p.id)}>{p.name}</button>)}
    </UiTabs>}
    {locationReady&&(current.id==='payroll-management-slips'||current.id==='payroll-management-templates')&&hasPayrollManagement(account,'template')&&hasPayrollManagement(account,'detail')&&<UiActions className="phase-actions">
     <button type="button" className={current.id==='payroll-management-slips'?'phase-primary':'phase-secondary'} onClick={()=>go('payroll-management-slips')}>Phiếu lương</button>
     <button type="button" className={current.id==='payroll-management-templates'?'phase-primary':'phase-secondary'} onClick={()=>go('payroll-management-templates')}>Mẫu phiếu lương</button>
    </UiActions>}
    {!locationReady||(location.page==='staff-meals'&&staffMealsAccess===null)||(location.page==='breakfast'&&breakfastAccess===null)||(location.page==='room-hub'&&roomHubAccess===null)?<ErpLoading/>:current.id==='dashboard'?<Dashboard key={location.section??'home'} name={account.name} movements={canSeeMovements} alerts={canSeeAlerts}
     advanceAlerts={canReconcileAdvances(account)} onAdvanceTracking={()=>navigate({page:'payroll-advances',section:'pending'})}
     section={location.section} onProfile={(code,view)=>openProfile(code,view)}
     onContracts={code=>navigate({page:'contracts',employee:code})}/>:
     current.id==='breakfast'?<BreakfastMenu/>:
     current.id==='staff-meals'&&staffMealsAccess?<StaffMeals/>:
     current.id==='room-hub'&&roomHubAccess&&!account.mustChangePassword?<RoomHub username={account.username}/>:
     current.id==='revenue-hub'&&canViewRevenueHub(account)?<RevenueHub account={account}/>:
     current.id==='breakfast-report-setup'?<BreakfastReportSetup/>:
     current.id==='guide'?<UserGuide tab={location.section} onSelect={tab=>navigate({page:'guide',section:tab})}/>:
     current.id==='accounts'?<StaffAccounts currentUsername={account.username}/>:
     current.id==='permissions'?<RoleSetup/>:
     current.id==='payroll-bu-financials'?<PayrollBuFinancials canEdit={canEditBuFinancials(account)}/>:
     current.id==='payroll-financial-adjustments'?<PayrollFinancialAdjustments canEdit={canEditFinancialAdjustments(account)}/>:
     current.id==='payroll-input-summary'?<PayrollInputSummary canExport={canManagePeriods(account)}/>:
     current.id==='payroll-advances'?<SalaryAdvances key={location.section??'all'} showPending={location.section==='pending'} canManage={canManageAdvances(account)} canReconcile={canReconcileAdvances(account)}/>:
     managementPage&&hasPayrollManagement(account,'report')&&(managementPage==='payroll-management-report'||managementPage==='payroll-management-trend')?<PayrollAnalytics overview={managementPage==='payroll-management-report'}/>:
     managementPage==='payroll-management-year-end-bonus'&&hasPayrollManagement(account,'detail')?<PayrollYearEndBonus/>:
     managementPage?<PayrollManagement key={managementPage} page={managementPage}
      canIssue={hasPayrollManagement(account,'issue')} canDetail={hasPayrollManagement(account,'detail')}
      canReport={hasPayrollManagement(account,'report')} onImport={canManagePeriods(account)?()=>go('payroll-periods'):undefined}/>:
     current.id==='payroll-periods'?<PayrollPeriods canEdit={canManagePeriods(account)} canConfirm={hasPayrollManagement(account,'confirm')}/>:
     current.id==='work-hours'?<SeasonalPayroll account={account}/>:
     current.id==='payroll-manual'?<PayrollManual access={manualAccess} monitorSvc={canMonitorSvc(account)}/>:
     current.id==='contracts'?<Contracts key={location.employee??'list'} grant={grant} initialEmployee={location.employee} isAdmin={account.isAdmin}/>:
     current.id==='employee-directory'?<EmployeeDirectory access={directory}/>:
     current.id==='employees'?<Employees grant={grant} onProfileName={setProfileName} employeeCode={location.employee}
      profileView={location.view??'overview'} onProfileNavigate={openProfile} onProfileEditEnd={finishProfileEdit}
      onOpenContracts={code=>navigate({page:'contracts',employee:code})}/>:
     current.id==='uniforms'?<Uniforms grant={grant} canVoid={account.isAdmin===true} section={location.section} onSection={section=>navigate({page:'uniforms',section:section==='balance'?undefined:section})}/>:
     current.id==='leave'?<Leaves grant={grant} section={location.section} onSection={section=>navigate({page:'leave',section:section==='balance'?undefined:section})}/>:
     catalog(current.id)?<CatalogSetup key={current.id} id={current.id} canEdit={systemSetupAccess(grant,'catalog','edit')}/>:
     current.id==='shift-setup'?<ShiftSetup canEdit={systemSetupAccess(grant,'shifts','edit')}/>:
     current.id==='shifts'?<ShiftCalendar grant={grant}/>:
     <section className="panel"><p>Chức năng này chưa được triển khai.</p></section>}
    </WorkspacePreferences.Provider>
   </main>
   <WorkspaceTables main={mainRef}/>
   <MobileWorkspaceNavigation items={[
    {icon:'home',label:'Trang chủ',current:current.id==='dashboard'?'page':undefined,highlighted:!open&&current.id==='dashboard',onClick:()=>go('dashboard')},
    ...schedule.map(()=>({icon:'calendar' as const,label:'Lịch',current:current.id==='shifts'?'page' as const:undefined,highlighted:!open&&current.id==='shifts',onClick:()=>go('shifts')})),
    ...([{icon:'people',label:'Nhân sự',group:'Quản lý nhân sự'},{icon:'payroll',label:'Chấm công',group:'Quản lý tiền lương'}] as const)
     .filter(item=>menu.some(group=>group.name===item.group))
     .map(item=>({icon:item.icon,label:item.label,current:currentGroup===item.group?true as const:undefined,
      highlighted:highlightedMobileGroup===item.group,expanded:open&&openGroup===item.group,onClick:(event:React.MouseEvent<HTMLButtonElement>)=>openMobileMenu(event.currentTarget,item.group)})),
    {icon:'menu',label:'Menu',expanded:open,highlighted:(!open&&(current.id==='staff-meals'||current.id==='breakfast'||current.id==='room-hub'||current.id==='revenue-hub'))||(open&&browsedGroup!=='Quản lý nhân sự'&&browsedGroup!=='Quản lý tiền lương'),onClick:event=>openMobileMenu(event.currentTarget)},
   ]}/>
  </div>
 </div>;
}
