// ============================================
//   lib/baileys.js — Carga de Bails (fork de Baileys) + estado de sesión
// ============================================
// El paquete "baileys" (github:this-xys/bails) puede ser ESM, y este bot es
// CommonJS: se carga UNA vez con import() desde index.js (loadBaileys) y el
// resto del código lo obtiene de forma síncrona con getBaileys().
//
// Sesión: los vínculos NUEVOS se guardan en SQLite (sesion.db) en vez de cientos
// de JSON. Si una carpeta ya tiene un creds.json (sesión vieja) y no tiene
// sesion.db, se sigue usando el modo de archivos para no obligar a re-vincular.

const fs = require("fs");
const path = require("path");

const SQLITE_FILE = "sesion.db";
let _b = null;

async function loadBaileys() {
  if (_b) return _b;
  const ns = await import("baileys");
  const def = ns.default;
  const pick = (name) => ns[name] ?? (def && typeof def === "object" ? def[name] : undefined);
  const makeWASocket =
    typeof def === "function" ? def : pick("makeWASocket") ?? def?.default;
  _b = {
    makeWASocket,
    useSqliteAuthState: pick("useSqliteAuthState"),
    useMultiFileAuthState: pick("useMultiFileAuthState"),
    makeCacheableSignalKeyStore: pick("makeCacheableSignalKeyStore"),
    DisconnectReason: pick("DisconnectReason"),
    fetchLatestBaileysVersion: pick("fetchLatestBaileysVersion"),
    downloadMediaMessage: pick("downloadMediaMessage"),
    generateWAMessageFromContent: pick("generateWAMessageFromContent"),
    proto: pick("proto"),
    delay: pick("delay"),
  };
  if (typeof _b.makeWASocket !== "function") throw new Error("Bails: no se encontró makeWASocket");
  if (typeof _b.useSqliteAuthState !== "function" && typeof _b.useMultiFileAuthState !== "function") {
    throw new Error("Bails: no exporta useSqliteAuthState ni useMultiFileAuthState");
  }
  return _b;
}

function getBaileys() {
  if (!_b) throw new Error("Baileys aún no se cargó: llama a loadBaileys() antes (ver index.js)");
  return _b;
}

/** ¿Hay una sesión guardada en esta carpeta (SQLite o archivos viejos)? */
function hasSession(folder) {
  return fs.existsSync(path.join(folder, SQLITE_FILE)) || fs.existsSync(path.join(folder, "creds.json"));
}

/**
 * Devuelve { state, saveCreds } para la carpeta indicada.
 * opts.store: "sqlite" (por defecto) o "json" para vínculos NUEVOS. Una carpeta
 * que ya tiene sesion.db sigue en SQLite, y una con creds.json sigue en JSON.
 */
async function createAuthState(folder, opts = {}) {
  fs.mkdirSync(folder, { recursive: true });
  const b = getBaileys();
  const hasDb = fs.existsSync(path.join(folder, SQLITE_FILE));
  const hasCreds = fs.existsSync(path.join(folder, "creds.json"));
  const wantJson = !hasDb && (hasCreds || opts.store === "json");
  if ((wantJson || typeof b.useSqliteAuthState !== "function") && b.useMultiFileAuthState) {
    return b.useMultiFileAuthState(folder);
  }
  try {
    return await b.useSqliteAuthState({ dbPath: path.join(folder, SQLITE_FILE) });
  } catch (err) {
    // Típico: better-sqlite3 sin binario compilado para esta versión de Node
    // ("Could not locate the bindings file"). En vez de tumbar el bot, se usa
    // el modo de archivos (como antes) y se avisa claramente en consola.
    if (!b.useMultiFileAuthState) throw err;
    console.warn(
      `⚠️  No se pudo usar SQLite para la sesión (${String(err?.message || err).split("\n")[0]}). ` +
        `Usando archivos JSON en ${folder}. Revisa better-sqlite3 (npm rebuild better-sqlite3).`
    );
    return b.useMultiFileAuthState(folder);
  }
}

module.exports = { loadBaileys, getBaileys, hasSession, createAuthState, SQLITE_FILE };
