"use strict";
/**
 * lib/optinMigration.js (v2.6.62)
 * Migración ÚNICA de los sub-bots viejos (legacy) al modo opt-in:
 * apagados en grupos por defecto; cada dueño reactiva con !bot on
 * por grupo. Decisión del dueño (2026-12-01): los subs vinculados
 * antes del 2026-11-25 también pasan a opt-in.
 *
 * Mecánica:
 *  · Al arrancar, si no existe data/optin-migration-v62.json, se
 *    marca subGroupMode="optin" en cada sub conocido que no lo tenga
 *    (vía markSubOptIn de main.js, respetando su esquema de claves).
 *    Se guarda el registro {done, at, migrated:[números]}.
 *  · A cada dueño de un sub migrado se le avisa UNA vez por el socket
 *    de su propio sub (dedupe por dueño, pausas 2,5–4 s con jitter,
 *    como el broadcast). Los avisos corren en segundo plano, esperan
 *    a que el sub conecte y persisten notifiedOwners: un reinicio a
 *    mitad de avisos no reenvía a quien ya recibió.
 *  · Reversión (!desmigraoptin confirmar, solo owner principal):
 *    limpia subGroupMode de los migrados. El registro queda marcado
 *    como revertido (no se borra del todo: si se borrara, el próximo
 *    arranque volvería a migrar y la reversión duraría hasta el
 *    primer reinicio).
 *
 * Todo con deps inyectables para tests sin red ni disco real.
 */
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.isAbsolute(process.env.DATA_DIR || "")
  ? process.env.DATA_DIR
  : path.join(process.cwd(), process.env.DATA_DIR || "data");
const RECORD_FILE = process.env.ESDEATH_OPTIN_RECORD || path.join(DATA_DIR, "optin-migration-v62.json");

const NOTICE_TEXT =
  "🔕 *Aviso:* tu sub-bot ahora viene *apagado en los grupos* por defecto. " +
  "Para activarlo en un grupo, escribe *!bot on* dentro de ese grupo. " +
  "En privado sigue respondiendo normal. — Esdeath";

function bare(id) {
  return String(id || "").replace(/\D/g, "");
}

function readRecord(file = RECORD_FILE) {
  try {
    const r = JSON.parse(fs.readFileSync(file, "utf8"));
    return r && typeof r === "object" ? r : null;
  } catch {
    return null;
  }
}

function writeRecord(record, file = RECORD_FILE) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(record, null, 1), "utf8");
    return true;
  } catch {
    return false;
  }
}

/**
 * knownSubs: [{ num, realNumber }] · getCfg(jid) -> settings del sub.
 * Un sub es legacy si NI su clave de número NI su clave real tienen
 * subGroupMode === "optin".
 */
function planMigration({ knownSubs = [], getCfg } = {}) {
  const migrated = [];
  const alreadyOptIn = [];
  const seen = new Set();
  for (const s of knownSubs) {
    const num = bare(s?.num);
    if (!num || num.length < 7 || seen.has(num)) continue;
    seen.add(num);
    const real = bare(s?.realNumber);
    const cfgNum = getCfg?.(`${num}@s.whatsapp.net`) || {};
    const cfgReal = real && real !== num ? (getCfg?.(`${real}@s.whatsapp.net`) || {}) : {};
    if (cfgNum.subGroupMode === "optin" || cfgReal.subGroupMode === "optin") alreadyOptIn.push(num);
    else migrated.push(num);
  }
  return { migrated, alreadyOptIn };
}

