// v2.6.182 · Conteo único de sub-bots: !sublist y la IA usan ESTA función
// sobre el mismo registro vivo `subBots` de main.js. Antes la IA leía
// ACTIVE_SUBBOTS del motor y decía otro número (156 vs 189 en !sublist).
function countSubBots(registry) {
  const entries = registry && typeof registry === "object" ? Object.entries(registry) : [];
  let online = 0;
  for (const [, entry] of entries) {
    if (entry && (entry.connected || entry.sock?.user)) online++;
  }
  return { total: entries.length, online };
}

module.exports = { countSubBots };
