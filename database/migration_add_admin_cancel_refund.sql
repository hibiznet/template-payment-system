USE template_payment_db;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS canceled_at DATETIME DEFAULT NULL AFTER service_expires_at;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS cancel_reason VARCHAR(255) DEFAULT NULL AFTER canceled_at;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS canceled_by_user_id INT UNSIGNED DEFAULT NULL AFTER cancel_reason;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS total_service_days INT UNSIGNED DEFAULT NULL AFTER canceled_by_user_id;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS used_days INT UNSIGNED DEFAULT NULL AFTER total_service_days;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS remaining_days INT UNSIGNED DEFAULT NULL AFTER used_days;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS refund_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 AFTER remaining_days;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS refund_status ENUM('NONE', 'CALCULATED', 'REFUNDED') NOT NULL DEFAULT 'NONE' AFTER refund_amount;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS refunded_at DATETIME DEFAULT NULL AFTER refund_status;

CREATE INDEX IF NOT EXISTS idx_payments_cancel_status
  ON payments (status, canceled_at);

CREATE INDEX IF NOT EXISTS idx_payments_canceled_by_user_id
  ON payments (canceled_by_user_id);