/** Ejecuta la migración si no se hizo. Idempotente vía registro. */
function runMigration(deps = {}) {
  const { recordFile = RECORD_FILE, knownSubs = [], getCfg, markSubOptIn, getRealNumber, log } = deps;
  const existing = readRecord(recordFile);
  if (existing?.done) return { skipped: true, record: existing, migrated: [] };

  const { migrated, alreadyOptIn } = planMigration({ knownSubs, getCfg });
  for (const num of migrated) {
    try { markSubOptIn?.(num); } catch (_) {}
    const real = bare(getRealNumber?.(num));
    if (real && real !== num) {
      try { markSubOptIn?.(real); } catch (_) {}
    }
  }
  const record = { done: true, at: new Date().toISOString(), migrated, notifiedOwners: [] };
  writeRecord(record, recordFile);
  try {
    (log?.info || console.log)(
      `[optinMigration] ${migrated.length} sub(s) viejo(s) migrados a opt-in (apagados en grupos por defecto); ${alreadyOptIn.length} ya eran opt-in.`
    );
  } catch (_) {}
  return { skipped: false, migrated, alreadyOptIn, record };
}

/**
 * Envía el aviso a los dueños aún no notificados. Espera (poll) a que
 * el sub de cada dueño esté conectado; nunca bloquea el arranque
 * (el llamador lo lanza sin await). Devuelve { sent, pending }.
 */
async function sendPendingNotices(deps = {}) {
  const {
    recordFile = RECORD_FILE,
    resolveTargets,
    getSubSock,
    isSubConnected,
    sleep,
    log,
    pollMs = 5000,
    maxWaitMs = 15 * 60 * 1000,
    jitterMs,
  } = deps;
  const record = readRecord(recordFile);
  if (!record?.done || record.reverted || !Array.isArray(record.migrated) || !record.migrated.length) {
    return { sent: 0, pending: 0 };
  }
  const notified = new Set((record.notifiedOwners || []).map(String));
  const targets = (resolveTargets?.(record.migrated) || [])
    .filter((t) => t && !notified.has(String(t.ownerNum)));
  if (!targets.length) return { sent: 0, pending: 0 };

  const doSleep = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const gap = () => (jitterMs ? jitterMs() : 2500 + Math.random() * 1500);
  const startedAt = Date.now();
  const pending = new Map(targets.map((t) => [String(t.ownerNum), t]));
  let sent = 0;

  while (pending.size && Date.now() - startedAt < maxWaitMs) {
    for (const [ownerNum, t] of [...pending]) {
      const sock = getSubSock?.(t.subNum);
      const connected = Boolean(sock) && (isSubConnected ? Boolean(isSubConnected(t.subNum, sock)) : true);
      if (!connected) continue;
      try {
        await sock.sendMessage(t.ownerJid, { text: NOTICE_TEXT });
        notified.add(ownerNum);
        pending.delete(ownerNum);
        sent++;
        record.notifiedOwners = [...notified];
        writeRecord(record, recordFile);
        if (pending.size) await doSleep(gap());
      } catch (e) {
        try {
          (log?.error || console.error)(`[optinMigration] aviso a ${ownerNum} falló: ${e?.message || e}`);
        } catch (_) {}
      }
    }
    if (pending.size) await doSleep(pollMs);
  }
  if (pending.size) {
    try {
      (log?.warn || console.warn)(`[optinMigration] ${pending.size} aviso(s) quedan pendientes (subs sin conectar); se reintentan en el próximo arranque.`);
    } catch (_) {}
  }
  return { sent, pending: pending.size };
}

/** Reversión: limpia subGroupMode de los migrados. */
function revertMigration(deps = {}) {
  const { recordFile = RECORD_FILE, clearOptIn, getRealNumber } = deps;
  const record = readRecord(recordFile);
  if (!record?.done || record.reverted || !Array.isArray(record.migrated) || !record.migrated.length) {
    return { restored: 0, nothing: true };
  }
  let restored = 0;
  for (const num of record.migrated) {
    try { clearOptIn?.(num); } catch (_) {}
    const real = bare(getRealNumber?.(num));
    if (real && real !== num) {
      try { clearOptIn?.(real); } catch (_) {}
    }
    restored++;
  }
  writeRecord(
    { done: true, reverted: true, at: new Date().toISOString(), migrated: [], restored },
    recordFile
  );
  return { restored, nothing: false };
}

module.exports = {
  runMigration,
  sendPendingNotices,
  revertMigration,
  planMigration,
  readRecord,
  NOTICE_TEXT,
  _test: { RECORD_FILE, writeRecord },
};
