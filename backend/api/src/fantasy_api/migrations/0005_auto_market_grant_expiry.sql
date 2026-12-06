-- When the league's write grant lapses, as Auth reported it; NULL until the next arm, save or renew.
ALTER TABLE auto_market_leagues ADD COLUMN grant_expires_at TIMESTAMPTZ;
