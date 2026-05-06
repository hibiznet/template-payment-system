CREATE DATABASE IF NOT EXISTS template_payment_system
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE template_payment_system;

DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  role ENUM('guest', 'admin') NOT NULL DEFAULT 'guest',
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE products (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  subtitle VARCHAR(160) NOT NULL,
  monthly_price DECIMAL(10, 2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'KRW',
  features JSON NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  usage_period_value INT UNSIGNED NOT NULL DEFAULT 15,
  usage_period_unit ENUM('DAY', 'MONTH', 'YEAR') NOT NULL DEFAULT 'DAY',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  order_no VARCHAR(64) NOT NULL UNIQUE,
  payment_key VARCHAR(96) DEFAULT NULL,
  provider VARCHAR(40) NOT NULL DEFAULT 'MOCK_GATEWAY',
  method VARCHAR(40) NOT NULL DEFAULT 'card',
  amount DECIMAL(10, 2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'KRW',
  status ENUM('READY', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELED') NOT NULL DEFAULT 'READY',
  payment_kind ENUM('NEW', 'RENEWAL', 'UPGRADE') NOT NULL DEFAULT 'NEW',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_at DATETIME DEFAULT NULL,
  service_started_at DATETIME DEFAULT NULL,
  service_expires_at DATETIME DEFAULT NULL,
  canceled_at DATETIME DEFAULT NULL,
  cancel_reason VARCHAR(255) DEFAULT NULL,
  canceled_by_user_id INT UNSIGNED DEFAULT NULL,
  total_service_days INT UNSIGNED DEFAULT NULL,
  used_days INT UNSIGNED DEFAULT NULL,
  remaining_days INT UNSIGNED DEFAULT NULL,
  refund_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  refund_status ENUM('NONE', 'CALCULATED', 'REFUNDED') NOT NULL DEFAULT 'NONE',
  refunded_at DATETIME DEFAULT NULL,
  raw_response JSON DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_payments_user_id (user_id),
  KEY idx_payments_product_id (product_id),
  KEY idx_payments_user_status_expiry (user_id, status, service_expires_at),
  KEY idx_payments_user_status_product (user_id, status, product_id),
  KEY idx_payments_cancel_status (status, canceled_at),
  KEY idx_payments_canceled_by_user_id (canceled_by_user_id),
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_payments_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_payments_canceled_by_user FOREIGN KEY (canceled_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO users (email, name, role, password_hash) VALUES
('guest@example.com', '게스트 회원', 'guest', 'guest-salt-2026:e4237233ef3e54a5e2c7704a284597265472634403c8799dbd43fb43ff262ed0fda0416933a9c24c7de8510c596d742883ca9c7f2ca7a972ddfadd543015d9f1'),
('admin@example.com', '관리자', 'admin', 'admin-salt-2026:794acdcfe28abff226ea048300141bb1b014682716450c9f19451ad62c279fae54347d8cdb523530bbc58548315d2d3461332b8ab603eb27f8279b14a6571e13');

INSERT INTO products
  (code, name, subtitle, monthly_price, currency, features, sort_order, usage_period_value, usage_period_unit)
VALUES
('basic', 'Basic', '개인 또는 테스트 프로젝트용 기본 SaaS 플랜', 9900, 'KRW', JSON_ARRAY('월 1개 워크스페이스', '기본 결제 내역 조회', '이메일 지원'), 1, 15, 'DAY'),
('pro', 'Pro', '소규모 팀이 바로 사용할 수 있는 표준 플랜', 29000, 'KRW', JSON_ARRAY('월 5개 워크스페이스', '우선 지원', '팀 멤버 관리', '결제/구독 이력'), 2, 6, 'MONTH'),
('enterprise', 'Enterprise', '조직 단위 도입을 위한 확장형 플랜', 99000, 'KRW', JSON_ARRAY('무제한 워크스페이스', '전담 지원', '관리자 대시보드', '맞춤 계약/세금계산서'), 3, 1, 'YEAR');
