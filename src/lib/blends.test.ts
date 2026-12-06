import { describe, it, expect } from 'vitest';
import { calcGroup } from './calc';
import {
  BlendError, blendMethodOf, componentLeftovers, leftoverKey, normalizeComponents, splitLeftoverKey
} from './blends';
import type { Order, Product, RoastGroup } from './types';

let n = 0;
const nextId = () => `comp_${++n}`;

const woodlawn: RoastGroup = {
  id: 'woodlawn', label: 'Woodlawn Blend', batch_type: 'standard', roast_loss_pct: 15,
  type: 'blend', blend_method: 'post', active: true, created_at: '2026-01-01',
  components: [
    { id: 'br', name: 'Brazil Cerrado', pct: 50, loss_pct: null },
    { id: 'co', name: 'Colombia Huila', pct: 30, loss_pct: null },
    { id: 'et', name: 'Ethiopia Guji', pct: 20, loss_pct: 14 }
  ]
};
const product: Product = { id: 'wl5', name: 'Woodlawn 5lb', lbs: 5, group_id: 'woodlawn', active: true, created_at: '2026-01-01' };
const orders: Order[] = [{ id: 'o1', product_id: 'wl5', qty: 12, production_date: '2026-12-08' }];

describe('normalizeComponents', () => {
  it('accepts up to five components that add to 100', () => {
    const out = normalizeComponents(
      [{ name: ' Brazil ', pct: '50' }, { name: 'Colombia', pct: 30 }, { name: 'Ethiopia', pct: 20, loss_pct: 14 }],
      'post', nextId
    );
    expect(out.map((c) => c.name)).toEqual(['Brazil', 'Colombia', 'Ethiopia']);
    expect(out[0].loss_pct).toBeNull();
    expect(out[2].loss_pct).toBe(14);
  });

  it('keeps existing ids so leftovers stay attached', () => {
    const out = normalizeComponents([{ id: 'br', name: 'Brazil', pct: 100 }], 'post', nextId);
    expect(out[0].id).toBe('br');
  });

  it('rejects totals other than 100, duplicates, and more than five', () => {
    expect(() => normalizeComponents([{ name: 'A', pct: 60 }, { name: 'B', pct: 30 }], 'pre', nextId)).toThrow(BlendError);
    expect(() => normalizeComponents([{ name: 'A', pct: 50 }, { name: 'a', pct: 50 }], 'pre', nextId)).toThrow(/twice/);
    const six = Array.from({ length: 6 }, (_, i) => ({ name: `C${i}`, pct: 100 / 6 }));
    expect(() => normalizeComponents(six, 'post', nextId)).toThrow(/at most 5/);
  });

  it('lets pre-roast blends skip components but not post-roast ones', () => {
    expect(normalizeComponents([], 'pre', nextId)).toEqual([]);
    expect(() => normalizeComponents([], 'post', nextId)).toThrow(/at least one/);
  });

  it('drops loss % from pre-roast components', () => {
    const [c] = normalizeComponents([{ name: 'A', pct: 100, loss_pct: 12 }], 'pre', nextId);
    expect('loss_pct' in c).toBe(false);
  });
});

describe('blend method and leftover keys', () => {
  it('treats single origins and old rows as pre-roast', () => {
    expect(blendMethodOf({ type: 'single_origin', blend_method: 'post' })).toBe('pre');
    expect(blendMethodOf({ type: 'blend' })).toBe('pre');
    expect(blendMethodOf({ type: 'blend', blend_method: 'post' })).toBe('post');
  });

  it('round-trips component leftover keys', () => {
    expect(leftoverKey('g1')).toBe('g1');
    expect(splitLeftoverKey(leftoverKey('g1', 'c1'))).toEqual({ group_id: 'g1', component_id: 'c1' });
    expect(componentLeftovers('g1', { g1: 4, [leftoverKey('g1', 'c1')]: 3, [leftoverKey('g2', 'c1')]: 9 })).toEqual({ c1: 3 });
    expect(splitLeftoverKey('a#b')).toEqual({ group_id: 'a#b', component_id: '' });
  });
});

describe('calcGroup for post-roast blends', () => {
  const calc = calcGroup(woodlawn, orders, [product], 4, { standard: 20 }, { br: 3, et: 1.5 });
  const [br, co, et] = calc.components;

  it('takes blended leftover off first, then splits by blend %', () => {
    expect(calc.totalLbs).toBe(60);
    expect(calc.neededRoasted).toBe(56);
    expect(br.share).toBeCloseTo(28);
    expect(co.share).toBeCloseTo(16.8);
    expect(et.share).toBeCloseTo(11.2);
  });

  it('uses each component leftover and its own loss %', () => {
    expect(br.neededRoasted).toBeCloseTo(25);
    expect(br.needed).toBeCloseTo(29.41, 2);
    expect(et.roastLossPct).toBe(14);
    expect(et.needed).toBeCloseTo(11.28, 2);
  });

  it('rounds each component to whole batches and sums them', () => {
    expect([br.batchesUp, co.batchesUp, et.batchesUp]).toEqual([2, 1, 1]);
    expect(calc.batchesUp).toBe(4);
  });

  it('predicts component leftovers from the rounded batches', () => {
    expect(br.predictedLeftover).toBeCloseTo(9);
    expect(co.predictedLeftover).toBeCloseTo(0.2);
    expect(et.predictedLeftover).toBeCloseTo(7.5);
    expect(calc.predictedLeftover).toBe(0);
  });

  it('carries leftover that exceeds the share and roasts nothing', () => {
    const c = calcGroup(woodlawn, orders, [product], 0, { standard: 20 }, { br: 40 });
    expect(c.components[0].batchesUp).toBe(0);
    expect(c.components[0].predictedLeftover).toBeCloseTo(10);
  });
});

describe('calcGroup for pre-roast blends', () => {
  it('lists green to scoop per batch and for the day', () => {
    const house: RoastGroup = {
      ...woodlawn, id: 'house', blend_method: 'pre',
      components: [{ id: 'a', name: 'Brazil Mogiana', pct: 60 }, { id: 'b', name: 'Guatemala', pct: 40 }]
    };
    const p = { ...product, id: 'h5', group_id: 'house' };
    const c = calcGroup(house, [{ id: 'o', product_id: 'h5', qty: 6, production_date: '2026-12-08' }], [p], 0, { standard: 20 });
    expect(c.components).toEqual([]);
    expect(c.batchesUp).toBe(2);
    expect(c.scoops.map((s) => [s.perBatch, s.total])).toEqual([[12, 24], [8, 16]]);
  });
});
