const express = require('express');
const { query } = require('../config/db');
const { requireAdmin } = require('../middleware/auth');
const { normalizePeriod } = require('../services/subscriptionService');

const router = express.Router();

router.get('/admin', requireAdmin, async (req, res, next) => {
  try {
    const [summary] = await query(
      `SELECT
         (SELECT COUNT(*) FROM users) AS user_count,
         (SELECT COUNT(*) FROM products WHERE is_active = 1) AS active_product_count,
         (SELECT COUNT(*) FROM payments) AS payment_count,
         (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'COMPLETED') AS completed_amount`
    );

    const recentPayments = await query(
      `SELECT p.id,
              p.order_no,
              p.amount,
              p.currency,
              p.status,
              p.payment_kind,
              p.approved_at,
              p.service_started_at,
              p.service_expires_at,
              pr.name AS product_name,
              pr.usage_period_value,
              pr.usage_period_unit,
              u.email AS user_email,
              u.name AS user_name
         FROM payments p
         JOIN products pr ON pr.id = p.product_id
         JOIN users u ON u.id = p.user_id
        ORDER BY p.created_at DESC
        LIMIT 20`
    );

    res.render('admin', {
      title: '관리자 대시보드',
      summary,
      recentPayments
    });
  } catch (error) {
    next(error);
  }
});

router.get('/admin/product-periods', requireAdmin, async (req, res, next) => {
  try {
    const products = await query(
      `SELECT id,
              code,
              name,
              subtitle,
              monthly_price,
              currency,
              usage_period_value,
              usage_period_unit,
              is_active
         FROM products
        ORDER BY sort_order ASC, id ASC`
    );

    res.render('admin-product-periods', {
      title: '상품 이용기간 설정',
      products
    });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/product-periods', requireAdmin, async (req, res, next) => {
  try {
    const productId = Number(req.body.product_id);
    const { value, unit } = normalizePeriod(req.body.usage_period_value, req.body.usage_period_unit);

    if (!Number.isInteger(productId) || productId < 1) {
      return res.redirect('/admin/product-periods?error=invalid_product');
    }

    const result = await query(
      `UPDATE products
          SET usage_period_value = ?,
              usage_period_unit = ?
        WHERE id = ?`,
      [value, unit, productId]
    );

    if (result.affectedRows === 0) {
      return res.redirect('/admin/product-periods?error=not_found');
    }

    return res.redirect('/admin/product-periods?success=updated');
  } catch (error) {
    if (error.message && error.message.includes('이용기간')) {
      return res.redirect('/admin/product-periods?error=invalid_period');
    }
    next(error);
  }
});

module.exports = router;
