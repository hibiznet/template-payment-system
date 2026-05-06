USE template_payment_system;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS usage_period_value INT UNSIGNED NOT NULL DEFAULT 15 AFTER is_active,
  ADD COLUMN IF NOT EXISTS usage_period_unit ENUM('DAY', 'MONTH', 'YEAR') NOT NULL DEFAULT 'DAY' AFTER usage_period_value;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS payment_kind ENUM('NEW', 'RENEWAL', 'UPGRADE') NOT NULL DEFAULT 'NEW' AFTER status,
  ADD COLUMN IF NOT EXISTS service_started_at DATETIME DEFAULT NULL AFTER approved_at,
  ADD COLUMN IF NOT EXISTS service_expires_at DATETIME DEFAULT NULL AFTER service_started_at;

UPDATE products SET usage_period_value = 15, usage_period_unit = 'DAY' WHERE code = 'basic';
UPDATE products SET usage_period_value = 6, usage_period_unit = 'MONTH' WHERE code = 'pro';
UPDATE products SET usage_period_value = 1, usage_period_unit = 'YEAR' WHERE code = 'enterprise';

UPDATE payments p
JOIN products pr ON pr.id = p.product_id
   SET p.service_started_at = COALESCE(p.service_started_at, p.approved_at),
       p.service_expires_at = CASE
         WHEN pr.usage_period_unit = 'DAY' THEN DATE_ADD(COALESCE(p.approved_at, NOW()), INTERVAL pr.usage_period_value DAY)
         WHEN pr.usage_period_unit = 'MONTH' THEN DATE_ADD(COALESCE(p.approved_at, NOW()), INTERVAL pr.usage_period_value MONTH)
         WHEN pr.usage_period_unit = 'YEAR' THEN DATE_ADD(COALESCE(p.approved_at, NOW()), INTERVAL pr.usage_period_value YEAR)
         ELSE DATE_ADD(COALESCE(p.approved_at, NOW()), INTERVAL 15 DAY)
       END
 WHERE p.status = 'COMPLETED'
   AND p.service_expires_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_payments_user_status_expiry
  ON payments (user_id, status, service_expires_at);

CREATE INDEX IF NOT EXISTS idx_payments_user_status_product
  ON payments (user_id, status, product_id);
