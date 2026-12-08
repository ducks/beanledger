import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { dynamicBatchBounds } from '$lib/calc';
import { query, withTransaction } from '$lib/db';
import { handle, readBody, requireString, requireNumber, paramId, ValidationError } from '$lib/server/validate';
import type { BatchOverride } from '$lib/types';

/** Rounding steps a roastery can pick for dynamic batches, in green lbs. */
const ROUND_STEPS = [0.1, 0.5, 1] as const;

export const GET: RequestHandler = async ({ locals }) => {
  if (!locals.tenant) return json({ error: 'Unauthorized' }, { status: 401 });
  // The tenant's rounding step rides along on each row so every caller that
  // builds a batch size map gets it without a second request.
  const result = await query<BatchOverride>(
    `SELECT b.*, t.batch_round_lbs AS round_lbs
     FROM batch_overrides b JOIN tenants t ON t.id = b.tenant_id
     WHERE b.tenant_id = $1 ORDER BY b.batch_type`,
    [locals.tenant.id]
  );
  return json(result.rows);
};

/**
 * Create or update a batch size. Fixed sizes send weight_lbs. Dynamic sizes
 * send sizing "dynamic" with min_lbs and max_lbs.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.tenant) return json({ error: 'Unauthorized' }, { status: 401 });
  const tenantId = locals.tenant.id;
  return handle('Save batch size', async () => {
    const body = await readBody(request);
    const name = requireString(body, 'batch_type', 64).toLowerCase();
    const dynamic = body.sizing === 'dynamic';
    if (body.sizing !== undefined && body.sizing !== 'fixed' && !dynamic) {
      throw new ValidationError('sizing must be fixed or dynamic');
    }
    let weight: number;
    let min: number | null = null;
    let max: number | null = null;
    if (dynamic) {
      min = requireNumber(body, 'min_lbs', { min: 0.1, max: 10000 });
      max = requireNumber(body, 'max_lbs', { min: 0.1, max: 10000 });
      if (max < min) throw new ValidationError('The largest batch must be at least the smallest batch.');
      weight = max;
    } else {
      weight = requireNumber(body, 'weight_lbs', { min: 0.1, max: 10000 });
    }
    return withTransaction(async client => {
      // Serialize size edits and rounding changes for this roastery.
      const settings = await client.query('SELECT batch_round_lbs FROM tenants WHERE id=$1 FOR UPDATE', [tenantId]);
      if (dynamic) validateRange(min!, max!, Number(settings.rows[0].batch_round_lbs));
      const result = await client.query(
        `INSERT INTO batch_overrides (batch_type, weight_lbs, sizing, min_lbs, max_lbs, tenant_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (batch_type, tenant_id) DO UPDATE SET
           weight_lbs = EXCLUDED.weight_lbs, sizing = EXCLUDED.sizing,
           min_lbs = EXCLUDED.min_lbs, max_lbs = EXCLUDED.max_lbs
         RETURNING *`,
        [name, weight, dynamic ? 'dynamic' : 'fixed', min, max, tenantId]
      );
      return json(result.rows[0], { status: 201 });
    });
  });
};

/** Set the roastery's rounding step for dynamic batches. */
export const PATCH: RequestHandler = async ({ request, locals }) => {
  if (!locals.tenant) return json({ error: 'Unauthorized' }, { status: 401 });
  const tenantId = locals.tenant.id;
  return handle('Save batch rounding', async () => {
    const body = await readBody(request);
    const step = requireNumber(body, 'round_lbs');
    if (!ROUND_STEPS.includes(step as (typeof ROUND_STEPS)[number])) {
      throw new ValidationError('round_lbs must be 0.1, 0.5 or 1');
    }
    return withTransaction(async client => {
      await client.query('SELECT id FROM tenants WHERE id=$1 FOR UPDATE', [tenantId]);
      const sizes = await client.query("SELECT min_lbs,max_lbs FROM batch_overrides WHERE tenant_id=$1 AND sizing='dynamic'", [tenantId]);
      for (const size of sizes.rows) validateRange(Number(size.min_lbs), Number(size.max_lbs), step);
      await client.query('UPDATE tenants SET batch_round_lbs = $2 WHERE id = $1', [tenantId, step]);
      return json({ round_lbs: step });
    });
  });
};

export const DELETE: RequestHandler = async ({ url, locals }) => {
  if (!locals.tenant) return json({ error: 'Unauthorized' }, { status: 401 });
  const tenantId = locals.tenant.id;
  return handle('Delete batch size', async () => {
    const batchType = paramId(url.searchParams.get('batch_type'), 'batch_type');
    await query('DELETE FROM batch_overrides WHERE batch_type = $1 AND tenant_id = $2', [batchType, tenantId]);
    return json({ success: true });
  });
};

function validateRange(min: number, max: number, step: number) {
  try { dynamicBatchBounds(min, max, step); }
  catch (e) { throw new ValidationError((e as Error).message); }
}
