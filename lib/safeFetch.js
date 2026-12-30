"use strict";
// lib/safeFetch.js — v2.6.225 «Más seguro»
//
// Descarga de URLs que manda un USUARIO (!get, !fetch, !sticker <url>,
// !setvideogif <url>, !gitclone) sin poner en riesgo el servidor:
//   · Tope REAL de bytes: se cuenta mientras llegan los datos (también si la
//     respuesta es "chunked" y no trae content-length) y se corta al pasarse.
//   · Tiempo máximo total (y por inactividad).
//   · Bloqueo de direcciones internas (SSRF): localhost, redes privadas,
//     link-local / metadata (169.254.x), CGNAT, multicast, IPv6 locales y
//     IPv4-mapeadas. El DNS se resuelve y se revisan TODAS las IPs; además la
//     conexión usa ESA misma resolución validada (lookup propio), así que un
//     DNS que cambia de respuesta entre la revisión y la conexión no sirve.
//   · Redirecciones seguidas a mano (máx. 5) y cada salto se revisa igual.
// No hace falta ninguna dependencia: solo http/https/dns/net de Node.

const http = require("http");
const https = require("https");
const dns = require("dns");
const net = require("net");
const zlib = require("zlib");

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function mkErr(code, message, extra = {}) {
  return Object.assign(new Error(message), { code }, extra);
}

// ── IPs bloqueadas ────────────────────────────────────────────────────────
function ipv4ToInt(ip) {
  const p = ip.split(".").map(Number);
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}
const V4_BLOCKS = [
  ["0.0.0.0", 8], // "esta red"
  ["10.0.0.0", 8], // privada
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local / metadata de nubes
  ["172.16.0.0", 12], // privada
  ["192.0.0.0", 24], // IETF
  ["192.0.2.0", 24], // documentación
  ["192.168.0.0", 16], // privada
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentación
  ["203.0.113.0", 24], // documentación
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reservada + broadcast
].map(([base, bits]) => [ipv4ToInt(base), bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0]);

function isBlockedV4(ip) {
  const n = ipv4ToInt(ip);
  return V4_BLOCKS.some(([base, mask]) => ((n & mask) >>> 0) === base);
}

function expandV6(ip) {
  let s = ip.toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  // IPv4 embebida al final (::ffff:1.2.3.4)
  const v4m = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4m) {
    const n = ipv4ToInt(v4m[1]);
    s = s.slice(0, -v4m[1].length) + ((n >>> 16) & 0xffff).toString(16) + ":" + (n & 0xffff).toString(16);
  }
  const [head, tail] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const fill = tail !== undefined ? new Array(8 - h.length - t.length).fill("0") : [];
  return [...h, ...fill, ...t].map((x) => parseInt(x || "0", 16));
}

