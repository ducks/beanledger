import type { PoolClient } from 'pg';
import type { Bundle, BundleRevision } from '$lib/bundles';
import { query } from '$lib/db';

export async function loadBundles(tenantId: string, client?: PoolClient): Promise<Bundle[]> {
  const run = client ? client.query.bind(client) : query;
  const bundles = await run('SELECT *, schedule_start::text FROM bundles WHERE tenant_id = $1 ORDER BY name', [tenantId]);
  const revisions = await run(`SELECT r.*, r.cycle_start::text, r.date_from::text, r.date_to::text,
    (SELECT count(*)::int FROM bundle_import_lines l WHERE l.revision_id=r.id AND l.tenant_id=r.tenant_id) AS imported_lines
    FROM bundle_revisions r WHERE r.tenant_id=$1 ORDER BY r.created_at DESC, r.id DESC`, [tenantId]);
  const usage = await run(`SELECT l.bundle_id, o.product_id, c->>'name' AS name,
    sum(o.qty)::int AS bag_count, max(o.production_date)::text AS last_production_date
    FROM orders o JOIN bundle_import_lines l ON l.id=o.bundle_line_id AND l.tenant_id=o.tenant_id
    CROSS JOIN LATERAL jsonb_array_elements(l.snapshot->'components') c
    WHERE o.tenant_id=$1 AND c->>'product_id'=o.product_id
    GROUP BY l.bundle_id,o.product_id,c->>'name' ORDER BY last_production_date DESC,name`, [tenantId]);
  const slots = await run(`SELECT l.revision_id, c.slot::int AS slot,
    c.component->>'product_id' AS product_id, c.component->>'name' AS name,
    count(*)::int AS line_count, sum((c.component->>'quantity')::int)::int AS bag_count
    FROM bundle_import_lines l
    CROSS JOIN LATERAL jsonb_array_elements(l.snapshot->'components') WITH ORDINALITY AS c(component,slot)
    WHERE l.tenant_id=$1
    GROUP BY l.revision_id,c.slot,c.component->>'product_id',c.component->>'name'`, [tenantId]);
  for (const revision of revisions.rows) revision.imported_slots = slots.rows.filter(s => s.revision_id === revision.id);
  return bundles.rows.map(b => ({ ...b, imported_usage: usage.rows.filter(u=>u.bundle_id===b.id), revisions: revisions.rows.filter(r => r.bundle_id === b.id) as BundleRevision[] })) as Bundle[];
}
