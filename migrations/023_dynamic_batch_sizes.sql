-- Batch sizes can be fixed (one weight) or dynamic (sized to need between a
-- min and a max). Dynamic rows keep weight_lbs equal to max_lbs so older code
-- that only reads weight_lbs still sees a sensible weight.
ALTER TABLE batch_overrides ADD COLUMN IF NOT EXISTS sizing text NOT NULL DEFAULT 'fixed';
ALTER TABLE batch_overrides ADD COLUMN IF NOT EXISTS min_lbs real;
ALTER TABLE batch_overrides ADD COLUMN IF NOT EXISTS max_lbs real;
ALTER TABLE batch_overrides DROP CONSTRAINT IF EXISTS batch_overrides_sizing_check;
ALTER TABLE batch_overrides ADD CONSTRAINT batch_overrides_sizing_check CHECK (
  (sizing = 'fixed' AND min_lbs IS NULL AND max_lbs IS NULL) OR
  (sizing = 'dynamic' AND min_lbs IS NOT NULL AND max_lbs IS NOT NULL AND min_lbs > 0 AND max_lbs >= min_lbs)
);

-- One rounding step per roastery for dynamic batches, in green lbs.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS batch_round_lbs real NOT NULL DEFAULT 0.1;
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_batch_round_lbs_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_batch_round_lbs_check CHECK (batch_round_lbs > 0 AND batch_round_lbs <= 5);
