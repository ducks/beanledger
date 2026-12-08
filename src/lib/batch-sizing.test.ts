import { describe, it, expect } from 'vitest';
import { batchSizeMap, calcGroup, dynamicBatchBounds, sizeBatches, type BatchSize } from './calc';
import type { Order, Product, RoastGroup } from './types';

const sizes: Record<string, BatchSize> = batchSizeMap([
  { batch_type: 'standard', weight_lbs: 20, sizing: 'fixed' },
  { batch_type: 'sure thing', weight_lbs: 30, sizing: 'dynamic', min_lbs: 10, max_lbs: 30, round_lbs: 0.1 },
  { batch_type: 'small', weight_lbs: 20, sizing: 'dynamic', min_lbs: 10, max_lbs: 20, round_lbs: 0.1 }
]);

const woodlawn = (batch_type: string, blend_method: 'pre' | 'post' = 'post'): RoastGroup => ({
  id: 'woodlawn', label: 'Woodlawn Blend', batch_type, roast_loss_pct: 15,
  type: 'blend', blend_method, active: true, created_at: '2026-01-01',
  components: [
    { id: 'br', name: 'Brazil Cerrado', pct: 50, loss_pct: null },
    { id: 'co', name: 'Colombia Huila', pct: 30, loss_pct: null },
    { id: 'et', name: 'Ethiopia Guji', pct: 20, loss_pct: 14 }
  ]
});
const product: Product = { id: 'wl5', name: 'Woodlawn 5lb', lbs: 5, group_id: 'woodlawn', active: true, created_at: '2026-01-01' };
const order = (qty: number): Order[] => [{ id: 'o1', product_id: 'wl5', qty, production_date: '2026-12-08' }];
const leftovers = { br: 3, et: 1.5 };

describe('sizeBatches', () => {
  const dyn = { sizing: 'dynamic' as const, min: 10, max: 20, step: 0.1 };
  it('uses the fewest batches under the max, split evenly and rounded up', () => {
    expect(sizeBatches(35.29, dyn)).toEqual({ count: 2, size: 17.7 });
    expect(sizeBatches(15.29, dyn)).toEqual({ count: 1, size: 15.3 });
  });
  it('never goes under the min', () => {
    expect(sizeBatches(6.4, dyn)).toEqual({ count: 1, size: 10 });
  });
  it('adds a batch when rounding would pass the max', () => {
    expect(sizeBatches(39.99, { ...dyn, step: 1 })).toEqual({ count: 2, size: 20 });
    expect(sizeBatches(40.5, { ...dyn, step: 1 })).toEqual({ count: 3, size: 14 });
  });
  it('keeps fixed sizes at their weight', () => {
    expect(sizeBatches(35.29, { sizing: 'fixed', min: 20, max: 20, step: 0 })).toEqual({ count: 2, size: 20 });
  });
});

describe('calcGroup with dynamic batch sizes', () => {
  it('sizes each post-roast component on its own', () => {
    const calc = calcGroup(woodlawn('sure thing'), order(12), [product], 4, sizes, leftovers);
    expect(calc.sizing).toBe('dynamic');
    expect(calc.scaledUpBy).toBe(0);
    expect(calc.components.map((c) => [c.batchesUp, Number(c.batchSize.toFixed(1))])).toEqual([[1, 29.5], [1, 19.8], [1, 11.3]]);
    expect(calc.batchesUp).toBe(3);
    expect(calc.greenRoasted).toBeCloseTo(60.6, 5);
  });

  it('scales the whole blend up when a component falls under the min', () => {
    // 30 lb ordered: Ethiopia would need about 5.2 lb green, under 10 lb.
    const calc = calcGroup(woodlawn('sure thing'), order(6), [product], 0, sizes, leftovers);
    const et = calc.components.find((c) => c.id === 'et')!;
    expect(et.needed).toBeCloseTo(10, 5);
    expect(calc.neededRoasted).toBeCloseTo(50.5, 5);
    expect(calc.scaledUpBy).toBeCloseTo(20.5, 5);
    // Every component stays at its blend %.
    for (const c of calc.components) expect(c.share / calc.neededRoasted).toBeCloseTo(c.pct / 100, 6);
    // The extra finished blend becomes ready-to-bag leftover.
    expect(calc.predictedLeftover).toBeCloseTo(20.5, 5);
  });

  it('keeps fixed post-roast behaviour unchanged', () => {
    const calc = calcGroup(woodlawn('standard'), order(12), [product], 4, sizes, leftovers);
    expect(calc.sizing).toBe('fixed');
    expect(calc.components.map((c) => c.batchesUp)).toEqual([2, 1, 1]);
    expect(calc.greenRoasted).toBe(80);
  });

  it('scoops pre-roast blends from the dynamic batch size', () => {
    const calc = calcGroup(woodlawn('sure thing', 'pre'), order(12), [product], 4, sizes);
    // 56 lb roasted at 15% loss is 65.88 lb green: 3 batches of 22.0 lb.
    expect(calc.batchesUp).toBe(3);
    expect(calc.batchWeight).toBeCloseTo(22, 5);
    expect(calc.scoops.map((s) => Number(s.perBatch.toFixed(2)))).toEqual([11, 6.6, 4.4]);
  });

  it('sizes single origins dynamically', () => {
    const kenya: RoastGroup = { ...woodlawn('small', 'pre'), id: 'kenya', type: 'single_origin', components: [] };
    const p: Product = { ...product, id: 'k', group_id: 'kenya' };
    const calc = calcGroup(kenya, [{ id: 'o', product_id: 'k', qty: 6, production_date: '2026-12-08' }], [p], 0, sizes);
    // 30 lb roasted / 0.85 = 35.29 lb green
    expect([calc.batchesUp, Number(calc.batchWeight.toFixed(1))]).toEqual([2, 17.7]);
  });

  it('still accepts plain numbers as fixed weights', () => {
    const calc = calcGroup(woodlawn('standard', 'pre'), order(12), [product], 4, { standard: 20 });
    expect(calc.batchesUp).toBe(4);
    expect(calc.sizing).toBe('fixed');
  });
});


describe('dynamic rounding boundaries', () => {
  it('adds as many batches as needed without falling back to an unrounded maximum', () => {
    expect(sizeBatches(1050, { sizing:'dynamic', min:1, max:10.5, step:1 })).toEqual({count:105,size:10});
  });
  it('rounds the minimum up as well as the requested weight', () => {
    expect(sizeBatches(1, { sizing:'dynamic', min:10.2, max:20, step:1 })).toEqual({count:1,size:11});
  });
  it('rejects ranges containing no legal rounded weight', () => {
    expect(() => dynamicBatchBounds(10.2,10.5,1)).toThrow('no weight');
  });
  it('keeps valid plans within limits, rounded, and sufficient across different demands', () => {
    for (const step of [0.1,0.5,1]) for (const green of [0.01,1,10.5,20.01,1050]) {
      const {count,size}=sizeBatches(green,{sizing:'dynamic',min:1.2,max:10.5,step});
      expect(size).toBeGreaterThanOrEqual(1.2-1e-9);
      expect(size).toBeLessThanOrEqual(10.5+1e-9);
      expect(size/step).toBeCloseTo(Math.round(size/step),8);
      expect(count*size).toBeGreaterThanOrEqual(green-1e-9);
    }
  });
});


it('accepts aligned ranges after PostgreSQL REAL round trips', () => {
  expect(dynamicBatchBounds(Math.fround(30.1),Math.fround(30.1),Math.fround(0.1))).toEqual({min:301*0.1,max:301*0.1});
});
