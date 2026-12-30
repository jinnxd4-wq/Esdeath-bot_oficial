/**
 * lib/premium.js (v2.6.20)
 * Lógica pura del sistema de premiums (sin red, sin disco, sin estado).
 *
 * El premium pertenece al SUB-BOT (su número), no al usuario: quien usa un
 * sub-bot premium recibe los beneficios de economía/gacha (ver
 * economy.PREMIUM y gacha.PREMIUM_ROLL). Estas funciones solo calculan
 * fechas y textos; el estado vive en main.js (subBots en memoria + db.js).
 *
 * Regla de renovación (v2.6.20): !prem REINICIA el vencimiento desde hoy
 * (así estaba y así se queda); !renewprem SUMA días al vencimiento actual
 * para no perder los días que ya tenía pagados.
 */

const DAY = 24 * 60 * 60 * 1000;

/**
 * Calcula el nuevo vencimiento al renovar.
 * info: { premium, premiumExpiresAt } (como devuelve getSubBotPremiumInfo).
 * days: días a sumar (1..365, se ajusta si viene fuera de rango).
 * now: instante de referencia (por defecto Date.now()).
 * Devuelve { permanent, expiresAt, base, previousExpiresAt }:
 *  - permanent: el sub-bot ya es permanente, no hay nada que renovar.
 *  - base "expiry": tenía premium activo → se suma sobre su vencimiento.
 *  - base "now": no tenía premium (o ya venció) → se cuenta desde hoy.
 */
function computeRenewedExpiry(info, days, now = Date.now()) {
  const d = Math.max(1, Math.min(365, Math.floor(Number(days) || 0) || 1));
  const exp = Number(info?.premiumExpiresAt) || 0;
  if (info?.premium && !exp) {
    return { permanent: true, expiresAt: null, base: "permanent", previousExpiresAt: null };
  }
  if (info?.premium && exp > now) {
    return { permanent: false, expiresAt: exp + d * DAY, base: "expiry", previousExpiresAt: exp };
  }
  return { permanent: false, expiresAt: now + d * DAY, base: "now", previousExpiresAt: exp > 0 ? exp : null };
}

/**
 * Texto corto de lo que queda de premium.
 * null/sin fecha → "permanente" · fecha pasada → "expirado" ·
 * en curso → "Xd Xh" (o "Xh" si queda menos de un día).
 */
function formatDaysLeft(expiresAt, now = Date.now()) {
  if (!expiresAt) return "permanente";
  const left = Number(expiresAt) - now;
  if (left <= 0) return "expirado";
  const d = Math.floor(left / DAY);
  const h = Math.floor((left % DAY) / 3600000);
  if (d <= 0) return `${h}h`;
  return `${d}d ${h}h`;
}

module.exports = { DAY, computeRenewedExpiry, formatDaysLeft };
