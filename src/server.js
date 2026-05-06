require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const { pool } = require('./config/db');
const { attachViewLocals } = require('./middleware/auth');
const { getRefundStatusLabel } = require('./services/refundService');
const {
  formatPeriod,
  getRemainingDays,
  getRemainingLabel,
  getPaymentKindLabel,
  isExpired
} = require('./services/subscriptionService');

const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const paymentRoutes = require('./routes/payments');
const mypageRoutes = require('./routes/mypage');
const adminRoutes = require('./routes/admin');

const app = express();
const port = Number(process.env.APP_PORT || 3000);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use(
  session({
    secret: process.env.APP_SESSION_SECRET || 'local-dev-session-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 2
    }
  })
);

app.use(attachViewLocals);
app.use((req, res, next) => {
  res.locals.formatMoney = (amount, currency = 'KRW') => {
    const value = Number(amount || 0);
    if (currency === 'KRW') return `${value.toLocaleString('ko-KR')}원`;
    return `${value.toLocaleString('ko-KR')} ${currency}`;
  };
  res.locals.formatDateTime = (value) => {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '-';
    return date.toLocaleString('ko-KR', { hour12: false });
  };
  res.locals.formatDate = (value) => {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '-';
    return date.toLocaleDateString('ko-KR');
  };
  res.locals.formatPeriod = formatPeriod;
  res.locals.getRemainingDays = getRemainingDays;
  res.locals.getRemainingLabel = getRemainingLabel;
  res.locals.getPaymentKindLabel = getPaymentKindLabel;
  res.locals.getRefundStatusLabel = getRefundStatusLabel;
  res.locals.isExpired = isExpired;
  next();
});

app.get('/', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  return res.redirect('/products');
});

app.use(authRoutes);
app.use(productRoutes);
app.use(paymentRoutes);
app.use(mypageRoutes);
app.use(adminRoutes);

app.use((req, res) => {
  res.status(404).render('error', {
    title: '페이지 없음',
    message: '요청한 페이지를 찾을 수 없습니다.'
  });
});

app.use((error, req, res, next) => {
  console.error(error);

  if (req.path.startsWith('/payments/') && req.path.endsWith('/process')) {
    return res.status(500).json({
      ok: false,
      message: '결제 처리 중 오류가 발생했습니다.'
    });
  }

  return res.status(500).render('error', {
    title: '서버 오류',
    message: '요청 처리 중 오류가 발생했습니다. 서버 로그를 확인하세요.'
  });
});

async function start() {
  try {
    await pool.query('SELECT 1');
    app.listen(port, () => {
      console.log(`Template payment system running at http://localhost:${port}`);
    });
  } catch (error) {
    console.error('MariaDB connection failed. Check .env and database/schema.sql.');
    console.error(error.message);
    process.exit(1);
  }
}

start();
