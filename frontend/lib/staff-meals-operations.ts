export type MealRow={meal_date:string;bu_code:string;department_code:string;lunch:number;dinner:number;scheduled:number;issues:number;can_edit:boolean;registered_lunch:number|null;registered_dinner:number|null;lunch_revision:number|null;dinner_revision:number|null};
export type MealReport={id:number;kind:'DAILY'|'WEEKLY'|'CHANGE';report_date:string;bu_code:string;kitchen_code:string|null;status:string;payload:{rows:Array<{label?:string;meal_date?:string;lunch:number;dinner:number;missing?:number;issues?:number;scheduled?:number;forecast_cells?:number;registered_cells?:number}>;lunch?:number;dinner?:number;missing?:number;unplanned?:number;issues?:number;department?:string;meal_type?:string;before?:number|null;after?:number;reason?:string}};
export function vnDate(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function dayAdd(day:string,n:number){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function nextWeek(day:string){const dow=new Date(day+'T00:00:00Z').getUTCDay();const start=dayAdd(day,dow===0?1:8-dow);return [start,dayAdd(start,6)] as const;}
export function formatMealReport(r:MealReport){
 const date=(s:string)=>s.split('-').reverse().join('/');
 const p=r.payload;const header=r.kind==='WEEKLY'?'DỰ KIẾN SUẤT CƠM TUẦN':r.kind==='CHANGE'?'ĐIỀU CHỈNH SUẤT CƠM':'THÔNG BÁO SUẤT CƠM';
 const lines=[header+' – '+r.bu_code,date(r.report_date)+(r.kind==='WEEKLY'?' – '+date(dayAdd(r.report_date,6)):''),'Bộ phận / Ngày | Trưa | Tối | Tổng'];
 for(const x of p.rows)lines.push([x.label??date(x.meal_date!),x.lunch,x.dinner,x.lunch+x.dinner].join(' | ')+(x.missing?' *':x.issues?' !':x.scheduled===0?' ?':''));
 const lunch=p.lunch??p.rows.reduce((s,x)=>s+x.lunch,0),dinner=p.dinner??p.rows.reduce((s,x)=>s+x.dinner,0);
 lines.push(['TỔNG CỘNG',lunch,dinner,lunch+dinner].join(' | '));
 if(r.kind==='WEEKLY')lines.push('Ưu tiên số đăng ký (kể cả 0); ô trống lấy dự kiến. '+p.rows.reduce((n,x)=>n+(x.registered_cells??0),0)+' ô đăng ký / '+p.rows.reduce((n,x)=>n+(x.forecast_cells??0),0)+' ô dự kiến.');
 if(p.missing)lines.push('* '+p.missing+' ô chưa đăng ký; tổng chỉ gồm số đã đăng ký.');
 if(p.issues||p.rows.some(x=>x.issues))lines.push('! Có dữ liệu ca cần kiểm tra.');
 if(p.unplanned||p.rows.some(x=>x.scheduled===0))lines.push('? Chưa có dòng lịch hoặc không có nhân viên đủ điều kiện.');
 if(r.kind==='CHANGE')lines.push(p.department+' / '+(p.meal_type==='LUNCH'?'Trưa':'Tối')+': '+(p.before??'chưa đăng ký')+' → '+p.after+(p.before==null?'':' ('+((p.after??0)-p.before>=0?'+':'')+((p.after??0)-p.before)+')'),'Lý do: '+(p.reason??''));
 return lines.join('\n');
}
