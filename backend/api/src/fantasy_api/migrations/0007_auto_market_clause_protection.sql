-- Rules tied to the end of a release-clause protection, and raises of your own clauses.
ALTER TABLE auto_market_rules
    DROP CONSTRAINT IF EXISTS auto_market_rules_side_check,
    DROP CONSTRAINT IF EXISTS auto_market_rules_trigger_kind_check,
    DROP CONSTRAINT IF EXISTS auto_market_rules_trigger_bps_check;
ALTER TABLE auto_market_rules
    ADD CONSTRAINT auto_market_rules_side_check CHECK (side IN ('sell','buy','raise')),
    ADD CONSTRAINT auto_market_rules_trigger_kind_check
        CHECK (trigger_kind IN ('relative','absolute','none','unlock')),
    ADD CONSTRAINT auto_market_rules_trigger_bps_check CHECK (trigger_bps >= 0),
    ADD COLUMN hours_before INTEGER CHECK (hours_before > 0);
ALTER TABLE auto_market_executions
    DROP CONSTRAINT IF EXISTS auto_market_executions_action_check;
ALTER TABLE auto_market_executions
    ADD CONSTRAINT auto_market_executions_action_check
        CHECK (action IN
            ('list','accept_offer','bid','pay_clause','raise_clause','expire','skip'));
