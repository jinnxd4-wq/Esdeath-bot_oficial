function requireAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) return next();
  req.session.returnTo = req.originalUrl;
  return res.redirect("/login?next=" + encodeURIComponent(req.originalUrl));
}

function redirectIfAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) return res.redirect("/dashboard");
  return next();
}

module.exports = { requireAuth, redirectIfAuth };
