const crypto = require('crypto');
const express = require('express');
const { query, pool } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { approvePayment } = require('../services/mockPaymentService');

const router = express.Router();

function createOrderNo() {
  const time = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  return `ORDER-${time}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function getOwnedPayment(paymentId, user) {
  const rows = await query(
    `SELECT p.*, pr.name AS product_name, pr.code AS product_code, pr.subtitle AS product_subtitle
       FROM payments p
       JOIN products pr ON pr.id = p.product_id
      WHERE p.id = ?
        AND (? = 'admin' OR p.user_id = ?)
      LIMIT 1`,
    [paymentId, user.role, user.id]
  );
  return rows[0];
}

router.post('/payments/create', requireAuth, async (req, res, next) => {
  const connection = await pool.getConnection();

  try {
    const productId = Number(req.body.product_id);
    if (!Number.isInteger(productId)) {
      return res.status(400).render('error', {
        title: '잘못된 요청',
        message: '선택한 상품 정보가 올바르지 않습니다.'
      });
    }

    await connection.beginTransaction();

    const [products] = await connection.execute(
      `SELECT id, monthly_price, currency
         FROM products
        WHERE id = ? AND is_active = 1
        LIMIT 1`,
      [productId]
    );

    const product = products[0];
    if (!product) {
      await connection.rollback();
      return res.status(404).render('error', {
        title: '상품 없음',
        message: '결제 가능한 상품을 찾을 수 없습니다.'
      });
    }

    const orderNo = createOrderNo();
    const [result] = await connection.execute(
      `INSERT INTO payments
        (user_id, product_id, order_no, amount, currency, status, method)
       VALUES (?, ?, ?, ?, ?, 'READY', 'card')`,
      [req.session.user.id, product.id, orderNo, product.monthly_price, product.currency]
    );

    await connection.commit();
    return res.redirect(`/payments/${result.insertId}/progress`);
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.get('/payments/:id/progress', requireAuth, async (req, res, next) => {
  try {
    const payment = await getOwnedPayment(Number(req.params.id), req.session.user);

    if (!payment) {
      return res.status(404).render('error', {
        title: '결제 없음',
        message: '결제 요청 정보를 찾을 수 없습니다.'
      });
    }

    res.render('payment-progress', {
      title: '결제 진행',
      payment
    });
  } catch (error) {
    next(error);
  }
});

router.post('/payments/:id/process', requireAuth, async (req, res, next) => {
  const connection = await pool.getConnection();

  try {
    const paymentId = Number(req.params.id);
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `SELECT p.*, pr.name AS product_name
         FROM payments p
         JOIN products pr ON pr.id = p.product_id
        WHERE p.id = ?
          AND (? = 'admin' OR p.user_id = ?)
        FOR UPDATE`,
      [paymentId, req.session.user.role, req.session.user.id]
    );

    const payment = rows[0];
    if (!payment) {
      await connection.rollback();
      return res.status(404).json({ ok: false, message: '결제 요청을 찾을 수 없습니다.' });
    }

    if (payment.status === 'COMPLETED') {
      await connection.commit();
      return res.json({ ok: true, status: 'COMPLETED', message: '이미 승인된 결제입니다.' });
    }

    if (!['READY', 'PROCESSING'].includes(payment.status)) {
      await connection.rollback();
      return res.status(409).json({ ok: false, message: `현재 상태에서는 처리할 수 없습니다. status=${payment.status}` });
    }

    await connection.execute(
      `UPDATE payments
          SET status = 'PROCESSING'
        WHERE id = ?`,
      [payment.id]
    );

    await connection.commit();

    const gatewayResponse = await approvePayment({
      orderNo: payment.order_no,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.method
    });

    await query(
      `UPDATE payments
          SET status = 'COMPLETED',
              payment_key = ?,
              provider = ?,
              approved_at = NOW(),
              raw_response = ?
        WHERE id = ?`,
      [
        gatewayResponse.paymentKey,
        gatewayResponse.provider,
        JSON.stringify(gatewayResponse),
        payment.id
      ]
    );

    return res.json({
      ok: true,
      status: 'COMPLETED',
      redirectUrl: '/mypage?payment=completed',
      message: gatewayResponse.message
    });
  } catch (error) {
    await connection.rollback().catch(() => {});
    next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
