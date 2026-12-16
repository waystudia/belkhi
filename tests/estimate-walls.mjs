import assert from 'node:assert/strict';
import {wallMetrics,wallItems} from '../app/estimate-walls.js';

const sample={length:10,width:12,height:3,openings:18,thickness:300,reserve:5};
assert.deepEqual(wallMetrics(sample),{perimeter:44,area:114,volume:34.2,blocks:35.91,glue:35});
const items=wallItems(sample);
assert.equal(items.length,7);
assert.equal(new Set(items.map(item=>item.formula)).size,7);
const subtotals={};
for(const item of items){
  subtotals[item.category]=(subtotals[item.category]||0)+Math.round(item.qty*item.rate*100)/100;
}
assert.deepEqual(subtotals,{'Материалы':225938,'Работы':86080,'Доставка и разгрузка':23900});
assert.equal(Object.values(subtotals).reduce((a,b)=>a+b),335918);
assert.equal(wallMetrics({...sample,width:'12,5'}).perimeter,45);
assert.equal(wallMetrics({...sample,reserve:0}).blocks,34.2);
assert.equal(wallMetrics({...sample,openings:12}).glue,36);
assert.equal(wallMetrics({...sample,openings:11.99}).glue,37);
assert.equal(wallMetrics({...sample,openings:0}).area,132);
for(const invalid of [{openings:132},{width:'3.125'},{length:0},{height:-1},{thickness:''},{reserve:101},{height:1e6}])
  assert.throws(()=>wallItems({...sample,...invalid}));
console.log('PASS wall geometry, sample quantities and totals, exact rounding and invalid inputs');
