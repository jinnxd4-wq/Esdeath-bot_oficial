// lib/optishield.js
//
// Wrapper CommonJS para el cliente OFICIAL de OptiShield.
//
// NOTA IMPORTANTE (2026-08-14): el paquete oficial "optishield-api" es ESM
// puro y solo se distribuye vía GitHub (github:RamonFTGD/optishield-api).
// Muchos paneles de hosting (Pterodactyl y similares) BLOQUEAN "npm install"
// de paquetes tipo git por seguridad (error "EALLOWGIT" / "Fetching packages
// of type git have been disabled"). Para no depender de eso, el cliente
// viene "vendorizado" (copiado y pre-compilado a CommonJS) directamente en
// este repo, en lib/vendor/optishield-api/ — así solo se necesitan
// dependencias normales de npm (axios, form-data), sin git de por medio.
//
// Como el bot YA tiene una API key propia en settings.apis.optishield (ver
// .env → OPTISHIELD_KEY), el cliente queda autenticado de inmediato al
// crearse — NO dispara el flujo de login por dispositivo (el que abre una
// URL para autorizar con Discord/GitHub/Google). Ese flujo solo se activa
// automáticamente cuando NO se pasa apiKey y no hay credenciales guardadas
// en ~/.optishield/credentials.json, lo cual no aplica aquí.

const settings = require("../settings");
const { logError } = require("../logger");
const { OptiShieldClient } = require("./vendor/optishield-api/index.js");

let client = null;

/**
 * Devuelve la instancia (cacheada) del OptiShieldClient oficial, ya
 * autenticada con la API key configurada en settings/​.env.
 */
async function getOptiShield() {
  if (!client) {
    const apiKey = settings.apis.optishield;
    const baseUrl = settings.apis.optishieldBaseUrl || "https://optishield.uk/api";

    if (!apiKey || apiKey === "TU_API_KEY_AQUI") {
      throw new Error(
        "Falta configurar OPTISHIELD_KEY en tu .env (consigue una en https://optishield.uk/api-keys)."
      );
    }

    client = new OptiShieldClient({ apiKey, baseUrl });
  }
  return client;
}

/**
 * Ejecuta cualquier método del cliente oficial por nombre, con manejo de
 * errores consistente con el resto del bot (logError + mensaje limpio).
 * Útil para no tener que escribir un wrapper por cada uno de los 35 scrapers.
 *
 * Ejemplo: await callOptiShield("tiktokDownload", "https://tiktok.com/...")
 */
async function callOptiShield(method, ...args) {
  try {
    const api = await getOptiShield();
    if (typeof api[method] !== "function") {
      throw new Error(`El cliente OptiShield no tiene el método "${method}".`);
    }
    return await api[method](...args);
  } catch (error) {
    logError(`[optishield:${method}]`, error);
    throw new Error(error?.message || `Fallo al ejecutar OptiShield.${method}()`);
  }
}

module.exports = { getOptiShield, callOptiShield };
