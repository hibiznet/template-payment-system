const express = require('express');
const { query } = require('../config/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/products', requireAuth, async (req, res, next) => {
  try {
    const products = await query(
      `SELECT id, code, name, subtitle, monthly_price, currency, features
         FROM products
        WHERE is_active = 1
        ORDER BY sort_order ASC, id ASC`
    );

    const normalizedProducts = products.map((product) => ({
      ...product,
      features: typeof product.features === 'string' ? JSON.parse(product.features) : product.features
    }));

    res.render('products', {
      title: 'SaaS 플랜 선택',
      products: normalizedProducts
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
