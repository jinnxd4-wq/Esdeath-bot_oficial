/**
 * plugins/freellm.js
 * v2.6.182: FreeLLMAPI es de nuevo la IA principal del bot;
 * Alyacore de respaldo y Pollinations de último respaldo.
 * v2.6.201: muestra la gestión de salud por modelo (último que
 * respondió, enfriamientos y cuándo vuelven, éxitos/fallos recientes,
 * circuit breaker), solo owner y sin mostrar claves.
 */
function hora(ts) {
  try {
    return new Date(ts).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "America/Havana" });
  } catch { return new Date(ts).toISOString().slice(11, 16); }
}
function hace(ts, now) {
  if (!ts) return "nunca";
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  return `hace ${(s / 3600).toFixed(1)} h`;
}

module.exports = {
  name: ["freellm", "freellmapi"],
  description: "Estado de FreeLLMAPI, IA principal del bot",
  ownerOnly: true,
  async run(ctx) {
    const { reply, react } = ctx;
    await react("🧩");
    const fl = require("../lib/freellmapi");
    const st = await fl.status();
    let version = "";
    try { version = require("../package.json").version; } catch {}
    const now = Date.now();
    const lines = [
      `🧩 *FreeLLMAPI* — IA principal del bot${version ? ` (v${version})` : ""}`,
      `• Cadena: FreeLLMAPI principal → Alyacore respaldo → Pollinations`,
      `• Modelos: ${st.modelsConfigured.join(" → ")} (orden dinámico por salud)`,
    ];
    if (!st.configured) {
      lines.push("• Estado: ⚠️ sin clave configurada; la IA está cayendo a Alyacore.");
    } else if (st.health?.breaker?.open) {
      lines.push(`• Estado: ⏸️ en pausa por fallos seguidos hasta las ${hora(st.health.breaker.openUntil)}; mientras responde Alyacore y luego se re-sondea solo.`);
    } else if (st.healthy) {
      lines.push(`• Estado: ✅ responde${st.models != null ? ` (${st.models} modelos en el catálogo)` : ""}`);
    } else if (st.balanceDown || st.last?.balanceDown) {
      lines.push("• Estado: ⚠️ sin saldo/cuota; responde Alyacore de respaldo. Ya se avisó una vez por privado.");
    } else {
      lines.push(`• Estado: ⚠️ no respondió al sondeo${st.lastError ? ` (${st.lastError})` : ""}; responde Alyacore de respaldo.`);
    }
    const h = st.health;
    if (h?.lastModel) {
      lines.push(`• Último modelo que respondió: *${h.lastModel}* (${hace(h.lastOkAt, now)})`);
    }
    if (h?.models?.length) {
      lines.push("• Salud por modelo:");
      for (const m of h.models) {
        const lat = m.emaMs ? ` · ~${(m.emaMs / 1000).toFixed(1)} s` : "";
        const cool = m.cooling ? ` · ❄️ en enfriamiento, vuelve ~${hora(m.cooldownUntil)}` : "";
        lines.push(`  – ${m.model}: ✅ ${m.ok} · ❌ ${m.fail}${m.fail429 ? ` (${m.fail429} por cuota)` : ""}${lat}${cool}`);
      }
    }
    await reply({ text: lines.join("\n") });
  },
};
