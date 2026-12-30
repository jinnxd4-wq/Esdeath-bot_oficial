/**
 * Session store en archivo (web/data/sessions.json) — sin módulos nativos,
 * ideal para Pterodactyl/Cafirexos. Las sesiones sobreviven reinicios.
 *
 * Además del contrato de express-session, expone:
 *  - countByUser(userId)   → nº de sesiones activas de un usuario
 *  - destroyByUser(userId) → cierra todas las sesiones de un usuario
 *  (usados por web/routes/account.js para "cerrar otras sesiones").
 *
 * La asociación sesión→usuario sale de req.session.passport.user, que es
 * donde passport guarda el id tras serializeUser().
 */
const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.WEB_DATA_DIR || path.join(__dirname, "..", "data");
const FILE = path.join(DATA_DIR, "sessions.json");

// Una sesión válida para express-session SIEMPRE trae "cookie". Si en
// sessions.json quedó alguna sin ella (formato viejo, archivo editado o
// guardado a medias), express-session explotaba con
// "Cannot read properties of undefined (reading 'expires')" → error 500
// en CADA página para esa persona hasta que borrara sus cookies.
function isValidSession(data) {
  return !!(data && typeof data === "object" && data.cookie && typeof data.cookie === "object");
}
function isExpired(data) {
  const exp = data.cookie.expires ? new Date(data.cookie.expires).getTime() : 0;
  return !!(exp && exp <= Date.now());
}

function createFileSessionStore(session) {
  const Store = session.Store;

  class FileSessionStore extends Store {
    constructor(opts = {}) {
      super(opts);
      this.sessions = new Map(); // sid -> JSON string
      this._loaded = false;
      this._saveTimer = null;
    }

    _load() {
      if (this._loaded) return;
      this._loaded = true;
      try {
        const raw = JSON.parse(fs.readFileSync(FILE, "utf8"));
        const now = Date.now();
        for (const [sid, val] of Object.entries(raw)) {
          let data;
          try {
            data = typeof val === "string" ? JSON.parse(val) : val;
          } catch (_) {
            continue;
          }
          if (!isValidSession(data)) continue; // descartar sesiones rotas
          const expires = data.cookie.expires ? new Date(data.cookie.expires).getTime() : 0;
          if (!expires || expires > now) this.sessions.set(sid, JSON.stringify(data));
        }
      } catch (_) {
        /* sin archivo aún */
      }
    }

    _scheduleSave() {
      if (this._saveTimer) return;
      this._saveTimer = setTimeout(() => {
        this._saveTimer = null;
        this._saveNow();
      }, 400);
      if (this._saveTimer.unref) this._saveTimer.unref();
    }

    _saveNow() {
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = FILE + ".tmp";
        fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.sessions), null, 2), { mode: 0o600 });
        fs.renameSync(tmp, FILE);
      } catch (e) {
        console.error("[web/sessionStore] no se pudo guardar:", e.message);
      }
    }

    get(sid, cb) {
      this._load();
      const raw = this.sessions.get(sid);
      if (!raw) return cb(null, null);
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch (_) {}
      if (!isValidSession(data) || isExpired(data)) {
        // Sesión rota o vencida: se borra y la persona simplemente entra de nuevo.
        this.sessions.delete(sid);
        this._scheduleSave();
        return cb(null, null);
      }
      cb(null, data);
    }

    set(sid, sess, cb) {
      this._load();
      if (!isValidSession(sess)) {
        if (cb) cb();
        return;
      }
      this.sessions.set(sid, JSON.stringify(sess));
      this._scheduleSave();
      if (cb) cb();
    }

    touch(sid, sess, cb) {
      this.set(sid, sess, cb);
    }

    destroy(sid, cb) {
      this._load();
      this.sessions.delete(sid);
      this._scheduleSave();
      if (cb) cb();
    }

    all(cb) {
      this._load();
      const out = [];
      for (const raw of this.sessions.values()) {
        try {
          out.push(JSON.parse(raw));
        } catch (_) {}
      }
      cb(null, out);
    }

    clear(cb) {
      this._load();
      this.sessions.clear();
      this._scheduleSave();
      if (cb) cb();
    }

    _userSessions(userId) {
      this._load();
      const out = [];
      for (const [sid, raw] of this.sessions) {
        try {
          const s = JSON.parse(raw);
          if (String((s.passport && s.passport.user) || "") === String(userId)) out.push(sid);
        } catch (_) {}
      }
      return out;
    }

    countByUser(userId) {
      return this._userSessions(userId).length;
    }

    destroyByUser(userId) {
      for (const sid of this._userSessions(userId)) this.sessions.delete(sid);
      this._scheduleSave();
    }
  }

  return new FileSessionStore();
}

module.exports = { createFileSessionStore };
