const express = require('express');
const { query } = require('../config/db');
const { verifyPassword } = require('../services/passwordService');
const { isExpired } = require('../services/subscriptionService');

const router = express.Router();

async function getLatestCompletedPayment(userId) {
  const rows = await query(
    `SELECT p.id,
            p.order_no,
            p.service_started_at,
            p.service_expires_at,
            p.approved_at,
            pr.name AS product_name,
            pr.code AS product_code
       FROM payments p
       JOIN products pr ON pr.id = p.product_id
      WHERE p.user_id = ?
        AND p.status = 'COMPLETED'
      ORDER BY COALESCE(p.service_expires_at, p.approved_at) DESC, p.id DESC
      LIMIT 1`,
    [userId]
  );

  return rows[0];
}

router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/products');
  return res.render('login', {
    title: '로그인'
  });
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const users = await query(
      'SELECT id, email, name, role, password_hash FROM users WHERE email = ? LIMIT 1',
      [email]
    );

    const user = users[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.redirect('/login?error=invalid_credentials');
    }

    req.session.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    };

    const latestPayment = await getLatestCompletedPayment(user.id);
    if (latestPayment && isExpired(latestPayment.service_expires_at)) {
      req.session.subscriptionNotice = {
        type: 'expired',
        productName: latestPayment.product_name,
        productCode: latestPayment.product_code,
        orderNo: latestPayment.order_no,
        expiredAt: latestPayment.service_expires_at
      };
    }

    return res.redirect('/products');
  } catch (error) {
    next(error);
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.redirect('/login?success=logout');
  });
});

module.exports = router;
