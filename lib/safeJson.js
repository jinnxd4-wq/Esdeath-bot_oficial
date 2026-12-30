/**
 * lib/safeJson.js
 * Escritura atómica de JSON (tmp + rename) y cola de escritura por archivo.
 * Evita corrupción si el proceso muere a mitad de un write.
 */

const fs = require("fs");
const path = require("path");

/** filePath → Promise chain */
const queues = new Map();

function getQueue(file) {
  if (!queues.has(file)) queues.set(file, Promise.resolve());
  return queues.get(file);
}

function setQueue(file, p) {
  queues.set(file, p);
}

/**
 * Escribe data (objeto o string) de forma atómica.
 * @param {string} filePath
 * @param {object|string} data
 * @param {{ pretty?: boolean }} opts
 */
function writeAtomicSync(filePath, data, opts = {}) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = typeof data === "string" ? data : JSON.stringify(data, null, opts.pretty ? 2 : 0);
  const tmp = filePath + ".tmp." + process.pid;
  fs.writeFileSync(tmp, payload);
  fs.renameSync(tmp, filePath);
}

/**
 * Versión async encolada (no bloquea el event loop entre archivos distintos).
 */
function writeAtomic(filePath, data, opts = {}) {
  const job = getQueue(filePath).then(async () => {
    const dir = path.dirname(filePath);
    await fs.promises.mkdir(dir, { recursive: true });
    const payload =
      typeof data === "string" ? data : JSON.stringify(data, null, opts.pretty ? 2 : 0);
    const tmp = filePath + ".tmp." + process.pid;
    await fs.promises.writeFile(tmp, payload);
    await fs.promises.rename(tmp, filePath);
  });
  const guarded = job.catch((err) => {
    console.error("[safeJson] write error:", filePath, err?.message || err);
  });
  setQueue(filePath, guarded);
  return guarded;
}

function readJsonSync(filePath, fallback = {}) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function readJson(filePath, fallback = {}) {
  try {
    const raw = await fs.promises.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

module.exports = {
  writeAtomic,
  writeAtomicSync,
  readJson,
  readJsonSync,
};
