const express = require('express');
const { query, pool } = require('../config/db');
const { requireAdmin } = require('../middleware/auth');
const { normalizePeriod, toMysqlDateTime } = require('../services/subscriptionService');
const {
  REFUND_STATUSES,
  calculateRefundSnapshot,
  isAdminCancelablePayment
} = require('../services/refundService');

const router = express.Router();

async function getPaymentDetail(paymentId, connection = null, forUpdate = false) {
  const executor = connection ? connection.execute.bind(connection) : async (sql, params) => [await query(sql, params)];
  const [rows] = await executor(
    `SELECT p.id,
            p.user_id,
            p.product_id,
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
            p.canceled_by_user_id,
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
            pr.usage_period_unit,
            u.email AS user_email,
            u.name AS user_name,
            au.email AS canceled_by_email,
            au.name AS canceled_by_name
       FROM payments p
       JOIN products pr ON pr.id = p.product_id
       JOIN users u ON u.id = p.user_id
       LEFT JOIN users au ON au.id = p.canceled_by_user_id
      WHERE p.id = ?
      LIMIT 1
      ${forUpdate ? 'FOR UPDATE' : ''}`,
    [paymentId]
  );

  return rows[0] || null;
}

router.get('/admin', requireAdmin, async (req, res, next) => {
  try {
    const [summary] = await query(
      `SELECT
         (SELECT COUNT(*) FROM users) AS user_count,
         (SELECT COUNT(*) FROM products WHERE is_active = 1) AS active_product_count,
         (SELECT COUNT(*) FROM payments) AS payment_count,
         (SELECT COUNT(*) FROM payments WHERE status = 'CANCELED' AND canceled_at IS NOT NULL) AS canceled_payment_count,
         (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'COMPLETED') AS completed_amount,
         (SELECT COALESCE(SUM(refund_amount), 0) FROM payments WHERE status = 'CANCELED' AND refund_status = 'REFUNDED') AS refunded_amount`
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
              p.canceled_at,
              p.cancel_reason,
              p.total_service_days,
              p.used_days,
              p.remaining_days,
              p.refund_amount,
              p.refund_status,
              p.refunded_at,
              pr.name AS product_name,
              pr.usage_period_value,
              pr.usage_period_unit,
              u.email AS user_email,
              u.name AS user_name
         FROM payments p
         JOIN products pr ON pr.id = p.product_id
         JOIN users u ON u.id = p.user_id
        ORDER BY p.created_at DESC
        LIMIT 30`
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

router.get('/admin/payments/:id/cancel', requireAdmin, async (req, res, next) => {
  try {
    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId < 1) {
      return res.status(400).render('error', {
        title: '잘못된 요청',
        message: '결제 ID가 올바르지 않습니다.'
      });
    }

    const payment = await getPaymentDetail(paymentId);
    if (!payment) {
      return res.status(404).render('error', {
        title: '결제 없음',
        message: '취소할 결제 정보를 찾을 수 없습니다.'
      });
    }

    if (!isAdminCancelablePayment(payment)) {
      return res.status(409).render('error', {
        title: '취소 불가',
        message: '결제 완료 상태의 건만 관리자 취소/환불 처리할 수 있습니다.'
      });
    }

    const refundPreview = calculateRefundSnapshot(payment);

    return res.render('admin-payment-cancel', {
      title: '결제 취소 및 환불 산정',
      payment,
      refundPreview
    });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/payments/:id/cancel', requireAdmin, async (req, res, next) => {
  const paymentId = Number(req.params.id);
  const connection = await pool.getConnection();

  try {
    if (!Number.isInteger(paymentId) || paymentId < 1) {
      return res.status(400).render('error', {
        title: '잘못된 요청',
        message: '결제 ID가 올바르지 않습니다.'
      });
    }

    await connection.beginTransaction();

    const payment = await getPaymentDetail(paymentId, connection, true);
    if (!payment) {
      await connection.rollback();
      return res.status(404).render('error', {
        title: '결제 없음',
        message: '취소할 결제 정보를 찾을 수 없습니다.'
      });
    }

    if (!isAdminCancelablePayment(payment)) {
      await connection.rollback();
      return res.status(409).render('error', {
        title: '취소 불가',
        message: '결제 완료 상태의 건만 관리자 취소/환불 처리할 수 있습니다.'
      });
    }

    const cancelReason = String(req.body.cancel_reason || '').trim().slice(0, 255) || '관리자 취소';
    const refundSnapshot = calculateRefundSnapshot(payment);
    const canceledAt = toMysqlDateTime(refundSnapshot.canceledAt);

    await connection.execute(
      `UPDATE payments
          SET status = 'CANCELED',
              canceled_at = ?,
              cancel_reason = ?,
              canceled_by_user_id = ?,
              total_service_days = ?,
              used_days = ?,
              remaining_days = ?,
              refund_amount = ?,
              refund_status = ?,
              refunded_at = ?
        WHERE id = ?`,
      [
        canceledAt,
        cancelReason,
        req.session.user.id,
        refundSnapshot.totalServiceDays,
        refundSnapshot.usedDays,
        refundSnapshot.remainingDays,
        refundSnapshot.refundAmount,
        REFUND_STATUSES.REFUNDED,
        canceledAt,
        payment.id
      ]
    );

    await connection.commit();
    return res.redirect('/admin?cancel=completed');
  } catch (error) {
    await connection.rollback().catch(() => {});
    next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
