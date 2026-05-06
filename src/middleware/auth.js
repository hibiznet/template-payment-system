function requireAuth(req, res, next) {
  if (!req.session.user) {
    return res.redirect('/login?error=login_required');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user) {
    return res.redirect('/login?error=login_required');
  }

  if (req.session.user.role !== 'admin') {
    return res.status(403).render('error', {
      title: '접근 권한 없음',
      message: '관리자만 접근할 수 있는 화면입니다.'
    });
  }

  next();
}

function attachViewLocals(req, res, next) {
  res.locals.currentUser = req.session.user || null;
  res.locals.path = req.path;
  res.locals.query = req.query || {};
  res.locals.subscriptionNotice = req.session.subscriptionNotice || null;

  if (req.session.subscriptionNotice) {
    delete req.session.subscriptionNotice;
  }

  next();
}

module.exports = {
  requireAuth,
  requireAdmin,
  attachViewLocals
};
