const crypto = require('crypto');
const express = require('express');
const { query, pool } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { approvePayment } = require('../services/mockPaymentService');
const {
  PAYMENT_KINDS,
  calculateExpiryDate,
  toMysqlDateTime,
  evaluateProductPurchase,
  resolvePaymentKind
} = require('../services/subscriptionService');

const router = express.Router();

function createOrderNo() {
  const time = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  return `ORDER-${time}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function getOwnedPayment(paymentId, user) {
  const rows = await query(
    `SELECT p.*,
            pr.name AS product_name,
            pr.code AS product_code,
            pr.subtitle AS product_subtitle,
            pr.sort_order AS product_sort_order,
            pr.usage_period_value,
            pr.usage_period_unit
       FROM payments p
       JOIN products pr ON pr.id = p.product_id
      WHERE p.id = ?
        AND (? = 'admin' OR p.user_id = ?)
      LIMIT 1`,
    [paymentId, user.role, user.id]
  );
  return rows[0];
}

async function getActiveSubscriptionForUpdate(connection, userId, excludePaymentId = null) {
  const params = [userId];
  let excludeClause = '';

  if (excludePaymentId) {
    excludeClause = 'AND p.id <> ?';
    params.push(excludePaymentId);
  }

  const [rows] = await connection.execute(
    `SELECT p.id,
            p.order_no,
            p.status,
            p.service_started_at,
            p.service_expires_at,
            pr.id AS product_id,
            pr.code AS product_code,
            pr.name AS product_name,
            pr.sort_order AS product_sort_order
       FROM payments p
       JOIN products pr ON pr.id = p.product_id
      WHERE p.user_id = ?
        AND p.status = 'COMPLETED'
        AND p.service_expires_at IS NOT NULL
        AND p.service_expires_at > NOW()
        ${excludeClause}
      ORDER BY pr.sort_order DESC, p.service_expires_at DESC, p.id DESC
      LIMIT 1
        FOR UPDATE`,
    params
  );

  return rows[0] || null;
}

async function getLatestCompletedPayment(connection, userId) {
  const [rows] = await connection.execute(
    `SELECT p.id,
            p.order_no,
            p.status,
            p.service_started_at,
            p.service_expires_at,
            pr.id AS product_id,
            pr.code AS product_code,
            pr.name AS product_name,
            pr.sort_order AS product_sort_order
       FROM payments p
       JOIN products pr ON pr.id = p.product_id
      WHERE p.user_id = ?
        AND p.status = 'COMPLETED'
      ORDER BY COALESCE(p.service_expires_at, p.approved_at) DESC, p.id DESC
      LIMIT 1`,
    [userId]
  );

  return rows[0] || null;
}

router.post('/payments/create', requireAuth, async (req, res, next) => {
  const connection = await pool.getConnection();

  try {
    const productId = Number(req.body.product_id);
    if (!Number.isInteger(productId) || productId < 1) {
      return res.status(400).render('error', {
        title: '잘못된 요청',
        message: '선택한 상품 정보가 올바르지 않습니다.'
      });
    }

    await connection.beginTransaction();

    const [products] = await connection.execute(
      `SELECT id,
              code,
              name,
              sort_order,
              monthly_price,
              currency,
              usage_period_value,
              usage_period_unit
         FROM products
        WHERE id = ? AND is_active = 1
        LIMIT 1
          FOR UPDATE`,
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

    const activeSubscription = await getActiveSubscriptionForUpdate(connection, req.session.user.id);
    const latestCompletedPayment = await getLatestCompletedPayment(connection, req.session.user.id);
    const purchase = evaluateProductPurchase(product, activeSubscription, latestCompletedPayment);

    if (!purchase.canPurchase) {
      await connection.rollback();
      return res.status(409).render('error', {
        title: '결제 불가',
        message: purchase.reason || '현재 이용 중인 상품이 있어 결제를 진행할 수 없습니다.'
      });
    }

    const [pendingPayments] = await connection.execute(
      `SELECT id, status
         FROM payments
        WHERE user_id = ?
          AND product_id = ?
          AND status IN ('READY', 'PROCESSING')
        ORDER BY id DESC
        LIMIT 1
          FOR UPDATE`,
      [req.session.user.id, product.id]
    );

    if (pendingPayments[0]) {
      await connection.rollback();
      return res.redirect(`/payments/${pendingPayments[0].id}/progress`);
    }

    const orderNo = createOrderNo();
    const paymentKind = purchase.kind || resolvePaymentKind(product, activeSubscription, latestCompletedPayment);
    const [result] = await connection.execute(
      `INSERT INTO payments
        (user_id, product_id, order_no, amount, currency, status, method, payment_kind)
       VALUES (?, ?, ?, ?, ?, 'READY', 'card', ?)`,
      [req.session.user.id, product.id, orderNo, product.monthly_price, product.currency, paymentKind]
    );

    await connection.commit();
    return res.redirect(`/payments/${result.insertId}/progress`);
  } catch (error) {
    await connection.rollback().catch(() => {});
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
  const paymentId = Number(req.params.id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `SELECT p.*,
              pr.name AS product_name,
              pr.code AS product_code,
              pr.sort_order AS product_sort_order,
              pr.usage_period_value,
              pr.usage_period_unit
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
      return res.json({ ok: true, status: 'COMPLETED', redirectUrl: '/mypage?payment=completed', message: '이미 승인된 결제입니다.' });
    }

    if (!['READY', 'PROCESSING'].includes(payment.status)) {
      await connection.rollback();
      return res.status(409).json({ ok: false, message: `현재 상태에서는 처리할 수 없습니다. status=${payment.status}` });
    }

    const activeSubscription = await getActiveSubscriptionForUpdate(connection, payment.user_id, payment.id);
    if (activeSubscription && Number(payment.product_sort_order) <= Number(activeSubscription.product_sort_order)) {
      await connection.execute(
        `UPDATE payments
            SET status = 'CANCELED',
                raw_response = JSON_OBJECT('reason', 'ACTIVE_SUBSCRIPTION_BLOCKED', 'activeProduct', ?)
          WHERE id = ?`,
        [activeSubscription.product_name, payment.id]
      );
      await connection.commit();
      return res.status(409).json({
        ok: false,
        status: 'CANCELED',
        message: `${activeSubscription.product_name} 상품이 아직 이용 중입니다. 동일/하위 상품은 만료 후 재결제할 수 있습니다.`
      });
    }

    const nextPaymentKind = activeSubscription ? PAYMENT_KINDS.UPGRADE : payment.payment_kind;
    await connection.execute(
      `UPDATE payments
          SET status = 'PROCESSING',
              payment_kind = ?
        WHERE id = ?`,
      [nextPaymentKind, payment.id]
    );

    await connection.commit();

    const gatewayResponse = await approvePayment({
      orderNo: payment.order_no,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.method
    });

    const approvedAt = new Date();
    const expiresAt = calculateExpiryDate(
      approvedAt,
      payment.usage_period_value,
      payment.usage_period_unit
    );

    const finalizeConnection = await pool.getConnection();
    try {
      await finalizeConnection.beginTransaction();

      const [currentRows] = await finalizeConnection.execute(
        `SELECT p.*,
                pr.sort_order AS product_sort_order,
                pr.usage_period_value,
                pr.usage_period_unit
           FROM payments p
           JOIN products pr ON pr.id = p.product_id
          WHERE p.id = ?
            AND (? = 'admin' OR p.user_id = ?)
          FOR UPDATE`,
        [payment.id, req.session.user.role, req.session.user.id]
      );

      const currentPayment = currentRows[0];
      if (!currentPayment) {
        await finalizeConnection.rollback();
        return res.status(404).json({ ok: false, message: '결제 요청을 찾을 수 없습니다.' });
      }

      if (currentPayment.status === 'COMPLETED') {
        await finalizeConnection.commit();
        return res.json({ ok: true, status: 'COMPLETED', redirectUrl: '/mypage?payment=completed', message: '이미 승인된 결제입니다.' });
      }

      const latestActiveSubscription = await getActiveSubscriptionForUpdate(finalizeConnection, currentPayment.user_id, currentPayment.id);
      if (latestActiveSubscription && Number(currentPayment.product_sort_order) <= Number(latestActiveSubscription.product_sort_order)) {
        await finalizeConnection.execute(
          `UPDATE payments
              SET status = 'CANCELED',
                  raw_response = JSON_OBJECT('reason', 'ACTIVE_SUBSCRIPTION_BLOCKED_AFTER_GATEWAY', 'activeProduct', ?)
            WHERE id = ?`,
          [latestActiveSubscription.product_name, currentPayment.id]
        );
        await finalizeConnection.commit();
        return res.status(409).json({
          ok: false,
          status: 'CANCELED',
          message: `${latestActiveSubscription.product_name} 상품이 이미 활성화되어 이 결제를 완료할 수 없습니다.`
        });
      }

      await finalizeConnection.execute(
        `UPDATE payments
            SET status = 'COMPLETED',
                payment_key = ?,
                provider = ?,
                approved_at = ?,
                service_started_at = ?,
                service_expires_at = ?,
                payment_kind = ?,
                raw_response = ?
          WHERE id = ?`,
        [
          gatewayResponse.paymentKey,
          gatewayResponse.provider,
          toMysqlDateTime(approvedAt),
          toMysqlDateTime(approvedAt),
          toMysqlDateTime(expiresAt),
          latestActiveSubscription ? PAYMENT_KINDS.UPGRADE : currentPayment.payment_kind,
          JSON.stringify({
            ...gatewayResponse,
            paymentKind: latestActiveSubscription ? PAYMENT_KINDS.UPGRADE : currentPayment.payment_kind,
            usagePeriodValue: currentPayment.usage_period_value,
            usagePeriodUnit: currentPayment.usage_period_unit,
            serviceStartedAt: toMysqlDateTime(approvedAt),
            serviceExpiresAt: toMysqlDateTime(expiresAt)
          }),
          currentPayment.id
        ]
      );

      await finalizeConnection.commit();
    } catch (error) {
      await finalizeConnection.rollback().catch(() => {});
      throw error;
    } finally {
      finalizeConnection.release();
    }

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
