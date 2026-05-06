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
              p.requested_at,
              p.approved_at,
              pr.name AS product_name,
              pr.code AS product_code,
              pr.subtitle AS product_subtitle
         FROM payments p
         JOIN products pr ON pr.id = p.product_id
        WHERE p.user_id = ?
        ORDER BY p.created_at DESC`,
      [req.session.user.id]
    );

    res.render('mypage', {
      title: '마이페이지',
      payments
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
