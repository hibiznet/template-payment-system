const express = require('express');
const { query } = require('../config/db');
const { requireAdmin } = require('../middleware/auth');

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
              p.approved_at,
              pr.name AS product_name,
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

module.exports = router;
