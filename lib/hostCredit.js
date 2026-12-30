/**
 * lib/hostCredit.js · v2.6.197
 * Crédito de ByteNode + enlace de referido (petición de Jake aprobada
 * por Jinn): el enlace va en sitios puntuales de toda la flota
 * (menú, !host, aviso de sub-bot vinculado, !info), nunca en envíos
 * periódicos ni en cada respuesta.
 * Apagado: variable del panel HOST_CREDIT=off apaga crédito y enlace;
 * HOST_REFERRAL_URL=off apaga solo el enlace. Sin tocar el panel,
 * config.js trae ambos puestos.
 */
const DEFAULT_REFERRAL_URL = "https://bytenode.cloud/ref/ESDEATH";
const REFERRAL_CODE = "ESDEATH";
const OFF_RE = /^(off|no|false|0)$/i;

function hostCredit(env = process.env) {
  const raw = String(env.HOST_CREDIT || "").replace(/\s+/g, " ").trim();
  if (OFF_RE.test(raw)) return "";
  return raw.slice(0, 60);
}
function hostReferralUrl(env = process.env) {
  if (!hostCredit(env)) return "";
  const raw = String(env.HOST_REFERRAL_URL || "").trim();
  if (OFF_RE.test(raw)) return "";
  const url = raw || DEFAULT_REFERRAL_URL;
  return /^https?:\/\/\S+$/i.test(url) ? url.slice(0, 200) : "";
}
/** Línea discreta para avisos puntuales; "" si está apagado. */
function hostReferralLine(env = process.env) {
  const url = hostReferralUrl(env);
  return url ? `⚡ Powered by ByteNode Hosting · ${url}` : "";
}
/** Texto completo de !host. */
function hostCommandText(env = process.env) {
  const credit = hostCredit(env);
  const url = hostReferralUrl(env);
  if (!credit && !url) return "⚡ Este bot corre en un servidor propio.";
  let out = `⚡ *${credit || "Powered by ByteNode Hosting"}*\n` +
    `Esdeath y todos sus sub-bots viven en ByteNode Hosting.`;
  if (url) out += `\n\n🔗 Consigue tu servidor aquí:\n${url}\n🎟️ Código: *${REFERRAL_CODE}*`;
  return out;
}
module.exports = { DEFAULT_REFERRAL_URL, REFERRAL_CODE, hostCredit, hostReferralUrl, hostReferralLine, hostCommandText };
