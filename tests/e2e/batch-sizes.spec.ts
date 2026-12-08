import { test, expect, TEST_USER } from './fixtures';

async function login(page: import('@playwright/test').Page) {
  expect((await page.request.post('/api/auth/login', { data: TEST_USER })).ok()).toBe(true);
}

test('batch sizes API validates fixed and dynamic sizes and the rounding step', async ({ page }) => {
  await login(page);
  const api = page.request;
  expect((await api.post('/api/batch-overrides', { data: { batch_type: 'Sivetz 30', weight_lbs: 30 } })).status()).toBe(201);
  const dyn = await api.post('/api/batch-overrides', { data: { batch_type: 'Sure Thing', sizing: 'dynamic', min_lbs: 10, max_lbs: 30 } });
  expect(dyn.status()).toBe(201);
  expect((await dyn.json()).weight_lbs).toBe(30);
  expect((await api.post('/api/batch-overrides', { data: { batch_type: 'bad', sizing: 'dynamic', min_lbs: 30, max_lbs: 10 } })).status()).toBe(400);
  expect((await api.post('/api/batch-overrides', { data: { batch_type: 'bad', sizing: 'huge', weight_lbs: 10 } })).status()).toBe(400);
  expect((await api.patch('/api/batch-overrides', { data: { round_lbs: 0.3 } })).status()).toBe(400);
  expect((await api.patch('/api/batch-overrides', { data: { round_lbs: 1 } })).ok()).toBe(true);
  const rows = await (await api.get('/api/batch-overrides')).json();
  expect(rows.map((r: { batch_type: string; sizing: string }) => [r.batch_type, r.sizing])).toEqual([['sivetz 30', 'fixed'], ['sure thing', 'dynamic']]);
  expect(Number(rows[1].round_lbs)).toBe(1);
  // Switching a dynamic size back to fixed clears its range.
  await api.post('/api/batch-overrides', { data: { batch_type: 'sure thing', weight_lbs: 25 } });
  const back = (await (await api.get('/api/batch-overrides')).json()).find((r: { batch_type: string }) => r.batch_type === 'sure thing');
  expect([back.sizing, back.min_lbs, back.max_lbs, back.weight_lbs]).toEqual(['fixed', null, null, 25]);
});

