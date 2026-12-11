'use client';

import {useEffect,useRef,type RefObject} from 'react';

const numberFormat=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:20});
const isEmployeeName=(text:string)=>/họ\s*(và\s*)?tên|tên nhân viên/i.test(text);
const identifierColumn=(text:string)=>/\bmã|họ\s*(và\s*)?tên|số (điện thoại|tài khoản|hợp đồng|giấy|bhxh|cccd)|mã số|ghi chú|lý do|tham chiếu|bu\b|bộ phận|đơn vị/i.test(text);
const plainNumber=/^-?(?:[1-9]\d{3,})(?:\.\d+)?$/;

export default function WorkspaceTables({main}:{main:RefObject<HTMLElement|null>}){
 const track=useRef<HTMLDivElement>(null);
 const rail=useRef<HTMLDivElement>(null);

 useEffect(()=>{
  const root=main.current,bar=track.current,content=rail.current;
  if(!root||!bar||!content)return;
  let current:HTMLElement|null=null;
  let wrappers:HTMLElement[]=[];
  let frame=0;
  let inspectPending=true;

  function inspect(){
   wrappers=[];
   for(const table of root!.querySelectorAll('table')){
    const header=table.tHead?.rows[0];
    if(!header)continue;
    const headings=Array.from(header.cells,c=>c.textContent?.trim()??'');
    const nameIndex=headings.findIndex(isEmployeeName);
    const wrapper=table.parentElement;
    if(wrapper&&wrapper!==root&&['auto','scroll'].includes(getComputedStyle(wrapper).overflowX)){
     wrappers.push(wrapper);
     if(nameIndex>=0&&!wrapper.className.includes('wf-scroll')&&!header.cells[nameIndex]?.className.includes('identity')){
      wrapper.setAttribute('data-erp-employee-table','');
      for(const row of Array.from(table.rows)){
       if(Array.from(row.cells).some(cell=>cell.colSpan>1))continue;
       row.cells[nameIndex]?.setAttribute('data-erp-employee-name','');
      }
      const nameOffset=Array.from(header.cells).slice(0,nameIndex).reduce((sum,c)=>sum+c.getBoundingClientRect().width,0);
      const offset=nameOffset+'px';
      if(table.style.getPropertyValue('--erp-employee-left')!==offset)table.style.setProperty('--erp-employee-left',offset);
     }
     const groupCells=Array.from(table.querySelectorAll<HTMLTableCellElement>('tbody th[colspan]'))
      .filter(cell=>!!cell.firstElementChild);
     if(groupCells.length){
      wrapper.setAttribute('data-erp-group-table','');
      const headerHeight=(table.tHead?.getBoundingClientRect().height??0)+'px';
      if(table.style.getPropertyValue('--erp-group-top')!==headerHeight)table.style.setProperty('--erp-group-top',headerHeight);
      for(const cell of groupCells){
       cell.setAttribute('data-erp-group-row','');
       cell.firstElementChild?.setAttribute('data-erp-group-name','');
      }
     }
    }
    for(const body of Array.from(table.tBodies)){
     for(const row of Array.from(body.rows)){
      if(row.cells.length!==headings.length||Array.from(row.cells).some(cell=>cell.colSpan>1))continue;
      for(const cell of Array.from(row.cells)){
       const heading=headings[cell.cellIndex];
       if(cell.tagName!=='TD'||identifierColumn(heading)||/^(ngày|tháng|năm|stt)$/i.test(heading)||cell.childNodes.length!==1)continue;
       const inner=cell.firstElementChild;
       const text=inner?.matches('span,strong,div')&&inner.childNodes.length===1?inner.firstChild:cell.firstChild;
       if(text?.nodeType!==Node.TEXT_NODE)continue;
       const raw=text.textContent??'';
       if(plainNumber.test(raw)&&Math.abs(Number(raw))<=Number.MAX_SAFE_INTEGER)text.textContent=numberFormat.format(Number(raw));
      }
     }
    }
   }
  }

  function refresh(){
   frame=0;
   if(inspectPending){inspectPending=false;inspect();}
   let selected:HTMLElement|null=null;
   let visible=0;
   for(const wrapper of wrappers){
    if(wrapper.scrollWidth<=wrapper.clientWidth+1)continue;
    const bounds=wrapper.getBoundingClientRect();
    const height=Math.max(0,Math.min(bounds.bottom,window.innerHeight)-Math.max(bounds.top,0));
    if(height>visible){visible=height;selected=wrapper;}
   }
   current=selected;
   bar!.hidden=!current;
   if(!current)return;
   const rect=current.getBoundingClientRect();
   bar!.style.left=rect.left+'px';
   bar!.style.width=current.clientWidth+'px';
   content!.style.width=current.scrollWidth+'px';
   if(bar!.scrollLeft!==current.scrollLeft)bar!.scrollLeft=current.scrollLeft;
  }

  function schedule(inspect=false){
   inspectPending||=inspect;
   if(!frame)frame=requestAnimationFrame(refresh);
  }
  const onScroll=()=>schedule();
  const onResize=()=>schedule(true);
  const onBarScroll=()=>{if(current&&current.scrollLeft!==bar.scrollLeft)current.scrollLeft=bar.scrollLeft;};
  const observer=new MutationObserver(onResize);
  observer.observe(root,{subtree:true,childList:true,characterData:true});
  const resize=new ResizeObserver(onResize);
  resize.observe(root);
  bar.addEventListener('scroll',onBarScroll);
  window.addEventListener('resize',onResize);
  window.addEventListener('scroll',onScroll,true);
  schedule(true);
  return()=>{
   observer.disconnect();resize.disconnect();cancelAnimationFrame(frame);
   bar.removeEventListener('scroll',onBarScroll);
   window.removeEventListener('resize',onResize);
   window.removeEventListener('scroll',onScroll,true);
  };
 },[main]);

 return <div ref={track} className="erp-table-scrollbar" role="region" aria-label="Cuộn ngang bảng" tabIndex={0} hidden>
  <div ref={rail}/>
 </div>;
}
