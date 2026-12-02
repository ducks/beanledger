import { test, expect, TEST_USER, signupTenant } from './fixtures';
import { weightReviewSignature } from '../../src/lib/catalog-duplicates';

async function setup(page:any) {
  const api=page.request;
  expect((await api.post('/api/auth/login',{data:TEST_USER})).ok()).toBe(true);
  await api.post('/api/batch-overrides',{data:{batch_type:'standard',weight_lbs:20}});
  const group=await (await api.post('/api/groups',{data:{label:'Review coffee',batch_type:'standard',roast_loss_pct:15,type:'single_origin'}})).json();
  return {api,group};
}
async function catalog(page:any) {
  await page.goto('/'); await page.waitForLoadState('networkidle');
  await page.getByRole('button',{name:'Catalog',exact:true}).click();
}

test('same-size bags can be created through the UI with zero default stock',async({page},info)=>{
  const {api}=await setup(page);
  await api.post('/api/packaging',{data:{label:'12oz Rocky Butte',size_value:12,size_unit:'oz',on_hand_count:500}});
  await page.goto('/'); await page.waitForLoadState('networkidle');
  await page.getByRole('button',{name:'Packaging',exact:true}).click();
  await page.getByLabel('Bag type',{exact:true}).fill('Dragonfly 12oz');
  await page.getByLabel('Capacity (oz)',{exact:true}).fill('12');
  await expect(page.getByText(/Same size is OK/)).toBeVisible();
  await expect(page.getByLabel('Count on hand (0 is OK)')).toHaveValue('0');
  await expect(page.getByRole('button',{name:'Add bag type'})).toBeEnabled();
  await page.getByRole('button',{name:'Add bag type'}).click();
  await expect(page.locator('.bag-label').filter({hasText:'Dragonfly 12oz'})).toBeVisible();
  const bags=(await (await api.get('/api/packaging')).json()).packaging;
  expect(bags.find((p:any)=>p.label==='Dragonfly 12oz')).toMatchObject({size_grams:340,on_hand_count:0});
  expect(bags.find((p:any)=>p.label==='12oz Rocky Butte').on_hand_count).toBe(500);
  await page.getByLabel('Bag type',{exact:true}).fill('Another bag');
  await page.getByLabel('Capacity (oz)',{exact:true}).fill('12');
  await page.getByLabel('Count on hand (0 is OK)').fill('');
  await expect(page.getByText(/Enter a stock count/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Add bag type'})).toBeDisabled();
  await page.screenshot({path:info.outputPath('packaging-help.png'),fullPage:true});
});

test('intentional weight reviews persist, can be undone, reflag changed products and stay tenant scoped',async({page,baseURL})=>{
  const {api,group}=await setup(page);
  const products=[];
  for(const [name,lbs] of [['TRADE A',.68],['TRADE B',.683433]] as const) products.push(await (await api.post('/api/products',{data:{name,lbs,group_id:group.id}})).json());
  await catalog(page); await page.getByRole('button',{name:'Review duplicates',exact:true}).click();
  const review=page.getByRole('region',{name:'Duplicate review'});
  await review.locator('details.candidate summary').click();
  await page.route('**/api/catalog/weight-reviews',async route=>{
    if(route.request().method()==='POST') await route.fulfill({status:500,json:{error:'Temporary failure'}}); else await route.continue();
  });
  await review.getByRole('button',{name:'Reviewed — difference is intentional'}).click();
  await expect(review.getByRole('alert')).toContainText('Temporary failure');
  await expect(review.locator('details.candidate')).toHaveCount(1);
  await page.unroute('**/api/catalog/weight-reviews');
  await review.getByRole('button',{name:'Retry loading reviews'}).click();
  await review.getByRole('button',{name:'Reviewed — difference is intentional'}).click();
  await expect(review.getByText('No nearby weight differences found.')).toBeVisible();
  await catalog(page); await page.getByRole('button',{name:'Review duplicates',exact:true}).click();
  await expect(review.getByText('No nearby weight differences found.')).toBeVisible();
  await review.getByText('Reviewed weight differences (1)',{exact:true}).click();
  await review.getByRole('button',{name:'Review again',exact:true}).click();
  await expect(review.locator('details.candidate')).toHaveCount(1);
  await review.locator('details.candidate summary').click();
  await review.getByRole('button',{name:'Reviewed — difference is intentional'}).click();
  const signature=weightReviewSignature(products);
  const other=await signupTenant(baseURL!,'review-isolation');
  expect(await (await other.get('/api/catalog/weight-reviews')).json()).toEqual([]);
  expect((await other.post('/api/catalog/weight-reviews',{data:{signature}})).status()).toBe(409);
  await other.delete('/api/catalog/weight-reviews',{data:{signature}});
  expect(await (await api.get('/api/catalog/weight-reviews')).json()).toHaveLength(1);
  await other.dispose();
  await api.put('/api/products',{data:{...products[1],lbs:.682}});
  expect((await api.post('/api/catalog/weight-reviews',{data:{signature}})).status()).toBe(409);
  await catalog(page); await page.getByRole('button',{name:'Review duplicates',exact:true}).click();
  await expect(review.locator('details.candidate')).toHaveCount(1);
});

test('bundle cards show size choices, retained slot selections and printable sections in order',async({page},info)=>{
  const {api,group}=await setup(page);
  const products=[];
  for(const [label,type] of [['Kenya','single_origin'],['House Blend','blend'],['Colombia','single_origin'],['Peru','single_origin']] as const) {
    const g=await (await api.post('/api/groups',{data:{label,type,batch_type:'standard',roast_loss_pct:15}})).json();
    products.push(await (await api.post('/api/products',{data:{name:`${label} 12oz`,lbs:.75,group_id:g.id,packaging_mode:'untracked'}})).json());
  }
  const larger=await (await api.post('/api/products',{data:{name:'House Blend 5lb',lbs:5,group_id:products[1].group_id,packaging_mode:'untracked'}})).json();
  const calendar=await (await api.get('/api/bundles')).json();
  const bundle=await (await api.post('/api/bundles',{data:{name:'Single Origin Subscription',contents_mode:'rotating',quantity_mode:'bags'}})).json();
  await api.put('/api/bundles',{data:{id:bundle.id,cycle_start:calendar.current,components:[products[0],products[2]].map(p=>({product_id:p.id,quantity:1}))}});
  const format=await (await api.post('/api/csv-formats',{data:{name:'Subscription CSV',config:{productNameColumn:'Name',quantityColumn:'Qty'}}})).json();
  const input={csvText:'Name,Qty\nSingle Origin Subscription,2\nSingle Origin Subscription,1',productionDate:calendar.current,formatId:format.id};
  const preview=await (await api.post('/api/orders/import',{data:input})).json();
  expect((await api.post('/api/orders/import',{data:{...input,confirm:true,bundlePreviewToken:preview.bundlePreviewToken}})).ok()).toBe(true);
  await api.post('/api/orders',{data:{product_id:larger.id,qty:1,production_date:calendar.current}});
  await catalog(page); await page.getByRole('button',{name:'Bundles',exact:true}).click();
  await page.getByLabel('Filter by bag size').selectOption(String(.75));
  await page.getByRole('combobox',{name:'Slot 1',exact:true}).selectOption(products[3].id);
  await expect(page.getByText(/2 imported source line\(s\) keep Kenya 12oz \(2 bag\(s\)\)/)).toBeVisible();
  await page.getByRole('button',{name:'Save contents',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Contents saved');
  await page.screenshot({path:info.outputPath('bundle-cards.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>page.locator('.modal').first().evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('bundle-cards-mobile.png'),fullPage:true});
  await page.setViewportSize({width:1280,height:900});
  await page.goto(`/planner?date=${calendar.current}`); await page.waitForLoadState('networkidle');
  await page.getByRole('button',{name:'Pick List',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Pick List',exact:true});
  await expect(dialog.locator('.print-section')).toHaveCount(3);
  expect(await dialog.locator('.print-section').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')))).toEqual(['Batch Pick List','Package Pick Lists','Bundle packing']);
  expect(await dialog.locator('.group-section').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-group')))).toEqual(['House Blend','Colombia','Kenya']);
  await expect(dialog.locator('.size-label')).toHaveText(['5 lb','12 oz']);
  await expect(dialog.locator('.footer-summary')).toContainText('4 units across 3 products');
  await expect(dialog.getByRole('region',{name:'Bundle packing'})).toContainText('Kenya 12oz');
  await expect(dialog.getByRole('region',{name:'Bundle packing'})).not.toContainText('Peru 12oz');
  await page.emulateMedia({media:'print'});
  expect(await dialog.locator('.batch-section').evaluate(el=>getComputedStyle(el).breakAfter)).toBe('page');
  expect(await dialog.locator('.bundle-section').evaluate(el=>getComputedStyle(el).breakBefore)).toBe('page');
  await expect(dialog.locator('.modal-header')).not.toBeVisible();
  await page.pdf({path:info.outputPath('pick-list.pdf'),format:'Letter',preferCSSPageSize:true,printBackground:true});
  await page.screenshot({path:info.outputPath('pick-list-print.png'),fullPage:true});
  // Exercise natural page overflow with a production-sized catalog as well.
  await page.emulateMedia({media:'screen'});
  for(let i=0;i<9;i++) {
    const label=`${i<4?'Blend':'Origin'} ${String(i+1).padStart(2,'0')}`;
    const g=await (await api.post('/api/groups',{data:{label,type:i<4?'blend':'single_origin',batch_type:'standard',roast_loss_pct:15}})).json();
    for(const lbs of [15,5,2,.75,.68125,.625]) {
      const p=await (await api.post('/api/products',{data:{name:`${label} ${lbs}lb`,lbs,group_id:g.id,packaging_mode:'untracked'}})).json();
      expect((await api.post('/api/orders',{data:{product_id:p.id,qty:2,production_date:calendar.current}})).ok()).toBe(true);
    }
  }
  await page.goto(`/planner?date=${calendar.current}`); await page.waitForLoadState('networkidle');
  await page.getByRole('button',{name:'Pick List',exact:true}).click();
  await page.emulateMedia({media:'print'});
  await page.pdf({path:info.outputPath('pick-list-long.pdf'),format:'Letter',preferCSSPageSize:true,printBackground:true});

});
