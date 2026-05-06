const express = require('express');
const { query } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { evaluateProductPurchase } = require('../services/subscriptionService');

const router = express.Router();

async function getSubscriptionContext(userId) {
  const rows = await query(
    `SELECT p.id,
            p.order_no,
            p.status,
            p.approved_at,
            p.service_started_at,
            p.service_expires_at,
            pr.id AS product_id,
            pr.code AS product_code,
            pr.name AS product_name,
            pr.subtitle AS product_subtitle,
            pr.sort_order AS product_sort_order,
            pr.usage_period_value,
            pr.usage_period_unit
       FROM payments p
       JOIN products pr ON pr.id = p.product_id
      WHERE p.user_id = ?
        AND p.status = 'COMPLETED'
      ORDER BY COALESCE(p.service_expires_at, p.approved_at) DESC, p.id DESC
      LIMIT 1`,
    [userId]
  );

  const latestCompletedPayment = rows[0] || null;

  const activeRows = await query(
    `SELECT p.id,
            p.order_no,
            p.status,
            p.approved_at,
            p.service_started_at,
            p.service_expires_at,
            pr.id AS product_id,
            pr.code AS product_code,
            pr.name AS product_name,
            pr.subtitle AS product_subtitle,
            pr.sort_order AS product_sort_order,
            pr.usage_period_value,
            pr.usage_period_unit
       FROM payments p
       JOIN products pr ON pr.id = p.product_id
      WHERE p.user_id = ?
        AND p.status = 'COMPLETED'
        AND p.service_expires_at IS NOT NULL
        AND p.service_expires_at > NOW()
      ORDER BY pr.sort_order DESC, p.service_expires_at DESC, p.id DESC
      LIMIT 1`,
    [userId]
  );

  return {
    latestCompletedPayment,
    activeSubscription: activeRows[0] || null
  };
}

router.get('/products', requireAuth, async (req, res, next) => {
  try {
    const products = await query(
      `SELECT id,
              code,
              name,
              subtitle,
              monthly_price,
              currency,
              features,
              sort_order,
              usage_period_value,
              usage_period_unit
         FROM products
        WHERE is_active = 1
        ORDER BY sort_order ASC, id ASC`
    );

    const { activeSubscription, latestCompletedPayment } = await getSubscriptionContext(req.session.user.id);

    const normalizedProducts = products.map((product) => {
      const normalizedProduct = {
        ...product,
        features: typeof product.features === 'string' ? JSON.parse(product.features) : product.features
      };

      return {
        ...normalizedProduct,
        purchase: evaluateProductPurchase(normalizedProduct, activeSubscription, latestCompletedPayment)
      };
    });

    res.render('products', {
      title: 'SaaS 플랜 선택',
      products: normalizedProducts,
      activeSubscription,
      latestCompletedPayment
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
