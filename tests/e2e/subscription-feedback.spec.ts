import {test,expect,TEST_USER,signupTenant} from './fixtures';
import {scheduledWindow} from '../../src/lib/bundles';
import type {Page} from '@playwright/test';
async function setup(page:Page) {
 const api=page.request;expect((await api.post('/api/auth/login',{data:TEST_USER})).ok()).toBe(true);
 await api.post('/api/batch-overrides',{data:{batch_type:'standard',weight_lbs:20}});
 const groups=[];const products=[];
 for(const label of ['Alpha coffee','Wholesale coffee']) {
  const group=await (await api.post('/api/groups',{data:{label,batch_type:'standard',type:'single_origin',roast_loss_pct:15}})).json();groups.push(group);
  const response=await api.post('/api/products',{data:{name:label==='Alpha coffee'?'Alpha retail 12oz':'Trade external 12oz',group_id:group.id,lbs:.75,packaging_mode:'untracked',include_in_pick_list:label==='Alpha coffee'}});expect(response.status()).toBe(201);products.push(await response.json());
 }
 return {api,groups,products};
}
test('rotating schedules validate intervals and leave saved dates and imported selections intact',async({page,baseURL})=>{
 const {api,products}=await setup(page);
 const payload={name:'Anchored subscription',contents_mode:'rotating',quantity_mode:'bags',schedule_start:'2026-10-01',schedule_interval:2,schedule_unit:'weeks'};
 for(const invalid of [{schedule_interval:0},{schedule_interval:1.5},{schedule_unit:'years'},{schedule_start:'2026-02-30'},{contents_mode:'fixed'}]) expect((await api.post('/api/bundles',{data:{...payload,...invalid}})).status()).toBe(400);
 const created=await api.post('/api/bundles',{data:payload});expect(created.status()).toBe(201);const bundle=await created.json();
 const saved=await api.put('/api/bundles',{data:{id:bundle.id,cycle_start:'2026-11-26',components:products.map(p=>({product_id:p.id,quantity:1}))}});expect(saved.status(),await saved.text()).toBe(200);
 const before=(await (await api.get('/api/bundles')).json()).bundles[0];expect(before.revisions[0]).toMatchObject({date_from:'2026-11-26',date_to:'2026-12-09'});
 const format=await (await api.post('/api/csv-formats',{data:{name:'Subscription format',config:{productNameColumn:'Name',quantityColumn:'Qty'}}})).json();
 const input={csvText:'Name,Qty\nAnchored subscription,2',productionDate:'2026-12-04',formatId:format.id};
 const preview=await (await api.post('/api/orders/import',{data:input})).json();expect(preview.bundleLines).toHaveLength(1);
 expect((await api.post('/api/orders/import',{data:{...input,confirm:true,bundlePreviewToken:preview.bundlePreviewToken}})).ok()).toBe(true);
 const orders=await (await api.get('/api/orders?date=2026-12-04')).json();
 expect((await api.put('/api/bundles',{data:{id:bundle.id,schedule_start:'2026-10-02',schedule_interval:1,schedule_unit:'months'}})).ok()).toBe(true);
 const after=(await (await api.get('/api/bundles')).json()).bundles[0];expect(after.schedule_start).toBe('2026-10-02');expect(after.revisions[0].date_to).toBe('2026-12-09');expect(await (await api.get('/api/orders?date=2026-12-04')).json()).toEqual(orders);
 const other=await signupTenant(baseURL!,'schedule-other');expect((await other.put('/api/bundles',{data:{id:bundle.id,schedule_start:'2026-10-01',schedule_interval:1,schedule_unit:'weeks'}})).status()).toBe(404);await other.dispose();
});
test('bundle creation exposes start and frequency with automatically calculated Current and Next',async({page},info)=>{
 const {api}=await setup(page);await page.goto('/');await page.waitForLoadState('networkidle');await page.getByRole('button',{name:'Catalog',exact:true}).click();await page.getByRole('button',{name:'Bundles',exact:true}).click();
 await page.getByLabel('CSV bundle name').fill('Every other week');await page.getByLabel('Rotation start date',{exact:true}).fill('2026-10-01');await page.getByLabel('Repeat every',{exact:true}).fill('2');await page.getByLabel('Interval unit',{exact:true}).selectOption('weeks');await page.getByRole('button',{name:'Create bundle',exact:true}).click();
 await expect(page.getByLabel('Lineup start date')).toBeVisible();
 const data=await (await api.get('/api/bundles')).json();const expected=scheduledWindow(data.bundles[0],data.today);
 await expect(page.getByLabel('Lineup start date')).toHaveValue(expected.from);await expect(page.getByLabel('Lineup end date')).toHaveValue(expected.to);
 await page.getByRole('button',{name:/^Next ·/}).click();const start=new Date(expected.to+'T00:00:00Z');start.setUTCDate(start.getUTCDate()+1);await expect(page.getByLabel('Lineup start date')).toHaveValue(start.toISOString().slice(0,10));
 await page.screenshot({path:info.outputPath('scheduled-bundle.png'),fullPage:true});
});
test('manual group search is usable on mobile and external products stay in roast counts only',async({page},info)=>{
 const {api,groups,products}=await setup(page);const date='2026-12-05';
 // Editing unrelated product fields preserves the opt-out when omitted.
 const {include_in_pick_list:_ignored,...external}=products[1];expect((await api.put('/api/products',{data:external})).ok()).toBe(true);expect((await (await api.get('/api/products')).json()).find((p:any)=>p.id===external.id).include_in_pick_list).toBe(false);
 await api.post('/api/production-days',{data:{production_date:date,status:'active'}});await api.post('/api/orders',{data:{product_id:external.id,qty:50,production_date:date}});
 await page.goto(`/planner?date=${date}`);await page.waitForLoadState('networkidle');await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'+ Add Manual Product',exact:true}).click();
 await page.getByLabel('Search product',{exact:true}).fill('Alpha');await page.getByRole('combobox',{name:'Product roast group',exact:true}).selectOption(groups[0].id);await page.getByRole('combobox',{name:'Product',exact:true}).selectOption(products[0].id);
 await expect(page.locator('.manual-add-modal')).toBeVisible();expect(await page.locator('.manual-add-modal').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);await page.screenshot({path:info.outputPath('manual-picker-mobile.png'),fullPage:true});
 await page.getByRole('button',{name:'Add Product',exact:true}).click();await expect.poll(async()=> (await (await api.get(`/api/orders?date=${date}`)).json()).length).toBe(2);
 await page.setViewportSize({width:1280,height:900});await page.getByRole('button',{name:/Pick List/}).click();await expect(page.locator('.batch-row').filter({hasText:'Wholesale coffee'})).toBeVisible();await expect(page.locator('.pick-item')).toHaveCount(1);await expect(page.locator('.pick-item')).toContainText('Alpha retail');await expect(page.getByRole('region',{name:'Package Pick Lists'})).not.toContainText('Trade external');
 await page.screenshot({path:info.outputPath('external-pick-exclusion.png'),fullPage:true});
});
