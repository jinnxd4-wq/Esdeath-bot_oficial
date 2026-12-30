/**
 * Middleware de autenticación del panel.
 *
 * requireAuth: protege rutas del panel.
 *  - Rutas /api/* → 401 JSON (para consumidores de API).
 *  - Páginas HTML → redirige a /login conservando el destino (?next=).
 */
function requireAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated() && req.user) return next();

  if (req.path.startsWith("/api/")) {
    return res.status(401).json({ ok: false, error: "No autenticado" });
  }

  const dest = req.originalUrl && req.originalUrl !== "/login" ? req.originalUrl : "/dashboard";
  return res.redirect(`/login?next=${encodeURIComponent(dest)}`);
}

/** Solo para usuarios ya autenticados (p. ej. volver a /login estando dentro). */
function redirectIfAuth(redirect = "/dashboard") {
  return (req, res, next) => {
    if (req.isAuthenticated && req.isAuthenticated() && req.user) return res.redirect(redirect);
    next();
  };
}

module.exports = { requireAuth, redirectIfAuth };
