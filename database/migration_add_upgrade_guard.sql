USE template_payment_system;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS payment_kind ENUM('NEW', 'RENEWAL', 'UPGRADE') NOT NULL DEFAULT 'NEW' AFTER status;

CREATE INDEX IF NOT EXISTS idx_payments_user_status_product
  ON payments (user_id, status, product_id);

UPDATE payments
   SET payment_kind = 'NEW'
 WHERE payment_kind IS NULL;
