"use strict";
/**
 * optishield-api — Cliente oficial para la API de OptiShield
 *
 * @see https://optishield.uk/
 * @author OptiShield
 * @license MIT
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.toAlias = exports.findScraper = exports.SCRAPERS = exports.OptiShieldClient = void 0;
var client_js_1 = require("./client.js");
Object.defineProperty(exports, "OptiShieldClient", { enumerable: true, get: function () { return client_js_1.OptiShieldClient; } });
var scrapers_js_1 = require("./scrapers.js");
Object.defineProperty(exports, "SCRAPERS", { enumerable: true, get: function () { return scrapers_js_1.SCRAPERS; } });
Object.defineProperty(exports, "findScraper", { enumerable: true, get: function () { return scrapers_js_1.findScraper; } });
Object.defineProperty(exports, "toAlias", { enumerable: true, get: function () { return scrapers_js_1.toAlias; } });
