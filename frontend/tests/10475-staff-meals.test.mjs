import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayAdd,nextWeek,vnDate,formatMealReport} from '../lib/staff-meals-operations.ts';
test('Vietnam day boundary',()=>assert.equal(vnDate(new Date('2027-01-01T17:01:00Z')),'2027-01-02'));
test('Sunday next Monday to Sunday',()=>assert.deepEqual(nextWeek('2027-01-03'),['2027-01-04','2027-01-10']));
test('Month boundary',()=>assert.equal(dayAdd('2027-01-31',1),'2027-02-01'));
test('Daily Office and missing explicit',()=>{const m=formatMealReport({kind:'DAILY',bu_code:'GD',report_date:'2027-01-02',payload:{rows:[{label:'Office',lunch:3,dinner:2,missing:1}],lunch:3,dinner:2,missing:1}});assert.match(m,/Office \| 3 \| 2 \| 5/);assert.match(m,/1 ô chưa đăng ký/);});
test('Change shows zero before, increase, reason',()=>{const m=formatMealReport({kind:'CHANGE',bu_code:'GD',report_date:'2027-01-02',payload:{rows:[],department:'OP',meal_type:'LUNCH',before:0,after:2,reason:'Thêm ca'}});assert.match(m,/0 → 2 \(\+2\)/);assert.match(m,/Thêm ca/);});
test('Weekly expected range',()=>{const m=formatMealReport({kind:'WEEKLY',bu_code:'TM',report_date:'2027-01-04',payload:{rows:[{meal_date:'2027-01-04',lunch:2,dinner:1}]}});assert.match(m,/04\/01\/2027 – 10\/01\/2027/);});
