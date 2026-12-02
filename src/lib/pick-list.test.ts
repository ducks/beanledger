import {it,expect} from 'vitest';
import {buildPickList} from './pick-list';
import type {Product,RoastGroup,Order} from './types';
it('sorts by roast family and actual weight, counts distinct products and never doubles bundle contents',()=>{
  const groups=[{id:'k',label:'Kenya',type:'single_origin'},{id:'b',label:'House',type:'blend'},{id:'c',label:'Colombia',type:'single_origin'}] as RoastGroup[];
  const products=[{id:'p1',name:'Kenya 12oz',group_id:'k',lbs:.75},{id:'p2',name:'House 5lb',group_id:'b',lbs:5},{id:'p3',name:'Colombia 2lb',group_id:'c',lbs:2}] as Product[];
  const snapshot={bundle_id:'bundle',name:'Sampler',revision_id:'r',cycle_start:null,quantity_mode:'packs' as const,source_name:'Sampler',source_record:2,source_quantity:1,components:[{product_id:'p1',name:'Kenya 12oz',lbs:.75,quantity:1,group_id:'k'}]};
  const orders=[{product_id:'p1',qty:1,bundle_line_id:'line',bundle_snapshot:snapshot},{product_id:'p1',qty:2},{product_id:'p2',qty:1},{product_id:'p3',qty:1}] as Order[];
  const list=buildPickList(orders,products,groups);
  expect(list.groups.map(g=>g.label)).toEqual(['House','Colombia','Kenya']);
  expect(list.sizes.map(s=>s.lbs)).toEqual([5,2,.75]);
  expect(list.totalQty).toBe(5); expect(list.productCount).toBe(3); expect(list.totalLbs).toBe(9.25);
  expect(list.bundles).toHaveLength(1);
});
