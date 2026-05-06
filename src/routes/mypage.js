const express = require('express');
const { query } = require('../config/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/mypage', requireAuth, async (req, res, next) => {
  try {
    const payments = await query(
      `SELECT p.id,
              p.order_no,
              p.payment_key,
              p.provider,
              p.method,
              p.amount,
              p.currency,
              p.status,
              p.payment_kind,
              p.requested_at,
              p.approved_at,
              p.service_started_at,
              p.service_expires_at,
              p.canceled_at,
              p.cancel_reason,
              p.total_service_days,
              p.used_days,
              p.remaining_days,
              p.refund_amount,
              p.refund_status,
              p.refunded_at,
              pr.name AS product_name,
              pr.code AS product_code,
              pr.subtitle AS product_subtitle,
              pr.sort_order AS product_sort_order,
              pr.usage_period_value,
              pr.usage_period_unit
         FROM payments p
         JOIN products pr ON pr.id = p.product_id
        WHERE p.user_id = ?
        ORDER BY p.created_at DESC`,
      [req.session.user.id]
    );

    const latestCompletedPayment = payments.find((payment) => payment.status === 'COMPLETED') || null;
    const activeSubscription = payments.find(
      (payment) => payment.status === 'COMPLETED' && payment.service_expires_at && !res.locals.isExpired(payment.service_expires_at)
    ) || null;

    res.render('mypage', {
      title: '마이페이지',
      payments,
      latestCompletedPayment,
      activeSubscription
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
