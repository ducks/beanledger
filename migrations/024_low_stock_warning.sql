-- Packaging turns red when it will run out within this many weeks.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS low_stock_weeks real NOT NULL DEFAULT 2;
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_low_stock_weeks_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_low_stock_weeks_check CHECK (low_stock_weeks >= 0 AND low_stock_weeks <= 52);
