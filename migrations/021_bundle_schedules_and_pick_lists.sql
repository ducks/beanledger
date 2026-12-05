ALTER TABLE bundles ADD COLUMN IF NOT EXISTS schedule_start date;
ALTER TABLE bundles ADD COLUMN IF NOT EXISTS schedule_interval integer;
ALTER TABLE bundles ADD COLUMN IF NOT EXISTS schedule_unit text;
ALTER TABLE bundles ADD CONSTRAINT bundle_schedule_valid CHECK (
 (schedule_start IS NULL AND schedule_interval IS NULL AND schedule_unit IS NULL) OR
 (contents_mode='rotating' AND schedule_start IS NOT NULL AND schedule_interval IS NOT NULL AND schedule_unit IS NOT NULL AND schedule_interval BETWEEN 1 AND 365 AND schedule_unit IN ('days','weeks','months'))
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS include_in_pick_list boolean NOT NULL DEFAULT true;
