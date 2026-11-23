ALTER TABLE sessions ADD COLUMN network_verified INTEGER NOT NULL DEFAULT 0 CHECK (network_verified IN (0, 1));
ALTER TABLE crashout_oidc_transactions ADD COLUMN browser_challenge TEXT;
