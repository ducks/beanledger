-- Intentional nearby weights are acknowledged without changing catalog/history.
CREATE TABLE catalog_weight_reviews (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  signature TEXT NOT NULL,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, fingerprint)
);
