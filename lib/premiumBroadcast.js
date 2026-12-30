/**
 * lib/premiumBroadcast.js (v2.6.54)
 * Lógica pura del broadcast a los dueños de los sub-bots (!avisarprem /
 * !avisarsub): resolver a quiénes les llega el mensaje y resumir el
 * resultado. Sin red, sin disco, sin estado: main.js le pasa los datos
 * (números, dueños, premium) y esta librería solo calcula.
 *
 * El dueño de un sub-bot es quien pidió el !code: su JID queda en
 * ownerChatId (memoria) y linkedOwner (disco). Si ese JID no sirve como
 * PV (es un grupo @g.us, un @lid o no existe), se cae al número del
 * propio sub-bot: el sub corre en la cuenta de WhatsApp del dueño, así
 * que mandarle a su número ES mandarle a su PV.
 */

function bare(id) {
  return String(id || "").replace(/\D/g, "");
}

function jidToBare(jid) {
  return bare(String(jid || "").split("@")[0].split(":")[0]);
}

/**
 * Resuelve los destinatarios del broadcast.
 * opts:
 *  - subNums: números de sub-bot conocidos (memoria + disco).
 *  - ownerOf(num): JID donde se pidió el !code (ownerChatId) o null.
 *  - linkedOwnerOf(num): JID persistido (linkedOwner) o null.
 *  - isPremium(num): true si el sub es premium.
 *  - mainNum: número del bot principal (se excluye).
 *  - premiumOnly: true → solo premium; false → solo normales;
 *    undefined → todos.
 * Devuelve { list: [{ subNum, ownerNum, ownerJid }], noPv: [{ subNum }] }.
 * Un dueño con varios subs recibe UN solo mensaje (deduplicado por
 * número de dueño). Los subs sin número usable van a noPv.
 */
function resolveBroadcastTargets(opts = {}) {
  const { subNums = [], ownerOf, linkedOwnerOf, isPremium, mainNum, premiumOnly } = opts;
  const mainBare = bare(mainNum);
  const seen = new Set();
  const list = [];
  const noPv = [];
  for (const raw of subNums) {
    const subNum = bare(raw);
    if (!subNum || subNum.length < 7) {
      if (raw !== undefined && raw !== null && String(raw).trim() !== "") noPv.push({ subNum: String(raw) });
      continue;
    }
    if (mainBare && subNum === mainBare) continue; // el principal no se avisa a sí mismo
    const prem = Boolean(isPremium?.(subNum));
    if (premiumOnly !== undefined && prem !== premiumOnly) continue;
    // PV del dueño: ownerChatId/linkedOwner si es un JID personal.
    let ownerJid = null;
    for (const cand of [ownerOf?.(subNum), linkedOwnerOf?.(subNum)]) {
      if (!cand) continue;
      const s = String(cand);
      if (s.endsWith("@s.whatsapp.net")) { ownerJid = s; break; }
      if (s.endsWith("@g.us") || s.endsWith("@lid")) continue; // grupo o lid: no sirve como PV
      const n = bare(s);
      if (n.length >= 7) { ownerJid = `${n}@s.whatsapp.net`; break; }
    }
    if (!ownerJid) ownerJid = `${subNum}@s.whatsapp.net`; // el sub ES el WhatsApp del dueño
    const ownerNum = jidToBare(ownerJid);
    if (seen.has(ownerNum)) continue;
    seen.add(ownerNum);
    list.push({ subNum, ownerNum, ownerJid });
  }
  return { list, noPv };
}

/**
 * Clasifica el error de un envío a un dueño.
 * "no está en WhatsApp" → el número no tiene WhatsApp (no reintentable).
 * El resto → "error de envío: <motivo>".
 */
function classifySendError(err) {
  const m = String(err?.message || err || "");
  if (/not.*whatsapp|not registered|not a whatsapp|no.*whatsapp/i.test(m)) return "no está en WhatsApp";
  return `error de envío: ${m.slice(0, 80) || "desconocido"}`;
}

/**
 * Resumen final del broadcast para el chat de Jinn.
 * results: [{ ownerNum, ok, reason? }] (en el orden de envío).
 * noPv: [{ subNum }] sin PV conocido.
 */
function formatBroadcastSummary({ premiumOnly, results = [], noPv = [] } = {}) {
  const sent = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const label = premiumOnly ? "premium 🔥" : "normales";
  let out = `📢 *Aviso a subs ${label}*\n\n▸ Enviado a *${sent}/${results.length}* dueños.`;
  if (failed.length) {
    out += `\n\n❌ *Fallos (${failed.length}):*\n` +
      failed.map((f) => `• ${f.ownerNum} — ${f.reason || "error de envío"}`).join("\n");
  }
  if (noPv.length) {
    out += `\n\n⚠️ *Sin PV conocido (${noPv.length}):*\n` +
      noPv.map((n) => `• ${n.subNum}`).join("\n");
  }
  return out;
}

module.exports = { resolveBroadcastTargets, classifySendError, formatBroadcastSummary };
