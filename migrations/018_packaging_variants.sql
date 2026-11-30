-- Preserve existing IDs, assignments and inventory history.
DROP INDEX packaging_types_size_tenant_idx;
CREATE UNIQUE INDEX packaging_types_name_size_tenant_idx
  ON packaging_types (tenant_id, size_grams, lower(btrim(label)));
CREATE INDEX packaging_types_size_tenant_idx ON packaging_types (tenant_id, size_grams);

-- A legacy size match resolves only when exactly one active bag fits.
CREATE OR REPLACE VIEW product_packaging AS
SELECT p.id AS product_id, p.tenant_id, p.packaging_mode,
       ROUND(p.lbs * 453.59237)::integer AS size_grams,
       pt.id AS packaging_type_id
FROM products p
LEFT JOIN packaging_types pt ON pt.tenant_id = p.tenant_id AND pt.active
  AND ((p.packaging_mode = 'tracked' AND pt.id = p.packaging_type_id)
    OR (p.packaging_mode = 'legacy' AND pt.size_grams = ROUND(p.lbs * 453.59237)::integer
      AND (SELECT count(*) FROM packaging_types candidate
           WHERE candidate.tenant_id=p.tenant_id AND candidate.active
             AND candidate.size_grams=ROUND(p.lbs * 453.59237)::integer)=1));
