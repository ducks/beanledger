import { createHash } from 'node:crypto';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Product } from '$lib/types';
import { query, withTransaction } from '$lib/db';
import { nearbyProductWeights, weightReviewSignature } from '$lib/catalog-duplicates';
import { handle, readBody, requireString } from '$lib/server/validate';

export const GET: RequestHandler = async ({ locals }) => {
  if (!locals.tenant) return json({error:'Unauthorized'}, {status:401});
  return handle('Load weight reviews', async () => {
    const result = await query('SELECT signature, reviewed_at FROM catalog_weight_reviews WHERE tenant_id=$1', [locals.tenant!.id]);
    return json(result.rows);
  });
};

export const POST: RequestHandler = async ({ locals, request }) => {
  if (!locals.tenant) return json({error:'Unauthorized'}, {status:401});
  const tenantId = locals.tenant.id;
  return handle('Review nearby weights', async () => {
    const signature = requireString(await readBody(request), 'signature', 200000);
    return withTransaction(async client => {
      const products = await client.query<Product>('SELECT * FROM products WHERE tenant_id=$1 AND active FOR SHARE', [tenantId]);
      const current = nearbyProductWeights(products.rows).some(pair => weightReviewSignature(pair.products) === signature);
      if (!current) return json({error:'These products or weights have changed. Reopen Catalog and review the current values.'}, {status:409});
      const fingerprint = createHash('sha256').update(signature).digest('hex');
      await client.query(`INSERT INTO catalog_weight_reviews (tenant_id,fingerprint,signature) VALUES ($1,$2,$3)
        ON CONFLICT (tenant_id,fingerprint) DO UPDATE SET reviewed_at=CURRENT_TIMESTAMP`, [tenantId,fingerprint,signature]);
      return json({success:true});
    });
  });
};

export const DELETE: RequestHandler = async ({ locals, request }) => {
  if (!locals.tenant) return json({error:'Unauthorized'}, {status:401});
  return handle('Reopen weight review', async () => {
    const signature = requireString(await readBody(request), 'signature', 200000);
    const fingerprint = createHash('sha256').update(signature).digest('hex');
    await query('DELETE FROM catalog_weight_reviews WHERE tenant_id=$1 AND fingerprint=$2', [locals.tenant!.id,fingerprint]);
    return json({success:true});
  });
};
