import { test, expect, TEST_USER } from './fixtures';

test('product search narrows by name and bag size, and picks a single match', async ({ page }) => {
  const api = page.request;
  expect((await api.post('/api/auth/login', { data: TEST_USER })).ok()).toBe(true);
  await api.post('/api/batch-overrides', { data: { batch_type: 'standard', weight_lbs: 20 } });
  const group = await (await api.post('/api/groups', { data: { label: 'Ethiopia Danche', batch_type: 'standard', type: 'single_origin', roast_loss_pct: 15 } })).json();
  const kenya = await (await api.post('/api/groups', { data: { label: 'Kenya Kiambu', batch_type: 'standard', type: 'single_origin', roast_loss_pct: 15 } })).json();
  const make = async (name: string, lbs: number, group_id = group.id) =>
    (await api.post('/api/products', { data: { name, group_id, lbs, packaging_mode: 'untracked' } })).json();
  const d10 = await make('Danche 10oz', 10 / 16);
  await make('Danche 12oz', 12 / 16);
  await make('Danche 100g sample', 100 / 453.59237);
  await make('Kenya 10oz', 10 / 16, kenya.id);

  await page.goto('/planner?date=2026-12-09');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: '+ Add Manual Product', exact: true }).click();
  const box = page.getByRole('combobox', { name: 'Product', exact: true });
  // One control: no separate search box, no roast group filter.
  await expect(page.getByLabel('Search product')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Product roast group' })).toHaveCount(0);

  // Open it and type: the list narrows as you go.
  await box.click();
  const listed = page.getByRole('listbox', { name: 'Product options' }).getByRole('option');
  await expect(listed).toHaveCount(4);
  // The list floats over the dialog so nothing clips it, and rows retain size details.
  await expect(page.getByRole('listbox', { name: 'Product options' })).toHaveCSS('position', 'fixed');
  await expect(listed.first()).toContainText('Danche 100g sample');
  await expect(listed.first().locator('.meta')).toContainText('oz');
  // Verify the last option can actually receive a click, not just that it is fixed.
  await expect.poll(() => listed.last().evaluate(el => {
    const r=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  })).toBe(true);
  await box.pressSequentially('Danche 10');
  await expect(listed).toHaveCount(1);
  await expect(listed).toContainText('Danche 10oz');
  await box.press('Enter');
  await expect(box).toHaveAttribute('data-product-id', d10.id);
  await expect(box).toHaveValue('Danche 10oz · 10 oz');

  // Arrow keys move through a wider list.
  await box.click();
  await box.fill('10oz');
  await expect(listed).toHaveCount(2);
  await box.press('ArrowDown');
  await box.press('Enter');
  await expect(box).toHaveValue('Kenya 10oz · 10 oz');

  // Escape closes without changing the choice.
  await box.click();
  await box.fill('danche');
  await box.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(box).toHaveValue('Kenya 10oz · 10 oz');
});
