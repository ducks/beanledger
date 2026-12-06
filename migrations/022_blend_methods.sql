-- Blends can now be pre-roast (green blended, roasted as one, as before) or
-- post-roast (each component roasted on its own and blended afterwards).
ALTER TABLE roast_groups ADD COLUMN IF NOT EXISTS blend_method text NOT NULL DEFAULT 'pre';
ALTER TABLE roast_groups DROP CONSTRAINT IF EXISTS roast_groups_blend_method_check;
ALTER TABLE roast_groups ADD CONSTRAINT roast_groups_blend_method_check CHECK (blend_method IN ('pre', 'post'));

-- Post-roast components carry their own roasted leftovers. The group's own
-- leftover (blended, ready to bag) keeps component_id = ''.
ALTER TABLE leftovers ADD COLUMN IF NOT EXISTS component_id text NOT NULL DEFAULT '';
ALTER TABLE leftovers DROP CONSTRAINT IF EXISTS leftovers_pkey;
ALTER TABLE leftovers ADD PRIMARY KEY (group_id, component_id, tenant_id);
