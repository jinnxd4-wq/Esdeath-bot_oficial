// ============================================
//           CONFIGURACIÓN DEL BOT
//           Desarrollador: Jinn
// ============================================
// IMPORTANTE: Todas las API keys y datos sensibles van en el archivo .env
// Copia .env.example a .env y rellena tus claves. NUNCA subas el .env a GitHub.

require("dotenv").config();

const settings = {

  // --- GRUPOS ---
  groups: {
    welcome: true,
    goodbye: true,
    antiLink: false,
  },

  // --- OWNER ---
  owner: {
    allowOnlyOwnersCommands: true,
  },

  // --- ALMACENAMIENTO ---
  // En Railway el disco del contenedor se borra en cada redeploy. Para que el
  // bot principal y los sub-bots reconecten solos (sin volver a vincular),
  // monta un Volume en Railway y apunta estas rutas dentro de él, ej:
  //   DATA_DIR=/data/data
  //   AUTH_FOLDER=/data/auth_info
  //   SUB_BOTS_FOLDER=/data/auth_info_subbots
  storage: {
    dataDir: process.env.DATA_DIR || "./data", // economía, perfiles, gacha, ajustes, banners
  },

  // --- BAILEYS ---
  baileys: {
    authFolder: process.env.AUTH_FOLDER || "./auth_info", // Carpeta donde se guarda la sesión
    subBotsFolder: process.env.SUB_BOTS_FOLDER || "./auth_info_subbots", // Carpeta base para sesiones de sub-bots (!code)
    printQRInTerminal: true,                              // Muestra el QR en la terminal para escanear
    // Perfil canónico para pairing code (labels raros → 400/405 de WhatsApp).
    // Actualizado junto a Baileys 7.0.0-rc14
    browser: ["Ubuntu", "Chrome", "22.04.4"],
    syncFullHistory: false,                               // Sincronizar historial completo (recomendado: false)
    markOnlineOnConnect: true,                            // Aparecer en línea al conectar
    // Limpieza automática de auth_info/auth_info_subbots (ver lib/authCleanup.js)
    authCleanupMaxAgeDays: Number(process.env.AUTH_CLEANUP_MAX_AGE_DAYS) || 7,
    authCleanupIntervalMinutes: Number(process.env.AUTH_CLEANUP_INTERVAL_MINUTES) || 10,
  },

  // --- PREFIJO DE COMANDOS ---
  prefix: process.env.BOT_PREFIX || "!",                 // Cambia esto en el .env

  // --- APIS EXTERNAS ---
  // TODAS las keys se leen SOLO desde variables de entorno (.env)
  // No hay fallbacks con claves reales para evitar filtraciones en repos públicos.
  apis: {
    // ES-DEATH.API (principal) — https://apiowo.vercel.app
    esdeathBase: process.env.ESDEATH_API_BASE || "https://apiowo.vercel.app",
    esdeathKey: process.env.ESDEATH_API_KEY || "",
    // Fallbacks legacy (solo si Esdeath falla)
    apicausas: process.env.APICAUSAS_KEY || "",
    alyacore: process.env.ALYACORE_KEY || "",
    alyacoreYt: process.env.ALYACORE_YT_KEY || "",
    evogb: process.env.EVOGB_KEY || "",
    stellarwa: process.env.STELLARWA_KEY || "",
    optishield: process.env.OPTISHIELD_KEY || "",
    optishieldBaseUrl: process.env.OPTISHIELD_BASE_URL || "https://optishield.uk/api",
  },

  // --- REPORTES (!report/!reportar) ---
  // Código de invitación del grupo de staff donde caen los reportes.
  // Solo el código de invite, sin el "https://chat.whatsapp.com/".
  reports: {
    groupInviteCode: process.env.REPORT_GROUP_INVITE_CODE || "",
  },

  // --- BASE DE DATOS ---
  database: {
    type: process.env.DB_TYPE || "sqlite",               // Opciones: "mysql" | "mongodb" | "sqlite"
    host: process.env.DB_HOST || "localhost",
    port: process.env.DB_PORT || 3306,
    name: process.env.DB_NAME || "whatsapp_bot",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    // Para MongoDB usa esto en su lugar:
    // uri: process.env.MONGO_URI || "mongodb://localhost:27017/whatsapp_bot",
  },

  // --- CONFIGURACIÓN GENERAL ---
  bot: {
    name: process.env.BOT_NAME || "Esdeath",           // Nombre del bot
    language: "es",                                       // Idioma por defecto
    timezone: process.env.BOT_TIMEZONE || "America/Mexico_City",
    maxRetries: 3,
    // Número del dueño principal (obligatorio en .env)
    ownerNumber: process.env.OWNER_NUMBER || "5354185002", // Jinn (dueño principal)
    // Owners adicionales (opcionales)
    ashleyOwnerNumber: process.env.ASHLEY_OWNER_NUMBER || "",
    secondaryOwnerNumber: process.env.SECONDARY_OWNER_NUMBER || "",
    tertiaryOwnerNumber: process.env.TERTIARY_OWNER_NUMBER || "",
    quaternaryOwnerNumber: process.env.QUATERNARY_OWNER_NUMBER || "",
    quinaryOwnerNumber: process.env.QUINARY_OWNER_NUMBER || "",
  },

  // ── Desborde de sub-bots a otro servidor ──────────────────────────────────
  // Cuando este servidor llega a MAX_SUBBOTS, !code redirige al usuario a
  // otro bot principal (otro VPS/panel) para que el sub se aloje allí.
  //
  // Env OVERFLOW_BOTS: lista separada por comas → número:Nombre
  // Ejemplo: OVERFLOW_BOTS=5213312345678:Esdeath-S2,50212345678:Esdeath-S3
  subbotOverflow: {
    enabled: process.env.OVERFLOW_ENABLED !== "false",
    bots: (process.env.OVERFLOW_BOTS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const [number, name] = s.split(":");
        return {
          number: String(number || "").replace(/\D/g, ""),
          name: (name || "Servidor alterno").trim(),
        };
      })
      .filter((b) => b.number.length >= 7),
  },

};

module.exports = settings;