test('settings lists batch sizes and adds a dynamic one; pick list sizes components', async ({ page }, info) => {
  await login(page);
  const api = page.request;
  const date = '2026-11-20';
  await api.post('/api/batch-overrides', { data: { batch_type: 'standard', weight_lbs: 20 } });
  await api.post('/api/batch-overrides', { data: { batch_type: 'sivetz 30', weight_lbs: 30 } });

  await page.goto(`/planner?date=${date}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /Settings/ }).click();
  const settings = page.locator('.modal, [role="dialog"]').filter({ hasText: 'Batch sizes' }).first();
  await expect(settings.getByRole('table', { name: 'Batch sizes' })).toContainText('sivetz 30');
  // Rounding only shows for dynamic.
  await expect(settings.getByLabel('Dynamic batches round up to')).toHaveCount(0);
  await settings.getByRole('button', { name: /^Dynamic/ }).click();
  await expect(settings.getByLabel('Dynamic batches round up to')).toHaveValue('0.1');
  await settings.getByLabel('New batch size name').fill('Sure Thing');
  await settings.getByLabel(/Smallest batch/).fill('10');
  await settings.getByLabel(/Largest batch/).fill('30');
  await settings.getByRole('button', { name: 'Add', exact: true }).first().click();
  const row = settings.getByRole('row').filter({ hasText: 'sure thing' });
  await expect(row).toContainText('dynamic');
  await expect(row.getByLabel('sure thing largest batch (lb)')).toHaveValue('30.00');
  await page.screenshot({ path: info.outputPath('settings-batch-sizes.png'), fullPage: true });
  await settings.getByRole('button', { name: /^Fixed/ }).click();
  await expect(settings.getByLabel('Dynamic batches round up to')).toHaveCount(0);

  // A post-roast blend on the dynamic size.
  const group = await (await api.post('/api/groups', {
    data: {
      label: 'Woodlawn Blend', batch_type: 'sure thing', roast_loss_pct: 15, type: 'blend', blend_method: 'post',
      components: [{ name: 'Brazil Cerrado', pct: 50 }, { name: 'Colombia Huila', pct: 30 }, { name: 'Ethiopia Guji', pct: 20, loss_pct: 14 }]
    }
  })).json();
  const [brazil, , ethiopia] = group.components;
  const product = await (await api.post('/api/products', { data: { name: 'Woodlawn 5 lb', lbs: 5, group_id: group.id } })).json();
  await api.post('/api/orders', { data: { product_id: product.id, qty: 12, production_date: date } });
  await api.post('/api/leftovers', { data: { group_id: group.id, lbs: 4 } });
  await api.post('/api/leftovers', { data: { group_id: group.id, component_id: brazil.id, lbs: 3 } });
  await api.post('/api/leftovers', { data: { group_id: group.id, component_id: ethiopia.id, lbs: 1.5 } });

  await page.goto(`/planner?date=${date}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Pick list' }).click();
  const blend = page.locator('.post-blend[data-group="Woodlawn Blend"]');
  await expect(blend.locator('.post-blend-head .batch-amount b')).toHaveText('3');
  await expect(blend.locator('.post-blend-head')).toContainText('60.60 lb');
  const batches = blend.locator('.branch-row:not(.branch-labels) .branch-batches');
  await expect(batches).toHaveText(['1 × 29.50 lb', '1 × 19.80 lb', '1 × 11.30 lb']);
  await page.screenshot({ path: info.outputPath('pick-list-dynamic.png'), fullPage: true });
});

test('a blend that would leave a component under the minimum scales up', async ({ page }) => {
  await login(page);
  const api = page.request;
  const date = '2026-11-21';
  await api.post('/api/batch-overrides', { data: { batch_type: 'sure thing', sizing: 'dynamic', min_lbs: 10, max_lbs: 30 } });
  const group = await (await api.post('/api/groups', {
    data: {
      label: 'Small Blend', batch_type: 'sure thing', roast_loss_pct: 15, type: 'blend', blend_method: 'post',
      components: [{ name: 'Brazil', pct: 50 }, { name: 'Colombia', pct: 30 }, { name: 'Ethiopia', pct: 20 }]
    }
  })).json();
  const product = await (await api.post('/api/products', { data: { name: 'Small 5 lb', lbs: 5, group_id: group.id } })).json();
  await api.post('/api/orders', { data: { product_id: product.id, qty: 6, production_date: date } });
  await page.goto(`/planner?date=${date}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Pick list' }).click();
  const blend = page.locator('.post-blend[data-group="Small Blend"]');
  // Ethiopia: 20% of 30 lb = 6 lb roasted, 7.06 lb green < 10 lb. Blend scales to 42.5 lb.
  await expect(blend.locator('.post-blend-head')).toContainText('42.50 lb to blend');
  await expect(blend.locator('.scale-note')).toContainText('12.50 lb is ready-to-bag leftover');
  await page.getByRole('button', { name: 'Close pick list' }).click();

  // Finishing the day carries the extra blend as the group's leftover.
  await api.post('/api/production-days', { data: { production_date: date, status: 'active' } });
  expect((await api.patch(`/api/production-days/${date}`, { data: { status: 'completed' } })).status()).toBe(200);
  const next = await (await api.get('/api/leftovers?date=2026-11-22')).json();
  const blended = next.find((r: { group_id: string; component_id?: string }) => r.group_id === group.id && !r.component_id);
  expect(blended.lbs).toBeCloseTo(12.5, 3);
});

test('roast group form picks a batch size and previews the batches', async ({ page }, info) => {
  await login(page);
  await page.request.post('/api/batch-overrides', { data: { batch_type: 'standard', weight_lbs: 20 } });
  await page.request.post('/api/batch-overrides', { data: { batch_type: 'sure thing', sizing: 'dynamic', min_lbs: 10, max_lbs: 30 } });
  await page.goto('/planner?date=2026-11-23');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /Catalog/ }).click();
  await page.getByRole('button', { name: /^Roast Groups/ }).click();
  await page.getByRole('button', { name: '+ Add Roast Group', exact: true }).click();
  const form = page.locator('.form-modal');
  await form.getByLabel('Roast group name').fill('Woodlawn Blend');
  await form.getByLabel('Batch size').selectOption({ label: 'sure thing · dynamic 10–30 lb' });
  await page.getByPlaceholder('e.g., 15', { exact: true }).fill('15');
  await form.getByRole('button', { name: /Post-roast/ }).click();
  await form.getByLabel('Component 1 coffee name').fill('Brazil Cerrado');
  await form.getByLabel('Component 1 blend percent').fill('50');
  for (const [i, name, pct] of [[2, 'Colombia Huila', '30'], [3, 'Ethiopia Guji', '20']] as const) {
    await form.getByRole('button', { name: '+ Add component' }).click();
    await form.getByLabel(`Component ${i} coffee name`).fill(name);
    await form.getByLabel(`Component ${i} blend percent`).fill(pct);
  }
  await form.getByLabel('Component 3 roast loss percent').fill('14');
  await form.getByLabel(/Preview · amount ordered/).fill('56');
  await expect(form.locator('.preview-table tbody tr')).toHaveCount(3);
  await expect(form.locator('.preview-table tbody tr').first()).toContainText('2 × 16.50 lb');
  await form.getByLabel(/Preview · amount ordered/).fill('30');
  await expect(form.locator('.preview-note')).toContainText('scales up');
  await page.screenshot({ path: info.outputPath('group-form-dynamic.png'), fullPage: true });
  // Pre-roast shows scoops for each dynamic batch.
  await form.getByRole('button', { name: /Pre-roast/ }).click();
  await form.getByLabel(/Preview · amount ordered/).fill('56');
  await expect(form.locator('.preview-line').first()).toContainText('3 × 22.00 lb');
  await expect(form.locator('.preview-line').nth(1)).toContainText('Brazil Cerrado 11.00 lb');
});


test('invalid rounding changes preserve existing sizes and settings', async ({page}) => {
  await login(page);
  const api=page.request;
  expect((await api.post('/api/batch-overrides',{data:{batch_type:'narrow',sizing:'dynamic',min_lbs:10.2,max_lbs:10.5}})).status()).toBe(201);
  expect((await api.patch('/api/batch-overrides',{data:{round_lbs:1}})).status()).toBe(400);
  let rows=await (await api.get('/api/batch-overrides')).json();
  expect(Number(rows[0].round_lbs)).toBeCloseTo(0.1);
  await api.delete('/api/batch-overrides?batch_type=narrow');
  expect((await api.patch('/api/batch-overrides',{data:{round_lbs:1}})).ok()).toBe(true);
  expect((await api.post('/api/batch-overrides',{data:{batch_type:'narrow',sizing:'dynamic',min_lbs:10.2,max_lbs:10.5}})).status()).toBe(400);
  rows=await (await api.get('/api/batch-overrides')).json();
  expect(rows).toHaveLength(0);
});
