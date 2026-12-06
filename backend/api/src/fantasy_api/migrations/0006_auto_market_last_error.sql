-- Why the league's last pass did not succeed (step, error category, HTTP status); NULL after one does.
ALTER TABLE auto_market_leagues ADD COLUMN last_error TEXT;
ALTER TABLE auto_market_leagues ADD COLUMN last_error_at TIMESTAMPTZ;
