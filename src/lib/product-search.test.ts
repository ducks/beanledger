import { describe, it, expect } from 'vitest';
import { parseQuery, searchProducts } from './product-search';
import type { Product, RoastGroup } from './types';

const oz = (n: number) => n / 16;
const groups: RoastGroup[] = [
  { id: 'danche', label: 'Ethiopia Danche', batch_type: 'standard', roast_loss_pct: 15, type: 'single_origin', components: [], active: true, created_at: '2026-01-01' },
  { id: 'kenya', label: 'Kenya Kiambu', batch_type: 'standard', roast_loss_pct: 15, type: 'single_origin', components: [], active: true, created_at: '2026-01-01' },
  { id: 'house', label: 'House Blend 47', batch_type: 'standard', roast_loss_pct: 15, type: 'blend', components: [], active: true, created_at: '2026-01-01' }
];
const p = (id: string, name: string, lbs: number, group_id: string, packaging_label: string | null = null): Product =>
  ({ id, name, lbs, group_id, packaging_label, active: true, created_at: '2026-01-01' });
const products = [
  p('d10', 'Danche 10oz', oz(10), 'danche', 'Kraft retail'),
  p('d12', 'Danche 12oz', oz(12), 'danche'),
  p('d5', 'Danche 5 lb', 5, 'danche', 'Wholesale'),
  p('d100', 'Danche 100g sample', 100 / 453.59237, 'danche'),
  p('k10', 'Kenya 10oz', oz(10), 'kenya'),
  p('h47', 'House 47 12oz', oz(12), 'house'),
  p('cafe', 'Café de Olla 12oz', oz(12), 'house')
];
const ids = (q: string, units: 'lbs' | 'kg' = 'lbs') => searchProducts(products, groups, q, units).map((x) => x.id);

describe('product search', () => {
  it('narrows a name and a size to the exact bag', () => {
    expect(ids('Danche 10')).toEqual(['d10']);
    expect(ids('danche 10oz')).toEqual(['d10']);
    expect(ids('10 oz danche')).toEqual(['d10']);
  });

  it('does not let a size number match a bigger one', () => {
    expect(ids('Danche 10')).not.toContain('d100');
    expect(ids('Danche 100')).toEqual(['d100']);
  });

  it('matches the start of any word, in the name, roast group or packaging', () => {
    expect(ids('dan')).toEqual(['d100', 'd10', 'd12', 'd5']);
    expect(ids('ethiopia 12')).toEqual(['d12']);
    expect(ids('wholesale')).toEqual(['d5']);
    expect(ids('anche')).toEqual([]);
  });

  it('matches every 10 oz bag when only a size is typed', () => {
    expect(ids('10oz')).toEqual(['d10', 'k10']);
    expect(ids('5 lb')).toEqual(['d5']);
  });

  it('finds numbers that are part of a name', () => {
    expect(ids('house 47')).toEqual(['h47']);
  });

  it('ignores accents and case', () => {
    expect(ids('CAFE')).toEqual(['cafe']);
  });

  it('reads sizes in grams when the roaster works in kilograms', () => {
    expect(ids('danche 340', 'kg')).toEqual(['d12']);
    expect(ids('danche 340g')).toEqual(['d12']);
  });

  it('returns everything for an empty query', () => {
    expect(ids('')).toHaveLength(products.length);
  });

  it('splits numbers from units', () => {
    expect(parseQuery('Danche 10oz')).toEqual([{ kind: 'word', value: 'danche' }, { kind: 'number', value: 10, unit: 'oz' }]);
  });
});