function isBlockedV6(ip) {
  const w = expandV6(ip);
  if (w.length !== 8 || w.some((x) => !Number.isFinite(x))) return true; // raro → fuera
  const allZero = w.every((x) => x === 0);
  if (allZero) return true; // ::
  if (w.slice(0, 7).every((x) => x === 0) && w[7] === 1) return true; // ::1
  // IPv4-mapeada ::ffff:a.b.c.d y compatible ::a.b.c.d → se revisa la IPv4
  if (w.slice(0, 5).every((x) => x === 0) && (w[5] === 0xffff || w[5] === 0)) {
    const v4 = `${w[6] >> 8}.${w[6] & 255}.${w[7] >> 8}.${w[7] & 255}`;
    return isBlockedV4(v4);
  }
  // NAT64 64:ff9b::/96 → IPv4 embebida
  if (w[0] === 0x64 && w[1] === 0xff9b && w.slice(2, 6).every((x) => x === 0)) {
    const v4 = `${w[6] >> 8}.${w[6] & 255}.${w[7] >> 8}.${w[7] & 255}`;
    return isBlockedV4(v4);
  }
  if ((w[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 únicas locales
  if ((w[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((w[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local (obsoleta)
  if ((w[0] & 0xff00) === 0xff00) return true; // multicast
  if (w[0] === 0x2001 && w[1] === 0x0db8) return true; // documentación
  if (w[0] === 0x2002) {
    // 6to4: 2002:AABB:CCDD:: → IPv4 embebida
    const v4 = `${w[1] >> 8}.${w[1] & 255}.${w[2] >> 8}.${w[2] & 255}`;
    return isBlockedV4(v4);
  }
  return false;
}

function isBlockedIp(ip) {
  const fam = net.isIP(ip);
  if (fam === 4) return isBlockedV4(ip);
  if (fam === 6) return isBlockedV6(ip);
  return true;
}

const BLOCKED_HOST_RE = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|home\.arpa)$/i;

function checkUrl(raw, blocked = isBlockedIp) {
  let u;
  try {
    u = new URL(String(raw));
  } catch (_) {
    throw mkErr("BAD_URL", "Enlace no válido");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw mkErr("BAD_URL", "Solo se aceptan enlaces http o https");
  if (u.username || u.password) throw mkErr("BAD_URL", "Enlace con usuario/contraseña no permitido");
  const host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host) throw mkErr("BAD_URL", "Enlace sin dominio");
  if (BLOCKED_HOST_RE.test(host)) throw mkErr("BLOCKED", "Dirección interna bloqueada");
  if (net.isIP(host) && blocked(host)) throw mkErr("BLOCKED", "Dirección interna bloqueada");
  // Formas numéricas raras que algunos resolvedores aceptan (2130706433, 0x7f.1, 0177.0.0.1).
  if (!net.isIP(host) && /^(0x[0-9a-f]+|\d+)(\.(0x[0-9a-f]+|\d+)){0,3}$/i.test(host)) {
    throw mkErr("BLOCKED", "Dirección numérica no permitida");
  }
  const port = u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80;
  return { url: u, host, port };
}

// lookup propio: resuelve, revisa TODAS las IPs y conecta solo a una revisada.
function makeGuardedLookup(lookupImpl, blocked = isBlockedIp) {
  const doLookup = lookupImpl || dns.lookup;
  return function guardedLookup(hostname, options, cb) {
    if (typeof options === "function") { cb = options; options = {}; }
    const wantAll = !!(options && options.all);
    doLookup(hostname, { all: true, verbatim: true }, (err, addrs) => {
      if (err) return cb(err);
      const list = Array.isArray(addrs) ? addrs : [{ address: addrs, family: net.isIP(addrs) }];
      if (!list.length) return cb(mkErr("DNS", "El dominio no tiene dirección"));
      const bad = list.find((a) => blocked(a.address));
      if (bad) return cb(mkErr("BLOCKED", "Dirección interna bloqueada"));
      if (wantAll) return cb(null, list);
      return cb(null, list[0].address, list[0].family);
    });
  };
}

/**
 * Descarga una URL de usuario con todas las protecciones.
 * @param {string} rawUrl
 * @param {{ maxBytes?: number, timeoutMs?: number, idleMs?: number,
 *           maxRedirects?: number, headers?: object, method?: string,
 *           lookup?: Function, allowPrivate?: boolean,
 *           isBlockedIp?: Function (solo pruebas) }} [opts]
 * @returns {Promise<{ status:number, ok:boolean, headers:object, contentType:string,
 *                     buffer:Buffer, finalUrl:string }>}
 * Errores con .code: BAD_URL | BLOCKED | TOO_BIG | TIMEOUT | TOO_MANY_REDIRECTS | DNS | NET
 */
function safeFetch(rawUrl, opts = {}) {
  const maxBytes = opts.maxBytes > 0 ? opts.maxBytes : 20 * 1024 * 1024;
  const timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : 30_000;
  const idleMs = opts.idleMs > 0 ? opts.idleMs : Math.min(timeoutMs, 20_000);
  const maxRedirects = Number.isInteger(opts.maxRedirects) ? opts.maxRedirects : 5;
  const blocked = typeof opts.isBlockedIp === "function" ? opts.isBlockedIp : isBlockedIp;
  const lookup = opts.allowPrivate ? (opts.lookup || dns.lookup) : makeGuardedLookup(opts.lookup, blocked);
  const started = Date.now();

  return new Promise((resolve, reject) => {
    let settled = false;
    let currentReq = null;
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(totalTimer);
      try { currentReq?.destroy(); } catch (_) {}
      err ? reject(err) : resolve(val);
    };
    const totalTimer = setTimeout(() => done(mkErr("TIMEOUT", "La descarga tardó demasiado")), timeoutMs);
    totalTimer.unref?.();

    const go = (target, hops) => {
      let parsed;
      try {
        parsed = opts.allowPrivate ? (() => { const u = new URL(target); return { url: u }; })() : checkUrl(target, blocked);
      } catch (e) {
        return done(e);
      }
      const u = parsed.url;
      const mod = u.protocol === "https:" ? https : http;
      const req = mod.request(
        u,
        {
          method: opts.method || "GET",
          headers: { "User-Agent": BROWSER_UA, "Accept-Encoding": "gzip, deflate, br", ...(opts.headers || {}) },
          lookup,
          // agente propio: no reutiliza sockets resueltos por otra ruta
          agent: new mod.Agent({ keepAlive: false, lookup }),
        },
        (res) => {
          const status = res.statusCode || 0;
          if (status >= 300 && status < 400 && res.headers.location) {
            res.resume();
            if (hops >= maxRedirects) return done(mkErr("TOO_MANY_REDIRECTS", "Demasiadas redirecciones"));
            let next;
            try { next = new URL(res.headers.location, u).toString(); } catch (_) { return done(mkErr("BAD_URL", "Redirección no válida")); }
            return go(next, hops + 1);
          }
          const declared = Number(res.headers["content-length"] || 0);
          if (declared > maxBytes) {
            res.destroy();
            return done(mkErr("TOO_BIG", "Archivo demasiado grande", { bytes: declared, maxBytes }));
          }
          // Descompresión con el mismo tope (una "bomba" gzip también se corta).
          let stream = res;
          const enc = String(res.headers["content-encoding"] || "").toLowerCase().trim();
          try {
            if (enc === "gzip" || enc === "x-gzip") stream = res.pipe(zlib.createGunzip());
            else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
            else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
          } catch (_) { stream = res; }
          const chunks = [];
          let total = 0;
          let idle = setTimeout(() => done(mkErr("TIMEOUT", "El servidor dejó de enviar datos")), idleMs);
          idle.unref?.();
          const clearIdle = () => clearTimeout(idle);
          stream.on("data", (c) => {
            if (settled) return;
            total += c.length;
            if (total > maxBytes) {
              clearIdle();
              try { res.destroy(); stream.destroy?.(); } catch (_) {}
              return done(mkErr("TOO_BIG", "Archivo demasiado grande", { bytes: total, maxBytes }));
            }
            chunks.push(c);
            clearIdle();
            idle = setTimeout(() => done(mkErr("TIMEOUT", "El servidor dejó de enviar datos")), idleMs);
            idle.unref?.();
          });
          stream.on("end", () => {
            clearIdle();
            const headers = { ...res.headers };
            delete headers["content-encoding"];
            done(null, {
              status,
              ok: status >= 200 && status < 300,
              headers,
              contentType: String(res.headers["content-type"] || ""),
              buffer: Buffer.concat(chunks, total),
              finalUrl: u.toString(),
              ms: Date.now() - started,
            });
          });
          stream.on("error", (e) => { clearIdle(); done(mkErr("NET", e?.message || "Error de red")); });
        }
      );
      currentReq = req;
      req.on("error", (e) => {
        if (e && e.code === "BLOCKED") return done(e);
        if (e && (e.code === "ENOTFOUND" || e.code === "EAI_AGAIN" || e.code === "DNS")) return done(mkErr("DNS", "No encontré ese dominio"));
        done(mkErr("NET", e?.message || "Error de red"));
      });
      req.end();
    };
    go(String(rawUrl), 0);
  });
}

// Mensaje corto en español para el usuario según el código del error.
function userMessage(err, { maxBytes } = {}) {
  const mb = (n) => `${Math.round((n || 0) / 1024 / 1024)} MB`;
  switch (err?.code) {
    case "BAD_URL": return "Ese enlace no es válido. Usa uno que empiece con http:// o https://";
    case "BLOCKED": return "Ese enlace apunta a una dirección interna y no está permitido.";
    case "TOO_BIG": return `El archivo es demasiado grande (máximo ${mb(err.maxBytes || maxBytes)}).`;
    case "TIMEOUT": return "El enlace tardó demasiado en responder. Prueba más tarde.";
    case "TOO_MANY_REDIRECTS": return "Ese enlace redirige demasiadas veces.";
    case "DNS": return "No encontré ese dominio. Revisa el enlace.";
    default: return "No pude descargar ese enlace. Prueba más tarde.";
  }
}

module.exports = { safeFetch, checkUrl, isBlockedIp, makeGuardedLookup, userMessage, BROWSER_UA };
