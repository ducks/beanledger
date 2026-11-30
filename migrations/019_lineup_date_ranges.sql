-- cycle_start remains the stable lineup key; revisions may change its date range.
ALTER TABLE bundle_revisions ADD COLUMN date_from date, ADD COLUMN date_to date;
UPDATE bundle_revisions SET date_from=cycle_start,
  date_to=CASE WHEN extract(day FROM cycle_start)=1 THEN cycle_start+13
    ELSE (date_trunc('month',cycle_start)+interval '1 month - 1 day')::date END
WHERE cycle_start IS NOT NULL;
ALTER TABLE bundle_revisions ADD CONSTRAINT bundle_revision_dates CHECK (
  (cycle_start IS NULL AND date_from IS NULL AND date_to IS NULL) OR
  (cycle_start IS NOT NULL AND date_from IS NOT NULL AND date_to IS NOT NULL AND date_from<=date_to));
