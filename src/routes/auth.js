const express = require('express');
const { query } = require('../config/db');
const { verifyPassword } = require('../services/passwordService');

const router = express.Router();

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
