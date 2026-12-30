// ============================================
//        ESDEATH-BOT - SISTEMA DE GACHA
// ============================================

const fs = require("fs");
const path = require("path");
const settings = require("./settings");
const { logError } = require("./logger");
const { callOptiShield } = require("./lib/optishield");
const esdeath = require("./lib/esdeath");
const fetch = (...args) => import("node-fetch").then(({ default: f }) => f(...args));

// Usa settings.storage.dataDir (env DATA_DIR) para poder apuntar a un
// Volume persistente en Railway y que el gacha no se borre en cada redeploy.
const rawGachaDataDir = settings.storage.dataDir;
const GACHA_DATA_DIR = path.isAbsolute(rawGachaDataDir) ? rawGachaDataDir : path.join(__dirname, rawGachaDataDir);
const GACHA_FILE = path.join(GACHA_DATA_DIR, "gacha.json");
const anilist = require("./lib/anilistChars");
anilist.init(GACHA_DATA_DIR);

// ── Envío rápido anti "rate-overlimit" (v2.6.113) ─────────────────────────
// Sin límites nuestros: se envía al instante y a toda velocidad. El único
// freno posible es el de WhatsApp ("rate-overlimit" cuando un socket manda
// muchas imágenes en ráfaga). Contra eso: las imágenes del gacha salen una
// tras otra sin pausa añadida (la subida en paralelo es lo que dispara el
// freno), se reducen las imágenes pesadas para que suban más rápido, y si
// WhatsApp frena igual, se reintenta enseguida (1 s, 2 s, 4 s, 8 s) hasta
// que salga. En el caso normal no hay ninguna espera extra.
const _gachaSleep = (ms) => new Promise((r) => setTimeout(r, ms));
function isRateLimitError(e) {
  return /rate-overlimit|rate limit|too many requests|\b429\b/i.test(String(e?.message || e || ""));
}
const _mediaQueues = new WeakMap();
function _enqueueMedia(sock, fn) {
  const prev = _mediaQueues.get(sock) || Promise.resolve();
  const run = prev.then(() => fn());
  _mediaQueues.set(sock, run.catch(() => {}));
  return run;
}
async function _shrinkImage(buffer) {
  if (!buffer || buffer.length < 600 * 1024) return buffer;
  try {
    const sharp = require("sharp");
    const out = await sharp(buffer).rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    return out.length < buffer.length ? out : buffer;
  } catch { return buffer; }
}
async function sendGacha(sock, from, content, opts) {
  const isMedia = Boolean(content && (content.image || content.video || content.sticker || content.document || content.audio));
  const attempt = async () => {
    const waits = [1000, 2000, 4000, 8000];
    let lastErr;
    for (let i = 0; i <= waits.length; i++) {
      try {
        return await sock.sendMessage(from, content, opts);
      } catch (e) {
        lastErr = e;
        if (!isRateLimitError(e) || i === waits.length) throw e;
        await _gachaSleep(waits[i]);
      }
    }
    throw lastErr;
  };
  return isMedia ? _enqueueMedia(sock, attempt) : attempt();
}
// Entrega el resultado de un roll: imagen → texto → reembolso total.
async function deliverRoll(sock, msg, from, { imageBuffer, imageMimetype, text, refund }) {
  if (imageBuffer && imageBuffer.length > 1000) {
    try {
      const fast = await _shrinkImage(imageBuffer);
      await sendGacha(sock, from, { image: fast, caption: text, mimetype: fast === imageBuffer ? (imageMimetype || "image/jpeg") : "image/jpeg" }, { quoted: msg });
      return true;
    } catch (e) {
      logError("[gacha] imagen del roll no salió, cae a texto:", e);
    }
  }
  try {
    await sendGacha(sock, from, { text }, { quoted: msg });
    return true;
  } catch (e) {
    logError("[gacha] ni el texto del roll salió:", e);
  }
  if (refund) { try { refund(); } catch (e) { logError("[gacha] reembolso del roll:", e); } }
  try {
    await sock.sendMessage(from, { text: "⏳ WhatsApp está limitando los envíos de este bot por un momento. Tu roll no se cobró: espera unos segundos y vuelve a intentarlo." }, { quoted: msg });
  } catch {}
  return false;
}
function makeRollRefund({ economy, sender, from, data, user, cooldownField, charge, freeRoll }) {
  return () => {
    try {
      const ecoData = economy.loadEconomy();
      const ecoUser = economy.getEcoUser(ecoData, sender, from);
      ecoUser.wallet = (Number(ecoUser.wallet) || 0) + charge;
      if (freeRoll) ecoUser.lastFreeRollAt = 0;
      economy.saveEconomy(ecoData);
    } catch (e) { logError("[gacha] reembolso coins:", e); }
    user[cooldownField] = 0;
    delete data.lastRolls[from];
    saveGachaNow(data);
  };
}


// ── Base de datos de personajes (series populares) ──
const CHARACTERS_DB = [
  // Solo Leveling
  { id: 1, name: "Sung Jinwoo", series: "Solo Leveling", rarity: "SSR", value: 5000 },
  { id: 2, name: "Cha Hae-In", series: "Solo Leveling", rarity: "SR", value: 2500 },
  { id: 3, name: "Go Gunhee", series: "Solo Leveling", rarity: "R", value: 800 },
  // Jujutsu Kaisen
  { id: 4, name: "Gojo Satoru", series: "Jujutsu Kaisen", rarity: "SSR", value: 5000 },
  { id: 5, name: "Megumi Fushiguro", series: "Jujutsu Kaisen", rarity: "SR", value: 2500 },
  { id: 6, name: "Nobara Kugisaki", series: "Jujutsu Kaisen", rarity: "SR", value: 2500 },
  { id: 7, name: "Yuji Itadori", series: "Jujutsu Kaisen", rarity: "SR", value: 2000 },
  { id: 8, name: "Ryomen Sukuna", series: "Jujutsu Kaisen", rarity: "SSR", value: 6000 },
  // Demon Slayer
  { id: 9, name: "Tanjiro Kamado", series: "Demon Slayer", rarity: "SR", value: 2000 },
  { id: 10, name: "Nezuko Kamado", series: "Demon Slayer", rarity: "SR", value: 2500 },
  { id: 11, name: "Zenitsu Agatsuma", series: "Demon Slayer", rarity: "R", value: 1000 },
  { id: 12, name: "Inosuke Hashibira", series: "Demon Slayer", rarity: "R", value: 1000 },
  { id: 13, name: "Muzan Kibutsuji", series: "Demon Slayer", rarity: "SSR", value: 5500 },
  // Attack on Titan
  { id: 14, name: "Eren Yeager", series: "Attack on Titan", rarity: "SSR", value: 5000 },
  { id: 15, name: "Levi Ackerman", series: "Attack on Titan", rarity: "SSR", value: 5500 },
  { id: 16, name: "Mikasa Ackerman", series: "Attack on Titan", rarity: "SR", value: 2500 },
  { id: 17, name: "Armin Arlert", series: "Attack on Titan", rarity: "R", value: 1000 },
  // Naruto
  { id: 18, name: "Naruto Uzumaki", series: "Naruto", rarity: "SSR", value: 5000 },
  { id: 19, name: "Sasuke Uchiha", series: "Naruto", rarity: "SSR", value: 5000 },
  { id: 20, name: "Sakura Haruno", series: "Naruto", rarity: "SR", value: 2000 },
  { id: 21, name: "Kakashi Hatake", series: "Naruto", rarity: "SR", value: 2500 },
  { id: 22, name: "Hinata Hyuga", series: "Naruto", rarity: "SR", value: 2000 },
  // One Piece
  { id: 23, name: "Monkey D. Luffy", series: "One Piece", rarity: "SSR", value: 5000 },
  { id: 24, name: "Roronoa Zoro", series: "One Piece", rarity: "SSR", value: 5000 },
  { id: 25, name: "Nami", series: "One Piece", rarity: "SR", value: 2000 },
  { id: 26, name: "Nico Robin", series: "One Piece", rarity: "SR", value: 2000 },
  // Black Clover
  { id: 27, name: "Asta", series: "Black Clover", rarity: "SR", value: 2000 },
  { id: 28, name: "Yuno", series: "Black Clover", rarity: "SR", value: 2000 },
  { id: 29, name: "Noelle Silva", series: "Black Clover", rarity: "SR", value: 2000 },
  // Re:Zero
  { id: 30, name: "Subaru Natsuki", series: "Re:Zero", rarity: "R", value: 1000 },
  { id: 31, name: "Emilia", series: "Re:Zero", rarity: "SR", value: 2500 },
  { id: 32, name: "Rem", series: "Re:Zero", rarity: "SSR", value: 5500 },
  { id: 33, name: "Ram", series: "Re:Zero", rarity: "SR", value: 2000 },
  // My Hero Academia
  { id: 34, name: "Izuku Midoriya", series: "My Hero Academia", rarity: "SR", value: 2000 },
  { id: 35, name: "Katsuki Bakugo", series: "My Hero Academia", rarity: "SR", value: 2000 },
  { id: 36, name: "Shoto Todoroki", series: "My Hero Academia", rarity: "SR", value: 2500 },
  { id: 37, name: "All Might", series: "My Hero Academia", rarity: "SSR", value: 5000 },
  // Chainsaw Man
  { id: 38, name: "Denji", series: "Chainsaw Man", rarity: "SR", value: 2000 },
  { id: 39, name: "Makima", series: "Chainsaw Man", rarity: "SSR", value: 6000 },
  { id: 40, name: "Power", series: "Chainsaw Man", rarity: "SR", value: 2500 },
  // Dragon Ball
  { id: 41, name: "Son Goku", series: "Dragon Ball", rarity: "SSR", value: 5500 },
  { id: 42, name: "Vegeta", series: "Dragon Ball", rarity: "SSR", value: 5500 },
  { id: 43, name: "Piccolo", series: "Dragon Ball", rarity: "SR", value: 2200 },
  { id: 44, name: "Bulma", series: "Dragon Ball", rarity: "R", value: 900 },
  { id: 45, name: "Gohan", series: "Dragon Ball", rarity: "SR", value: 2300 },
  // Death Note
  { id: 46, name: "Light Yagami", series: "Death Note", rarity: "SSR", value: 5200 },
  { id: 47, name: "L Lawliet", series: "Death Note", rarity: "SSR", value: 5300 },
  { id: 48, name: "Misa Amane", series: "Death Note", rarity: "SR", value: 2100 },
  // Bleach
  { id: 49, name: "Ichigo Kurosaki", series: "Bleach", rarity: "SSR", value: 5000 },
  { id: 50, name: "Rukia Kuchiki", series: "Bleach", rarity: "SR", value: 2400 },
  { id: 51, name: "Byakuya Kuchiki", series: "Bleach", rarity: "SR", value: 2500 },
  { id: 52, name: "Toshiro Hitsugaya", series: "Bleach", rarity: "R", value: 950 },
  // Fullmetal Alchemist
  { id: 53, name: "Edward Elric", series: "Fullmetal Alchemist", rarity: "SSR", value: 5000 },
  { id: 54, name: "Alphonse Elric", series: "Fullmetal Alchemist", rarity: "SR", value: 2200 },
  { id: 55, name: "Winry Rockbell", series: "Fullmetal Alchemist", rarity: "R", value: 900 },
  // Fairy Tail
  { id: 56, name: "Natsu Dragneel", series: "Fairy Tail", rarity: "SSR", value: 5000 },
  { id: 57, name: "Erza Scarlet", series: "Fairy Tail", rarity: "SSR", value: 5200 },
  { id: 58, name: "Lucy Heartfilia", series: "Fairy Tail", rarity: "SR", value: 2100 },
  { id: 59, name: "Gray Fullbuster", series: "Fairy Tail", rarity: "R", value: 950 },
  // Sword Art Online
  { id: 60, name: "Kirito", series: "Sword Art Online", rarity: "SSR", value: 5000 },
  { id: 61, name: "Asuna Yuuki", series: "Sword Art Online", rarity: "SR", value: 2500 },
  // Tokyo Revengers
  { id: 62, name: "Takemichi Hanagaki", series: "Tokyo Revengers", rarity: "R", value: 900 },
  { id: 63, name: "Ken Ryuguji", series: "Tokyo Revengers", rarity: "SR", value: 2300 },
  { id: 64, name: "Manjiro Sano", series: "Tokyo Revengers", rarity: "SSR", value: 5400 },
  // Spy x Family
  { id: 65, name: "Loid Forger", series: "Spy x Family", rarity: "SSR", value: 5000 },
  { id: 66, name: "Yor Forger", series: "Spy x Family", rarity: "SSR", value: 5300 },
  { id: 67, name: "Anya Forger", series: "Spy x Family", rarity: "SR", value: 2600 },
  // Hunter x Hunter
  { id: 68, name: "Gon Freecss", series: "Hunter x Hunter", rarity: "SR", value: 2200 },
  { id: 69, name: "Killua Zoldyck", series: "Hunter x Hunter", rarity: "SR", value: 2400 },
  { id: 70, name: "Hisoka Morow", series: "Hunter x Hunter", rarity: "SSR", value: 5600 },
  { id: 71, name: "Kurapika", series: "Hunter x Hunter", rarity: "SR", value: 2500 },
  // Mob Psycho 100
  { id: 72, name: "Shigeo Kageyama", series: "Mob Psycho 100", rarity: "SR", value: 2000 },
  { id: 73, name: "Reigen Arataka", series: "Mob Psycho 100", rarity: "R", value: 850 },
  // Vinland Saga
  { id: 74, name: "Thorfinn", series: "Vinland Saga", rarity: "SSR", value: 5000 },
  { id: 75, name: "Askeladd", series: "Vinland Saga", rarity: "SR", value: 2300 },
  // Blue Lock
  { id: 76, name: "Yoichi Isagi", series: "Blue Lock", rarity: "SR", value: 2000 },
  { id: 77, name: "Rin Itoshi", series: "Blue Lock", rarity: "SSR", value: 5100 },
  // Kaguya-sama: Love is War
  { id: 78, name: "Kaguya Shinomiya", series: "Kaguya-sama: Love is War", rarity: "SR", value: 2400 },
  { id: 79, name: "Miyuki Shirogane", series: "Kaguya-sama: Love is War", rarity: "R", value: 900 },
  { id: 80, name: "Chika Fujiwara", series: "Kaguya-sama: Love is War", rarity: "SR", value: 2100 },
  // Oshi no Ko
  { id: 81, name: "Ai Hoshino", series: "Oshi no Ko", rarity: "SSR", value: 5500 },
  { id: 82, name: "Aqua Hoshino", series: "Oshi no Ko", rarity: "SR", value: 2300 },
  { id: 83, name: "Ruby Hoshino", series: "Oshi no Ko", rarity: "SR", value: 2200 },
  // Frieren: Beyond Journey's End
  { id: 84, name: "Frieren", series: "Frieren: Beyond Journey's End", rarity: "SSR", value: 5800 },
  { id: 85, name: "Fern", series: "Frieren: Beyond Journey's End", rarity: "SR", value: 2500 },
  { id: 86, name: "Stark", series: "Frieren: Beyond Journey's End", rarity: "R", value: 900 },
  // One Punch Man
  { id: 87, name: "Saitama", series: "One Punch Man", rarity: "SSR", value: 5500 },
  { id: 88, name: "Genos", series: "One Punch Man", rarity: "SR", value: 2200 },
  // ── Ampliación del catálogo (ids 89+) ──
  { id: 89, name: "Megumin", series: "Konosuba", rarity: "SSR", value: 5400 },
  { id: 90, name: "Aqua", series: "Konosuba", rarity: "SR", value: 2300 },
  { id: 91, name: "Darkness", series: "Konosuba", rarity: "SR", value: 2300 },
  { id: 92, name: "Kazuma Sato", series: "Konosuba", rarity: "R", value: 900 },
  { id: 93, name: "Mai Sakurajima", series: "Rascal Does Not Dream of Bunny Girl Senpai", rarity: "SSR", value: 5500 },
  { id: 94, name: "Nino Nakano", series: "The Quintessential Quintuplets", rarity: "SR", value: 2400 },
  { id: 95, name: "Miku Nakano", series: "The Quintessential Quintuplets", rarity: "SR", value: 2500 },
  { id: 96, name: "Itsuki Nakano", series: "The Quintessential Quintuplets", rarity: "SR", value: 2200 },
  { id: 97, name: "Ichika Nakano", series: "The Quintessential Quintuplets", rarity: "SR", value: 2200 },
  { id: 98, name: "Yotsuba Nakano", series: "The Quintessential Quintuplets", rarity: "SR", value: 2200 },
  { id: 99, name: "Kurumi Tokisaki", series: "Date A Live", rarity: "SSR", value: 5500 },
  { id: 100, name: "Tohka Yatogami", series: "Date A Live", rarity: "SR", value: 2500 },
  { id: 101, name: "Zero Two", series: "Darling in the Franxx", rarity: "SSR", value: 5800 },
  { id: 102, name: "Hiro", series: "Darling in the Franxx", rarity: "R", value: 900 },
  { id: 103, name: "Kurisu Makise", series: "Steins;Gate", rarity: "SSR", value: 5200 },
  { id: 104, name: "Rintaro Okabe", series: "Steins;Gate", rarity: "SSR", value: 5000 },
  { id: 105, name: "Rei Ayanami", series: "Neon Genesis Evangelion", rarity: "SSR", value: 5600 },
  { id: 106, name: "Asuka Langley Soryu", series: "Neon Genesis Evangelion", rarity: "SSR", value: 5500 },
  { id: 107, name: "Shinji Ikari", series: "Neon Genesis Evangelion", rarity: "R", value: 1000 },
  { id: 108, name: "Lelouch Lamperouge", series: "Code Geass", rarity: "SSR", value: 5400 },
  { id: 109, name: "C.C.", series: "Code Geass", rarity: "SR", value: 2500 },
  { id: 110, name: "Esdeath", series: "Akame ga Kill!", rarity: "SSR", value: 5800 },
  { id: 111, name: "Akame", series: "Akame ga Kill!", rarity: "SR", value: 2500 },
  { id: 112, name: "Tatsumi", series: "Akame ga Kill!", rarity: "R", value: 1000 },
  { id: 113, name: "Mine", series: "Akame ga Kill!", rarity: "SR", value: 2100 },
  { id: 114, name: "Ken Kaneki", series: "Tokyo Ghoul", rarity: "SSR", value: 5200 },
  { id: 115, name: "Touka Kirishima", series: "Tokyo Ghoul", rarity: "SR", value: 2400 },
  { id: 116, name: "Roxy Migurdia", series: "Mushoku Tensei", rarity: "SR", value: 2500 },
  { id: 117, name: "Rudeus Greyrat", series: "Mushoku Tensei", rarity: "R", value: 1000 },
  { id: 118, name: "Eris Boreas Greyrat", series: "Mushoku Tensei", rarity: "SR", value: 2200 },
  { id: 119, name: "Hitori Gotoh", series: "Bocchi the Rock!", rarity: "SSR", value: 5300 },
  { id: 120, name: "Nijika Ijichi", series: "Bocchi the Rock!", rarity: "SR", value: 2100 },
  { id: 121, name: "Ryo Yamada", series: "Bocchi the Rock!", rarity: "R", value: 1200 },
  { id: 122, name: "Ikuyo Kita", series: "Bocchi the Rock!", rarity: "R", value: 1000 },
  { id: 123, name: "Lucy", series: "Cyberpunk: Edgerunners", rarity: "SSR", value: 5000 },
  { id: 124, name: "David Martinez", series: "Cyberpunk: Edgerunners", rarity: "R", value: 900 },
  { id: 125, name: "Violet Evergarden", series: "Violet Evergarden", rarity: "SSR", value: 5300 },
  { id: 126, name: "Taiga Aisaka", series: "Toradora!", rarity: "SR", value: 2400 },
  { id: 127, name: "Ryuji Takasu", series: "Toradora!", rarity: "R", value: 900 },
  { id: 128, name: "Artoria Pendragon", series: "Fate/stay night", rarity: "SSR", value: 5600 },
  { id: 129, name: "Rin Tohsaka", series: "Fate/stay night", rarity: "SR", value: 2400 },
  { id: 130, name: "Gilgamesh", series: "Fate/stay night", rarity: "SSR", value: 5300 },
  { id: 131, name: "Shirou Emiya", series: "Fate/stay night", rarity: "R", value: 1000 },
  { id: 132, name: "Momo Ayase", series: "Dandadan", rarity: "SR", value: 2400 },
  { id: 133, name: "Ken Takakura", series: "Dandadan", rarity: "SR", value: 2200 },
  { id: 134, name: "Senku Ishigami", series: "Dr. Stone", rarity: "SR", value: 2300 },
  { id: 135, name: "Shoyo Hinata", series: "Haikyuu!!", rarity: "SR", value: 2200 },
  { id: 136, name: "Tobio Kageyama", series: "Haikyuu!!", rarity: "SR", value: 2000 },
  { id: 137, name: "Shinobu Kocho", series: "Demon Slayer", rarity: "SR", value: 2500 },
  { id: 138, name: "Mitsuri Kanroji", series: "Demon Slayer", rarity: "SR", value: 2400 },
  { id: 139, name: "Maki Zenin", series: "Jujutsu Kaisen", rarity: "SR", value: 2300 },
  { id: 140, name: "Tsunade", series: "Naruto", rarity: "SR", value: 2300 },
  { id: 141, name: "Itachi Uchiha", series: "Naruto", rarity: "SSR", value: 5400 },
  { id: 142, name: "Boa Hancock", series: "One Piece", rarity: "SR", value: 2400 },
  { id: 143, name: "Portgas D. Ace", series: "One Piece", rarity: "SR", value: 2300 },
  { id: 144, name: "Reze", series: "Chainsaw Man", rarity: "SSR", value: 5200 },
  { id: 145, name: "Aki Hayakawa", series: "Chainsaw Man", rarity: "SR", value: 2300 },
  { id: 146, name: "Orihime Inoue", series: "Bleach", rarity: "SR", value: 2200 },
  { id: 147, name: "Historia Reiss", series: "Attack on Titan", rarity: "SR", value: 2000 },
  { id: 148, name: "Marin Kitagawa", series: "My Dress-Up Darling", rarity: "SSR", value: 5200 },
  { id: 149, name: "Kyoko Hori", series: "Horimiya", rarity: "SR", value: 2100 },
  { id: 150, name: "Tohru Honda", series: "Fruits Basket", rarity: "SR", value: 2100 },
  { id: 151, name: "Madoka Kaname", series: "Puella Magi Madoka Magica", rarity: "SR", value: 2400 },
  { id: 152, name: "Homura Akemi", series: "Puella Magi Madoka Magica", rarity: "SSR", value: 5100 },
  { id: 153, name: "Albedo", series: "Overlord", rarity: "SR", value: 2400 },
  { id: 154, name: "Ainz Ooal Gown", series: "Overlord", rarity: "SSR", value: 5200 },
  { id: 155, name: "Usagi Tsukino", series: "Sailor Moon", rarity: "SR", value: 2300 },
  { id: 156, name: "Sakura Kinomoto", series: "Cardcaptor Sakura", rarity: "R", value: 1200 },
  { id: 157, name: "Chisato Nishikigi", series: "Lycoris Recoil", rarity: "SR", value: 2300 },
  { id: 158, name: "Takina Inoue", series: "Lycoris Recoil", rarity: "SR", value: 2300 },
  { id: 159, name: "Mitsuha Miyamizu", series: "Your Name", rarity: "R", value: 1100 },
  { id: 160, name: "Revy", series: "Black Lagoon", rarity: "SSR", value: 5000 },
  { id: 161, name: "Spike Spiegel", series: "Cowboy Bebop", rarity: "SSR", value: 5400 },
  { id: 162, name: "Faye Valentine", series: "Cowboy Bebop", rarity: "SR", value: 2300 },
  { id: 163, name: "Gintoki Sakata", series: "Gintama", rarity: "SSR", value: 5000 },
];

const RARITY_RATES = { SSR: 5, SR: 25, R: 70 };
const RARITY_EMOJI = { SSR: "🌟", SR: "⭐", R: "✨" };
const ROLL_COST = 500;

// ── Dynamic fallback: fetch random anime character from AniList/Jikan ────────
// Si el catálogo local no devuelve resultado (o queremos variedad nueva),
// esta función consulta AniList GraphQL o Jikan REST y devuelve un personaje
// aleatorio con su imagen, rareza y series. El personaje se clasifica automáticamente
// como SR o SSR aleatorio para no romper el equilibrio del juego.
async function fetchRandomAniList() {
  // Intento 1: AniList GraphQL — buscamos un personaje aleatorio con popularidad
  try {
    const anilistQuery = `
      query {
        CharacterPage(page: 1, perPage: 50) {
          characters {
            id
            name { full romaji native }
            rarity # some anilist exports include rarity
            popularity
          }
        }
      }
    `;
    const anilistRes = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ query: anilistQuery }),
      signal: AbortSignal.timeout(8_000),
    });
    if (anilistRes.ok) {
      const anilistJson = await anilistRes.json();
      const chars = anilistJson?.data?.CharacterPage?.characters || [];
      if (chars.length) {
        const randomChar = chars[Math.floor(Math.random() * chars.length)];
        // Clasificar rareza: si AniList tiene rarity usa eso, si no, decidir aleatoriamente
        let rarity = (randomChar.rarity || Math.random() < 0.15 ? "SSR" : Math.random() < 0.5 ? "SR" : "R");
        // Ajustar pesos: SSR 5%, SR 25%, R 70% aproximadamente
        const r = Math.random() * 100;
        if (r < 5) rarity = "SSR";
        else if (r < 30) rarity = "SR";
        else rarity = "R";

        return {
          id: Date.now() + Math.random(), // ID único temporal
          name: randomChar.name.full || randomChar.name.romaji || "Personaje AniList",
          series: "Unknown Series",
          rarity: rarity,
          value: rarity === "SSR" ? 5500 : rarity === "SR" ? 2500 : 1000,
          source: "anilist",
        };
      }
    }
  } catch (e) {
    logError("[fetchRandomAniList] AniList error:", e);
  }

  // Intento 2: Jikan REST — obtener personajes populares recientes
  try {
    const jikanUrl = `https://api.jikan.moe/v4/top/characters?limit=50`;
    const jikanRes = await fetch(jikanUrl, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(8_000),
    });
    if (jikanRes.ok) {
      const jikanJson = await jikanRes.json();
      const chars = jikanJson?.data || [];
      if (chars.length) {
        const randomChar = chars[Math.floor(Math.random() * chars.length)];
        const charName = randomChar?.name || "Unknown";
        // Determinar rareza basándonos en los datos de Jikan o aleatorio
        const r = Math.random() * 100;
        let rarity;
        if (r < 5) rarity = "SSR";
        else if (r < 30) rarity = "SR";
        else rarity = "R";

        return {
          id: Date.now() + Math.random(),
          name: charName,
          series: randomChar?.mal_id ? "MAL Entry" : "Unknown Series",
          rarity: rarity,
          value: rarity === "SSR" ? 5500 : rarity === "SR" ? 2500 : 1000,
          source: "jikan",
        };
      }
    }
  } catch (e) {
    logError("[fetchRandomAniList] Jikan error:", e);
  }

  // Fallback: generar un personaje "fantasma" con nombre/series aleatorios
  // para que el roll nunca se rompa completamente.
  const fakeNames = ["Estrella", "Lumin", "Veil", "Sombra", "Nocturne", "Astra", "Nebula", "Sol"];
  const fakeSeries = ["Anime Unknown", "Serie Misteriosa", "Dimensions Ocultas", "Regnum Fantasy"];
  const name = fakeNames[Math.floor(Math.random() * fakeNames.length)];
  const series = fakeSeries[Math.floor(Math.random() * fakeSeries.length)];
  const r = Math.random() * 100;
  let rarity;
  if (r < 5) rarity = "SSR";
  else if (r < 30) rarity = "SR";
  else rarity = "R";

  return {
    id: Date.now() + Math.random(),
    name: name,
    series: series,
    rarity: rarity,
    value: rarity === "SSR" ? 5500 : rarity === "SR" ? 2500 : 1000,
    source: "fallback",
  };
}
const ROLL_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutos entre rolls, por usuario (separado por comando: !rw, !waifu y !neko tienen cada uno el suyo)

// ── Economía del claim (para que reclamar tenga sentido) ─────────────────────
// Primer reclamo: bonus de coins según rareza + el personaje entra al harem.
// Duplicado: no se pierde el roll → se convierte en coins (% del valor).
// Colección: el harem suma valor total (reventa / prestigio / robos).
const CLAIM_FIRST_BONUS = { SSR: 350, SR: 120, R: 40 }; // coins al primer claim
const DUPLICATE_REFUND_RATE = { SSR: 0.45, SR: 0.35, R: 0.25 }; // % del value del char
const CLAIM_WINDOW_MS = 5 * 60 * 1000; // tiempo para reclamar tras el roll

// ── Premium (sub-bot) ─────────────────────────────────────────────────────────
// main.js registra un checker con setPremiumChecker. Beneficios:
// - Cooldown de roll de 1 min (en vez de 3)
// - Costo de roll reducido (250 en vez de 500)
// - 10 min para reclamar (en vez de 5)
// - Suerte: cada roll sortea 2 personajes y te quedas con el de mayor rareza
// - Bonus de primer claim ×1.5 y duplicados que devuelven +25% más coins
// - 1 roll gratis cada 24h (global por usuario)
const PREMIUM_ROLL = {
  cooldownMs: 1 * 60 * 1000,
  cost: 250,
  claimWindowMs: 10 * 60 * 1000,
  luckRolls: 2,
  claimBonusMult: 1.5,
  duplicateRefundMult: 1.25,
  freeRollEveryMs: 24 * 60 * 60 * 1000,
};
let _premiumChecker = null;
function setPremiumChecker(fn) {
  _premiumChecker = typeof fn === "function" ? fn : null;
}
function isPremiumSock(sock) {
  try {
    return Boolean(_premiumChecker && _premiumChecker(sock));
  } catch {
    return false;
  }
}
function getRollCooldownMs(sock) {
  return isPremiumSock(sock) ? PREMIUM_ROLL.cooldownMs : ROLL_COOLDOWN_MS;
}
function getRollCost(sock) {
  return isPremiumSock(sock) ? PREMIUM_ROLL.cost : ROLL_COST;
}
function getClaimWindowMs(sock) {
  return isPremiumSock(sock) ? PREMIUM_ROLL.claimWindowMs : CLAIM_WINDOW_MS;
}
// Bonus de primer claim (premium ×1.5) y % de reembolso por duplicado (premium ×1.25)
function claimBonusFor(char, sock) {
  const base = CLAIM_FIRST_BONUS[char.rarity] || CLAIM_FIRST_BONUS.R;
  return isPremiumSock(sock) ? Math.floor(base * PREMIUM_ROLL.claimBonusMult) : base;
}
function duplicateRateFor(char, sock) {
  const base = DUPLICATE_REFUND_RATE[char.rarity] || 0.25;
  return isPremiumSock(sock) ? base * PREMIUM_ROLL.duplicateRefundMult : base;
}
// Premium: "ventaja de suerte" — se sortean N personajes y se queda el de mayor rareza.
const RARITY_RANK = { R: 1, SR: 2, SSR: 3 };
function pickWithLuck(sock, rollFn) {
  const first = rollFn();
  if (!first || !isPremiumSock(sock)) return first;
  let best = first;
  for (let i = 1; i < PREMIUM_ROLL.luckRolls; i++) {
    const c = rollFn();
    if (c && (RARITY_RANK[c.rarity] || 0) > (RARITY_RANK[best.rarity] || 0)) best = c;
  }
  return best;
}
// Premium: 1 roll gratis cada 24h. Se guarda en el usuario de economía (global,
// no por grupo) para que no se pueda cobrar uno en cada chat.
function freeRollReady(ecoUser, sock) {
  return isPremiumSock(sock) && (Date.now() - (Number(ecoUser.lastFreeRollAt) || 0)) >= PREMIUM_ROLL.freeRollEveryMs;
}

// ── Pools temáticos de !waifu y !neko ────────────────────────────────────────
// Antes, !waifu y !neko solo mandaban una imagen aleatoria de Pinterest sin
// ningún personaje asociado (no se podían reclamar). Ahora tiran un
// personaje real, igual que !rw, pero de un pool filtrado: solo personajes
// femeninos de CHARACTERS_DB para !waifu, y un pool aparte de "catgirls" /
// nekomimi para !neko (no hay ninguno en CHARACTERS_DB todavía).
const WAIFU_CHAR_IDS = [
  2, 6, 10, 16, 20, 22, 25, 26, 29, 31, 32, 33, 39, 40, 44, 48, 50, 55, 57,
  58, 61, 66, 67, 78, 80, 81, 83, 84, 85,
  // ampliación
  89, 90, 91, 93, 94, 95, 96, 97, 98, 99, 100, 101, 103, 105, 106, 109, 110,
  111, 113, 115, 116, 118, 119, 120, 121, 122, 123, 125, 126, 128, 129, 132,
  137, 138, 139, 140, 142, 144, 146, 147, 148, 149, 150, 151, 152, 153, 155,
  156, 157, 158, 159, 160, 162,
];

const NEKO_CHARACTERS_DB = [
  { id: 201, name: "Yoruichi Shihouin", series: "Bleach", rarity: "SSR", value: 5500 },
  { id: 202, name: "Blair", series: "Soul Eater", rarity: "SR", value: 2400 },
  { id: 203, name: "Ruri Gokou", series: "Oreimo", rarity: "SR", value: 2300 },
  { id: 204, name: "Felicia", series: "Darkstalkers", rarity: "SR", value: 2200 },
  { id: 205, name: "Himari Noihara", series: "Omamori Himari", rarity: "R", value: 1200 },
  { id: 206, name: "Kaenbyou Rin", series: "Touhou Project", rarity: "SR", value: 2400 },
  { id: 207, name: "Neko Musume", series: "GeGeGe no Kitaro", rarity: "R", value: 1000 },
  { id: 208, name: "Ichigo Momomiya", series: "Tokyo Mew Mew", rarity: "SR", value: 2300 },
  { id: 209, name: "Neko-Arc", series: "Tsukihime", rarity: "SR", value: 2200 },
  { id: 210, name: "Chocola", series: "Nekopara", rarity: "SR", value: 2400 },
  { id: 211, name: "Vanilla", series: "Nekopara", rarity: "SR", value: 2400 },
  { id: 212, name: "Azuki", series: "Nekopara", rarity: "R", value: 1100 },
  { id: 213, name: "Cinnamon", series: "Nekopara", rarity: "R", value: 1100 },
  { id: 214, name: "Coconut", series: "Nekopara", rarity: "R", value: 1000 },
  { id: 215, name: "Maple", series: "Nekopara", rarity: "R", value: 1000 },
  { id: 216, name: "Tsubasa Hanekawa", series: "Monogatari", rarity: "SSR", value: 5200 },
  { id: 217, name: "Kyaru", series: "Princess Connect! Re:Dive", rarity: "SR", value: 2400 },
  { id: 218, name: "Kuroka", series: "High School DxD", rarity: "SR", value: 2400 },
  { id: 219, name: "Koneko Toujou", series: "High School DxD", rarity: "SR", value: 2300 },
];

// ── Catálogo ampliado (lib/gachaCatalogExtra.js) ─────────────────────
// Se une a los catálogos base sin tocar los ids existentes.
const EXTRA_CATALOG = require("./lib/gachaCatalogExtra");
CHARACTERS_DB.push(...EXTRA_CATALOG.main);
NEKO_CHARACTERS_DB.push(...EXTRA_CATALOG.neko);
WAIFU_CHAR_IDS.push(...EXTRA_CATALOG.waifuIds);
const WAIFU_ID_SET = new Set(WAIFU_CHAR_IDS); // búsqueda O(1) en cada tirada
const CLAIM_COST = 0;
const SALE_MIN_PRICE = 2000;
const SALE_MAX_PRICE = 100_000_000;
const SALE_EXPIRY_MS = 3 * 24 * 60 * 60 * 1000; // 3 días
const ROB_COOLDOWN_MS = 3 * 60 * 60 * 1000;      // 3 horas
const ROB_VICTIM_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 1 vez por víctima cada 24h
const ROB_SUCCESS_RATE = 0.4;

// ── Helpers de archivo ────────────────────────────────────────────────────────
// BUG FIX (crítico): igual que en economy.js — readFileSync/writeFileSync
// síncronos en cada tirada de gacha bloqueaban todo el proceso (incluida
// la conexión de WhatsApp) mientras el archivo crecía, pudiendo dejar el
// bot "vivo" en consola pero sin responder nunca más. Cache en memoria +
// escritura asíncrona encolada.
let _gachaCache = null;
let _gachaWriteQueue = Promise.resolve();

function loadGacha() {
  if (_gachaCache) return _gachaCache;
  try {
    if (!fs.existsSync(path.dirname(GACHA_FILE))) {
      fs.mkdirSync(path.dirname(GACHA_FILE), { recursive: true });
    }
    if (!fs.existsSync(GACHA_FILE)) {
      fs.writeFileSync(GACHA_FILE, JSON.stringify({ users: {}, shop: [], lastRolls: {} }, null, 2));
    }
    _gachaCache = JSON.parse(fs.readFileSync(GACHA_FILE, "utf-8"));
  } catch {
    _gachaCache = { users: {}, shop: [], lastRolls: {} };
  }
  return _gachaCache;
}

// RENDIMIENTO: escrituras agrupadas (máx. 1 cada 2 s) en vez de una por cambio.
let _gachaSaver = null;
function saveGacha(data) {
  _gachaCache = data;
  if (!_gachaSaver) _gachaSaver = require("./lib/debouncedSave").createDebouncedSaver(GACHA_FILE, { label: "gacha.json" });
  _gachaSaver.schedule(data);
}
// v2.6.117 · Guardado inmediato para operaciones de dinero (reembolsos):
// sin esto, un reinicio duro dentro de la ventana de debounce (2 s)
// revivía el roll ya reembolsado desde el archivo.
function saveGachaNow(data) {
  saveGacha(data);
  try { _gachaSaver.flushSync(); } catch (_) {}
}

function getUser(data, userId, groupId) {
  const key = `${userId}:${groupId}`;
  if (!data.users[key]) {
    data.users[key] = {
      userId, groupId,
      harem: [],       // personajes reclamados
      coins: 0,
      votes: {},       // votos por personaje
      favorito: null,
      claimMsg: null,
      lastRobAt: 0,
      robVictims: {},  // { victimKey: timestamp }
    };
  }
  return data.users[key];
}

// Garantía: tras PITY_ROLLS - 1 tiradas seguidas en R, la siguiente es SR o mejor.
const PITY_ROLLS = 15;
function rollFromRarity(pool) {
  const rare = pool.filter((c) => c.rarity !== "R");
  const list = rare.length ? rare : CHARACTERS_DB.filter((c) => c.rarity !== "R");
  return list[Math.floor(Math.random() * list.length)];
}
function withPity(user, char, rollRare) {
  const result = char.rarity === "R" && (user.pity || 0) >= PITY_ROLLS - 1 ? rollRare() : char;
  user.pity = result.rarity === "R" ? (user.pity || 0) + 1 : 0;
  return result;
}
function rollExtraLines(data, user, char) {
  const owners = Object.values(data.users || {}).filter((u) => (u.harem || []).some((h) => h.id === char.id)).length;
  return (owners ? `☆ Lo tienen ⋆ ${owners}` : "☆ ¡Nadie lo tiene todavía!") +
    `\n☆ SR+ garantizado en ⋆ ${PITY_ROLLS - (user.pity || 0)} tiradas`;
}

function rollCharacter() {
  const rand = Math.random() * 100;
  let rarity;
  if (rand < RARITY_RATES.SSR) rarity = "SSR";
  else if (rand < RARITY_RATES.SSR + RARITY_RATES.SR) rarity = "SR";
  else rarity = "R";
  const pool = CHARACTERS_DB.filter(c => c.rarity === rarity);
  return pool[Math.floor(Math.random() * pool.length)];
}

// Igual que rollCharacter() pero sobre un pool arbitrario (usado por
// !waifu/!neko con sus pools filtrados). Si el pool no tiene ningún
// personaje de la rareza sorteada, cae a elegir de todo el pool para no
// romper el roll. Opcionalmente, si filtered sigue vacío, usa
// fetchRandomAniList como respaldo dinámico.
function rollFromPool(pool, useAniListFallback = false) {
  const rand = Math.random() * 100;
  let rarity;
  if (rand < RARITY_RATES.SSR) rarity = "SSR";
  else if (rand < RARITY_RATES.SSR + RARITY_RATES.SR) rarity = "SR";
  else rarity = "R";
  let filtered = pool.filter(c => c.rarity === rarity);
  if (!filtered.length) {
    if (useAniListFallback) {
      // Usar fetchRandomAniList como respaldo cuando el pool no tiene
      // personajes de la rareza sorteada (por ejemplo, pools temáticos
      // muy pequeños o recién cargados).
      return fetchRandomAniList();
    }
    filtered = pool;
  }
  return filtered[Math.floor(Math.random() * filtered.length)];
}

// Todos los personajes (general + neko): usado por búsquedas, series y votos.
function allCharacters() {
  return [...CHARACTERS_DB, ...NEKO_CHARACTERS_DB, ...anilist.all()];
}

function findChar(name) {
  return allCharacters().find(c => c.name.toLowerCase() === name.toLowerCase());
}

/** Puntuación de coincidencia: prioriza nombre exacto o palabra completa (Madara → Madara Uchiha). */
function scoreCharMatch(char, q) {
  const name = String(char.name || "").toLowerCase();
  const series = String(char.series || "").toLowerCase();
  const parts = name.split(/[\s\-_'.]+/).filter(Boolean);
  if (name === q) return 100;
  if (parts.some((p) => p === q)) return 90; // "madara", "shidou"
  if (name.startsWith(q + " ") || name.startsWith(q)) return 75;
  if (parts.some((p) => p.startsWith(q))) return 55;
  if (name.includes(q)) return 40;
  if (series === q || series.includes(q)) return 25;
  // "nombre serie" completo
  if (`${name} ${series}`.includes(q)) return 35;
  return 0;
}

function findCharMatches(query, limit = 10) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  return allCharacters()
    .map((c) => ({ c, score: scoreCharMatch(c, q) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || String(a.c.name).localeCompare(b.c.name))
    .slice(0, limit)
    .map((x) => x.c);
}

function findCharFuzzy(name) {
  const matches = findCharMatches(name, 5);
  if (!matches.length) return null;
  // Si el mejor es claramente único (o empate del mismo personaje), úsalo
  return matches[0];
}

function searchChars(query, limit = 12) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const scored = findCharMatches(q, limit);
  if (scored.length) return scored;
  return allCharacters()
    .filter((c) => c.name.toLowerCase().includes(q) || (c.series || "").toLowerCase().includes(q))
    .slice(0, limit);
}

/** Fuerza el siguiente !rw de un chat. Se consume al usarse. */
function setForcedRoll(chatId, char) {
  const data = loadGacha();
  if (!data.forcedRolls) data.forcedRolls = {};
  data.forcedRolls[chatId] = {
    char: { id: char.id, name: char.name, series: char.series, rarity: char.rarity, value: char.value },
    setAt: Date.now(),
  };
  saveGacha(data);
  return data.forcedRolls[chatId];
}

function clearForcedRoll(chatId) {
  const data = loadGacha();
  if (!data.forcedRolls) data.forcedRolls = {};
  const had = !!data.forcedRolls[chatId];
  delete data.forcedRolls[chatId];
  if (had) saveGacha(data);
  return had;
}

function peekForcedRoll(chatId) {
  const data = loadGacha();
  return data.forcedRolls?.[chatId] || null;
}

function consumeForcedRoll(chatId) {
  const data = loadGacha();
  const entry = data.forcedRolls?.[chatId];
  if (!entry) return null;
  delete data.forcedRolls[chatId];
  saveGacha(data);
  return entry.char;
}

async function cmdSetRw(sock, msg, from, args) {
  const query = args.join(" ").trim();
  if (!query) {
    const current = peekForcedRoll(from);
    let text =
      `🎯 *Forzar personaje (owner principal)*\n\n` +
      `El roll normal (\`!rw\`, \`!waifu\`, \`!neko\`) sigue aleatorio.\n` +
      `Con esto eliges el personaje del *próximo* roll de este chat.\n\n` +
      `Uso:\n` +
      `• \`!setrw <nombre>\` — fuerza el próximo roll\n` +
      `• \`!clearrw\` — quita el forzado\n` +
      `• \`!searchrw <texto>\` — buscar en el catálogo\n\n`;
    if (current?.char) {
      text += `📌 Forzado actual: *${current.char.name}* (${current.char.rarity}) — ${current.char.series}`;
    } else {
      text += `📌 No hay personaje forzado en este chat.`;
    }
    return sock.sendMessage(from, { text }, { quoted: msg });
  }

  if (!findChar(query)) await anilist.search(query);
  const matches = findCharMatches(query, 8);
  if (!matches.length) {
    return sock.sendMessage(from, {
      text:
        `❌ No encontré *${query}* en el catálogo.\n` +
        `Prueba \`!searchrw ${query}\` o el nombre completo en inglés/romaji.\n` +
        `Ej: \`!setrw Madara Uchiha\` · \`!setrw Ryusei Shidou\``,
    }, { quoted: msg });
  }

  // Si hay varios con buena puntuación y el query es corto, pedir nombre completo
  const topScore = scoreCharMatch(matches[0], query.toLowerCase());
  const close = matches.filter((c) => scoreCharMatch(c, query.toLowerCase()) >= Math.min(90, topScore));
  if (close.length > 1 && query.trim().split(/\s+/).length < 2) {
    return sock.sendMessage(from, {
      text:
        `🔎 Hay *${close.length}* resultados para *${query}*:\n\n` +
        close.map((c, i) => `${i + 1}. *${c.name}* — ${c.series} (${c.rarity})`).join("\n") +
        `\n\nUsa el nombre completo:\n\`!setrw ${close[0].name}\``,
    }, { quoted: msg });
  }

  const char = matches[0];
  setForcedRoll(from, char);
  await sock.sendMessage(from, {
    text:
      `✅ Próximo *!rw* / *!waifu* / *!neko* de este chat será:\n` +
      `☆ *${char.name}*\n` +
      `☆ ${char.series}\n` +
      `☆ ${char.rarity} · ${char.value} coins\n\n` +
      `_Se consume al hacer cualquiera de esos comandos. Cancela con !clearrw_`,
  }, { quoted: msg });
}

async function cmdClearRw(sock, msg, from) {
  const had = clearForcedRoll(from);
  await sock.sendMessage(from, {
    text: had ? "✅ Forzado eliminado en este chat. Los rolls vuelven a ser aleatorios." : "ℹ️ No había ningún forzado activo aquí.",
  }, { quoted: msg });
}

async function cmdSearchRw(sock, msg, from, args) {
  const query = args.join(" ").trim();
  if (!query) {
    return sock.sendMessage(from, { text: "❌ Uso: `!searchrw <nombre o serie>`" }, { quoted: msg });
  }
  await anilist.search(query);
  const results = searchChars(query, 15);
  if (!results.length) {
    return sock.sendMessage(from, { text: `🔍 Sin resultados para *${query}*.` }, { quoted: msg });
  }
  let text = `🔍 *Resultados* (${results.length})\n\n`;
  results.forEach((c, i) => {
    text += `${i + 1}. *${c.name}* — ${c.series} (${c.rarity})\n`;
  });
  text += `\nUsa \`!setrw <nombre>\` para forzarlo.`;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

// Imagen del personaje: usa AniList como fuente PRINCIPAL. Es una API GraphQL
// gratuita, sin API key, sin rate-limit agresivo y mucho más estable que Jikan
// (que tiene bugs abiertos frecuentes) y que el scraping de DuckDuckGo (que se
// rompe cada vez que ellos cambian su HTML interno).
//
// MEJORA: además del nombre, ahora se pide media.nodes.title (las series en
// las que aparece el personaje) para poder verificar contra `series` y evitar
// devolver la imagen de un personaje homónimo de otra franquicia distinto al
// que tiramos en el roll (ej. nombres cortos/comunes que existen en varias
// series). Si no hay ninguna coincidencia razonable, se descarta el resultado
// y se sigue con el siguiente proveedor (Jikan) en vez de arriesgar una
// imagen del personaje equivocado.
function seriesLooksRelated(expectedSeries, mediaTitles) {
  if (!expectedSeries || !mediaTitles?.length) return true; // sin datos suficientes: no bloquear
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
  const expected = norm(expectedSeries);
  return mediaTitles.some((t) => {
    const title = norm(t);
    return title && (title.includes(expected) || expected.includes(title));
  });
}

async function fetchCharImageFromAniList(charName, series) {
  try {
    const query = `
      query ($search: String) {
        Character(search: $search) {
          image { large medium }
          media(perPage: 5) { nodes { title { romaji english } } }
        }
      }
    `;
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ query, variables: { search: charName } }),
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const char = json?.data?.Character;
    const img = char?.image;
    const imgUrl = img?.large || img?.medium || null;
    if (!imgUrl) return null;

    const mediaTitles = (char?.media?.nodes || [])
      .flatMap((n) => [n?.title?.romaji, n?.title?.english])
      .filter(Boolean);
    if (!seriesLooksRelated(series, mediaTitles)) {
      logError(`[AniList] Personaje "${charName}" encontrado pero ninguna de sus series (${mediaTitles.join(", ") || "?"}) coincide con "${series}" esperado. Se descarta y se prueba el siguiente proveedor.`);
      return null;
    }
    return imgUrl;
  } catch (e) {
    logError("[AniList] Error buscando imagen de personaje:", e);
    return null;
  }
}

// Imagen del personaje: usa Jikan (API pública y estable basada en MyAnimeList)
// como respaldo si AniList no encuentra el personaje.
// BUG FIX (calidad de imagen baja): se estaba pidiendo images.jpg.image_url,
// que en Jikan v4 es la miniatura reducida (~225px de ancho). Jikan expone
// además images.jpg.large_image_url con la versión a resolución completa del
// character art de MAL — se prioriza esa, cayendo a image_url solo si por
// algún motivo la variante grande no viene en la respuesta.
async function fetchCharImageFromJikan(charName) {
  try {
    const url = `https://api.jikan.moe/v4/characters?q=${encodeURIComponent(charName)}&limit=1`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const char = json?.data?.[0];
    return (
      char?.images?.jpg?.large_image_url ||
      char?.images?.webp?.large_image_url ||
      char?.images?.jpg?.image_url ||
      char?.images?.webp?.image_url ||
      null
    );
  } catch (e) {
    logError("[Jikan] Error buscando imagen de personaje:", e);
    return null;
  }
}

// Último respaldo: búsqueda de imágenes de DuckDuckGo (frágil, solo se usa si
// ni AniList ni Jikan encontraron nada).
async function fetchCharImageFromDuckDuckGo(charName, series) {
  try {
    const query = `${charName} ${series} anime`;
    const ddgRes = await fetch("https://duckduckgo.com/", {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    const html = await ddgRes.text();
    const m = html.match(/vqd=([\d-]+)/);
    if (!m) return null;
    const token = m[1];
    const imgRes = await fetch(
      `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${token}&f=,,,,,&p=1`,
      { headers: { "User-Agent": "Mozilla/5.0", "Referer": "https://duckduckgo.com/" } }
    );
    if (!imgRes.ok) return null;
    const json = await imgRes.json();
    return json?.results?.[0]?.image || null;
  } catch { return null; }
}

// ── !rw: imagen del personaje, vía Pinterest (alyacore) ─────────────────────
// Función dedicada y aislada: solo la usa fetchCharImageFromPinterest / !rw.
// Si algo cambia acá (formato de respuesta, límites, etc.) NO afecta a !waifu.
async function pinterestSearchForChar(query) {
  const hd = (list) =>
    (Array.isArray(list) ? list : [])
      .map((it) => (typeof it === "string" ? it : it?.hd || it?.image || it?.url || it?.thumbnail))
      .filter((u) => typeof u === "string" && /^https?:\/\/i\.pinimg\.com\//i.test(u))
      // miniaturas (236x, 474x…) → versión de 736px
      .map((u) => u.replace(/\/(60x60|75x75_RS|136x136|170x|236x|474x|564x)\//, "/736x/"));
  const must = (urls) => {
    if (!urls.length) throw new Error("sin resultados de Pinterest");
    return urls;
  };

  const viaApi = async () => must(hd(await esdeath.pinterestSearch(query)));
  const viaAlyacore = async () => {
    const aly = require("./lib/alyacoreDl");
    const key = aly.getAlyacoreKeys()[0];
    if (!key) throw new Error("sin key");
    const res = await fetch(
      `${aly.API_BASE}/search/pinterest?query=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}`,
      { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8000) }
    );
    const json = await res.json();
    return must(hd(json?.data || json?.result || json?.results || json));
  };

  // Las dos fuentes en paralelo: gana la primera con resultados
  try {
    return await Promise.any([viaApi(), viaAlyacore()]);
  } catch (e) {
    console.warn("[pinterest] sin imágenes:", (e.errors || [e]).map((x) => x.message).join(" | "));
    return [];
  }
}

// Usada por !rw: busca la imagen de un personaje puntual.
async function fetchCharImageFromPinterest(charName, series) {
  const images = await pinterestSearchForChar(`${charName} ${series} anime`);
  return images[0] || null;
}

// ── !waifu: imagen aleatoria, vía Pinterest (alyacore) ───────────────────────
// Función dedicada y aislada: solo la usa fetchRandomWaifuFromPinterest / !waifu.
// Duplicada a propósito respecto a la de !rw para que ambos comandos sean
// 100% independientes: si alyacore cambia algo que rompe a uno, el otro
// sigue funcionando sin verse afectado.
async function pinterestSearchForWaifu(query) {
  return pinterestSearchForChar(query);
}

// Fallback exclusivo de !waifu cuando Pinterest no trae nada (key inválida,
// cuota agotada, sin resultados, etc). waifu.im es gratis, sin key y estable.
async function fetchWaifuImFallback() {
  try {
    const res = await fetch(`https://api.waifu.im/search?included_tags=waifu&is_nsfw=false`, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.images?.[0]?.url || null;
  } catch (error) {
    logError("[waifu/waifu.im-fallback] Error:", error);
    return null;
  }
}

// Usada por !waifu: consultas genéricas + elección al azar entre TODOS los
// resultados, para que cada roll traiga una imagen distinta.
const RANDOM_WAIFU_QUERIES = [
  "anime waifu",
  "anime girl aesthetic",
  "anime girl art",
  "cute anime girl",
  "waifu wallpaper",
  "anime girl wallpaper hd",
  "anime girl portrait",
  "kawaii anime girl",
  "anime girl school uniform",
  "anime girl kimono",
  "anime girl blue hair",
  "anime girl pink hair",
  "anime girl silver hair",
  "anime girl winter",
  "anime girl fanart",
  "anime girl smile",
  "anime girl night sky",
];

// Segundo respaldo, independiente de waifu.im: nekos.best (misma fuente que
// ya usa !neko en main.js, pero duplicada aquí para no depender de ese
// archivo — así !waifu sigue funcionando aunque algo en main.js cambie).
async function fetchNekosBestWaifuFallback() {
  try {
    const res = await fetch("https://nekos.best/api/v2/waifu", {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.results?.[0]?.url || null;
  } catch (error) {
    logError("[waifu/nekosbest-fallback] Error:", error);
    return null;
  }
}

// ── Respaldos extra (gratis, sin key) para !rw / !waifu / !neko ───────────────
// Cada función devuelve una URL de imagen o null (nunca lanza). Son
// independientes entre sí: si una API se cae, simplemente se pasa a la
// siguiente de la cadena.
async function fetchJsonSafe(url, { headers = {}, timeoutMs = 5500, tag = "backup" } = {}) {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json", ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (error) {
    logError(`[gacha/${tag}] Error:`, error);
    return null;
  }
}

// waifu.pics — solo SFW. category: "waifu" | "neko"
async function fetchWaifuPicsImage(category) {
  const json = await fetchJsonSafe(`https://api.waifu.pics/sfw/${category}`, { tag: `waifu.pics/${category}` });
  return typeof json?.url === "string" ? json.url : null;
}

// nekos.best — category: "neko" | "waifu"
async function fetchNekosBestImage(category) {
  const json = await fetchJsonSafe(`https://nekos.best/api/v2/${category}`, { tag: `nekos.best/${category}` });
  return json?.results?.[0]?.url || null;
}

// nekosia.cat — chicas-gato. Se descarta cualquier imagen que no venga
// marcada como "safe". Se prefiere la versión comprimida (pesa mucho menos).
async function fetchNekosiaCatgirl() {
  const json = await fetchJsonSafe("https://api.nekosia.cat/api/v1/images/catgirl", { tag: "nekosia" });
  if (!json || json.success === false) return null;
  if (json.rating && json.rating !== "safe") return null;
  return json.image?.compressed?.url || json.image?.original?.url || null;
}

// Kitsu — arte por nombre de personaje (respaldo de !rw/!waifu/!neko).
// Solo se acepta si el nombre devuelto se parece al buscado, para no
// mostrar el personaje equivocado.
async function fetchCharImageFromKitsu(charName) {
  const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const wanted = norm(charName);
  if (!wanted) return null;
  const json = await fetchJsonSafe(
    `https://kitsu.io/api/edge/characters?filter%5Bname%5D=${encodeURIComponent(charName)}&page%5Blimit%5D=3`,
    { headers: { Accept: "application/vnd.api+json" }, tag: "kitsu" }
  );
  const list = Array.isArray(json?.data) ? json.data : [];
  for (const it of list) {
    const a = it?.attributes || {};
    const got = norm(a.canonicalName || a.name);
    const url = a.image?.original || a.image?.large || null;
    if (url && got && (got.includes(wanted) || wanted.includes(got))) return url;
  }
  return null;
}

// Prueba varias fuentes en orden y devuelve la primera URL que exista.
async function firstImageUrl(getters) {
  for (const get of getters) {
    try {
      const url = await get();
      if (url) return url;
    } catch (error) {
      logError("[gacha/backup-chain] Error:", error);
    }
  }
  return null;
}

/**
 * Carrera en paralelo: la primera URL válida gana.
 * Mucho más rápido que probar fuentes en serie (antes podían sumar 30–60s).
 * overallMs = tiempo máximo total de la carrera.
 */
async function raceImageUrl(getters, overallMs = 9000) {
  if (!getters.length) return null;
  return await new Promise((resolve) => {
    let settled = false;
    let pending = getters.length;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, overallMs);

    for (const get of getters) {
      Promise.resolve()
        .then(() => get())
        .then((url) => {
          if (settled) return;
          if (url) {
            settled = true;
            clearTimeout(timer);
            resolve(url);
          } else {
            pending -= 1;
            if (pending <= 0 && !settled) {
              settled = true;
              clearTimeout(timer);
              resolve(null);
            }
          }
        })
        .catch(() => {
          if (settled) return;
          pending -= 1;
          if (pending <= 0 && !settled) {
            settled = true;
            clearTimeout(timer);
            resolve(null);
          }
        });
    }
  });
}

// Descarga una imagen y la valida (tipo y tamaño). null si no sirve.
// Timeout 10s (antes 15s) para no colgar el roll.
async function downloadImage(url) {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    // Rechazar miniaturas muy chicas (< 8KB suele ser thumb basura)
    if (buffer.length < 8000) return null;
    const ct = (res.headers?.get?.("content-type") || "").split(";")[0].trim();
    if (ct && !ct.startsWith("image/")) return null;
    return { buffer, mimetype: ct || "image/jpeg" };
  } catch (error) {
    logError("[gacha/download-image] Error:", error);
    return null;
  }
}

// Imagen para un roll — optimizado:
//  1) Fuentes de personaje en paralelo (AniList/Jikan/Kitsu/Pinterest)
//  2) Si fallan, respaldos temáticos en paralelo (waifu.pics, nekos.best…)
//  3) Descarga validada (mín. 8KB) para evitar thumbs de mala calidad
async function resolveRollImage(label, char, fallbackGetters = []) {
  if (char.image) {
    const own = await downloadImage(char.image); // retrato oficial de AniList
    if (own) return own;
  }
  // Fase 1: Pinterest primero (mejor fanart), luego APIs de ficha en paralelo
  const pinFirst = await raceImageUrl(
    [() => fetchCharImageFromPinterest(char.name, char.series)],
    9000
  );
  if (pinFirst) {
    const img = await downloadImage(pinFirst);
    if (img) {
      console.log(`[${label}] Personaje: ${char.name} -> Pinterest: ${pinFirst}`);
      return img;
    }
  }

  const charUrl = await raceImageUrl(
    [
      () => fetchCharImageFromAniList(char.name, char.series),
      () => fetchCharImageFromJikan(char.name),
      () => fetchCharImageFromKitsu(char.name),
    ],
    7000
  );
  if (charUrl) {
    const img = await downloadImage(charUrl);
    if (img) {
      console.log(`[${label}] Personaje: ${char.name} -> imagen HQ: ${charUrl}`);
      return img;
    }
  }

  // Fase 2: respaldos temáticos (rápidos)
  if (fallbackGetters.length) {
    const fbUrl = await raceImageUrl(fallbackGetters, 7000);
    if (fbUrl) {
      const img = await downloadImage(fbUrl);
      if (img) {
        console.log(`[${label}] Personaje: ${char.name} -> fallback: ${fbUrl}`);
        return img;
      }
    }
  }

  // Fase 3: último recurso DuckDuckGo (más lento, solo si nada más sirvió)
  try {
    const ddg = await fetchCharImageFromDuckDuckGo(char.name, char.series);
    if (ddg) {
      const img = await downloadImage(ddg);
      if (img) {
        console.log(`[${label}] Personaje: ${char.name} -> DDG: ${ddg}`);
        return img;
      }
    }
  } catch (error) {
    logError(`[${label}] DDG:`, error);
  }

  console.log(`[${label}] Personaje: ${char.name} -> imagen: NO ENCONTRADA`);
  return null;
}

// BUG FIX: !waifu solo tenía UNA fuente principal (Pinterest/alyacore, con
// una sola consulta) y UN único respaldo (waifu.im). Si alyacore fallaba
// (key compartida saturada, timeout, etc.) o waifu.im bloqueaba la
// petición, el comando no tenía a dónde más ir y devolvía "No pude
// obtener una imagen" — lo que pasaba muy seguido según reportaron los
// usuarios. Ahora: (1) Pinterest reintenta con una SEGUNDA consulta al
// azar antes de rendirse, y (2) hay un tercer respaldo independiente
// (nekos.best) además de waifu.im, así que hacen falta 4 fallos seguidos
// (2 intentos de Pinterest + waifu.im + nekos.best) para que el comando
// falle de verdad.
async function fetchRandomWaifuFromPinterest() {
  // PRIORIDAD: Pinterest (Alyacore) — mejor calidad y variedad
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const query = RANDOM_WAIFU_QUERIES[Math.floor(Math.random() * RANDOM_WAIFU_QUERIES.length)];
      const images = await pinterestSearchForWaifu(query);
      const good = (images || []).filter((u) => u && !/\/\d+x\d+\//.test(u));
      const pool = good.length ? good : images;
      if (pool && pool.length) return pool[Math.floor(Math.random() * pool.length)];
    } catch (error) {
      /* soft */
    }
  }

  // Respaldo: APIs rápidas
  const fast = await raceImageUrl(
    [
      () => fetchWaifuPicsImage("waifu"),
      () => fetchNekosBestImage("waifu"),
      fetchWaifuImFallback,
      fetchNekosBestWaifuFallback,
    ],
    5000
  );
  if (fast) return fast;

  try {
    const optiQuery = RANDOM_WAIFU_QUERIES[Math.floor(Math.random() * RANDOM_WAIFU_QUERIES.length)];
    const res = await callOptiShield("pinterestSearch", optiQuery, 12);
    const list = res?.results || res?.result || [];
    const images = Array.isArray(list)
      ? list.map((it) => it?.hd || it?.image || it?.url || it?.link || null).filter(Boolean)
      : [];
    if (images.length) return images[Math.floor(Math.random() * images.length)];
  } catch (_) {}
  return null;
}

// Usada por !neko: mismo mecanismo que fetchRandomWaifuFromPinterest, pero
// con búsquedas propias de "neko" (chicas-gato anime) para que Pinterest
// devuelva algo del tema correcto en vez de waifus genéricas. Se puso como
// PRIMERA fuente de !neko (antes de waifu.pics/nekos.best/waifu.im), a
// pedido explícito, igual que Pinterest ya es la primera fuente de !waifu.
const RANDOM_NEKO_QUERIES = [
  "anime neko girl",
  "catgirl anime",
  "anime cat ears girl",
  "neko anime aesthetic",
  "kemonomimi anime girl",
  "neko girl wallpaper",
  "cute catgirl art",
  "anime cat girl maid",
  "neko girl white hair",
  "catgirl pink hair anime",
  "anime cat ears fanart",
  "chibi neko girl",
  "neko girl hoodie anime",
  "catgirl kawaii aesthetic",
  "anime girl cat tail",
];

async function fetchRandomNekoFromPinterest() {
  // PRIORIDAD: Pinterest (Alyacore) — neko / catgirl
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const query = RANDOM_NEKO_QUERIES[Math.floor(Math.random() * RANDOM_NEKO_QUERIES.length)];
      const images = await pinterestSearchForWaifu(query);
      const good = (images || []).filter((u) => u && !/\/\d+x\d+\//.test(u));
      const pool = good.length ? good : images;
      if (pool && pool.length) return pool[Math.floor(Math.random() * pool.length)];
    } catch (_) {}
  }

  const fast = await raceImageUrl(
    [
      () => fetchWaifuPicsImage("neko"),
      () => fetchNekosBestImage("neko"),
      fetchNekosiaCatgirl,
    ],
    5000
  );
  if (fast) return fast;

  try {
    const optiQuery = RANDOM_NEKO_QUERIES[Math.floor(Math.random() * RANDOM_NEKO_QUERIES.length)];
    const res = await callOptiShield("pinterestSearch", optiQuery, 12);
    const list = res?.results || res?.result || [];
    const images = Array.isArray(list)
      ? list.map((it) => it?.hd || it?.image || it?.url || it?.link || null).filter(Boolean)
      : [];
    if (images.length) return images[Math.floor(Math.random() * images.length)];
  } catch (_) {}
  return null;
}

// Cadena de personaje: calidad primero (AniList/Jikan) en paralelo, luego Pinterest/DDG.
async function fetchCharImage(charName, series) {
  const pin = await fetchCharImageFromPinterest(charName, series);
  if (pin) return pin;
  const hq = await raceImageUrl(
    [
      () => fetchCharImageFromAniList(charName, series),
      () => fetchCharImageFromJikan(charName),
      () => fetchCharImageFromKitsu(charName),
    ],
    7000
  );
  if (hq) return hq;
  return await fetchCharImageFromDuckDuckGo(charName, series);
}

// ── Comandos ──────────────────────────────────────────────────────────────────

async function cmdRollWaifu(sock, msg, sender, from, economy) {
  const data = loadGacha();
  const user = getUser(data, sender, from);
  const rollCd = getRollCooldownMs(sock);
  const rollCost = getRollCost(sock);
  const prem = isPremiumSock(sock);

  const elapsedSinceRoll = Date.now() - (user.lastRollAt || 0);
  if (elapsedSinceRoll < rollCd) {
    await sock.sendMessage(from, {
      text: `⏳ Debes esperar *${fmtTimeLeft(rollCd - elapsedSinceRoll)}* para volver a hacer *!rw*.${prem ? " 🔥" : ""}`,
    }, { quoted: msg });
    return;
  }

  const ecoData = economy.loadEconomy();
  const ecoUser = economy.getEcoUser(ecoData, sender, from);

  const freeRoll = freeRollReady(ecoUser, sock);
  const rollCharge = freeRoll ? 0 : rollCost;

  if (ecoUser.wallet < rollCharge) {
    await sock.sendMessage(from, {
      text: `❌ Necesitas *${rollCost} coins* en tu billetera para hacer un roll${prem ? " (precio premium)" : ""}.\nTienes: *${ecoUser.wallet} coins*`,
    });
    return;
  }

  ecoUser.wallet -= rollCharge;
  if (freeRoll) ecoUser.lastFreeRollAt = Date.now();
  economy.saveEconomy(ecoData);

  user.lastRollAt = Date.now();

  // Si el owner forzó un personaje en este chat, se usa y se consume
  const forced = consumeForcedRoll(from);
  const base = withPity(user, pickWithLuck(sock, rollCharacter), () => rollFromRarity(CHARACTERS_DB));
  const char = forced || (await anilist.pick("any", base.rarity)) || base;
  const rarityEmoji = RARITY_EMOJI[char.rarity];
  data.lastRolls[from] = { char, time: Date.now() };
  saveGacha(data);

  // !rw: AniList/Jikan/Kitsu/Pinterest en paralelo → respaldos rápidos → DDG
  let imageBuffer = null;
  let imageMimetype = "image/jpeg";
  try {
    const img = await resolveRollImage("rw", char, [
      () => fetchWaifuPicsImage("waifu"),
      () => fetchNekosBestImage("waifu"),
      fetchWaifuImFallback,
    ]);
    if (img) { imageBuffer = img.buffer; imageMimetype = img.mimetype; }
  } catch (error) {
    logError("[rw] Error obteniendo imagen del personaje:", error);
  }

  const bonus = claimBonusFor(char, sock);
  const dupRate = Math.round(duplicateRateFor(char, sock) * 100);
  const text =
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `${rarityEmoji} *¡Un espíritu apareció!*\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n\n` +
    `☆ Nombre ⋆ ${char.name}\n` +
    `☆ Serie ⋆ ${char.series}\n` +
    `☆ Rareza ⋆ ${char.rarity}\n` +
    `☆ Valor ⋆ ${char.value} coins\n` +
    `${rollExtraLines(data, user, char)}\n\n` +
    `🎁 *!claim* → +${bonus} coins (nuevo) o ~${dupRate}% si ya lo tienes\n` +
    (freeRoll ? `🎟️ *¡Roll gratis diario premium!* 🔥\n` : "") +
    `_✎ Primer claim del chat en ${Math.round(getClaimWindowMs(sock) / 60000)} min · Costo roll: ${freeRoll ? "gratis" : rollCost}${prem ? " 🔥" : ""}_`;

  await deliverRoll(sock, msg, from, {
    imageBuffer, imageMimetype, text,
    refund: makeRollRefund({ economy, sender, from, data, user, cooldownField: "lastRollAt", charge: rollCharge, freeRoll }),
  });
}

// ── !waifu / !neko integrados al sistema de gacha (mismo motor que !rw) ─────
// Mismo costo (ROLL_COST) que !rw, pero cada comando tiene AHORA su propio
// cooldown independiente (user.lastRollAt para !rw, user.lastWaifuRollAt
// para !waifu, user.lastNekoRollAt para !neko) — antes los tres compartían
// user.lastRollAt, así que hacer cualquiera de los tres ponía a los otros
// dos en cooldown también. El personaje sorteado se sigue guardando en
// data.lastRolls[from] igual que antes, así que !claim no cambia.
// Premium: cooldown de 1 min y costo reducido (ver PREMIUM_ROLL).
async function rollThemedCharacter(sock, msg, sender, from, economy, { pool, label, pinterestFallback, cooldownField, cmdLabel, kind, useAniListFallback = false }) {
  const data = loadGacha();
  const user = getUser(data, sender, from);
  const rollCd = getRollCooldownMs(sock);
  const rollCost = getRollCost(sock);
  const prem = isPremiumSock(sock);

  const elapsedSinceRoll = Date.now() - (user[cooldownField] || 0);
  if (elapsedSinceRoll < rollCd) {
    await sock.sendMessage(from, {
      text: `⏳ Debes esperar *${fmtTimeLeft(rollCd - elapsedSinceRoll)}* para volver a usar *${cmdLabel}*.${prem ? " 🔥" : ""}`,
    }, { quoted: msg });
    return;
  }

  const ecoData = economy.loadEconomy();
  const ecoUser = economy.getEcoUser(ecoData, sender, from);

  const freeRoll = freeRollReady(ecoUser, sock);
  const rollCharge = freeRoll ? 0 : rollCost;

  if (ecoUser.wallet < rollCharge) {
    await sock.sendMessage(from, {
      text: `❌ Necesitas *${rollCost} coins* en tu billetera para tirar${prem ? " (precio premium)" : ""}.\nTienes: *${ecoUser.wallet} coins*`,
    });
    return;
  }

  ecoUser.wallet -= rollCharge;
  if (freeRoll) ecoUser.lastFreeRollAt = Date.now();
  economy.saveEconomy(ecoData);
  user[cooldownField] = Date.now();

  // Forzado del owner principal (mismo que !rw): se consume al usarse
  const forced = consumeForcedRoll(from);
  const base = withPity(user, pickWithLuck(sock, () => rollFromPool(pool, useAniListFallback)), () => rollFromRarity(pool));
  const char = forced || (await anilist.pick(kind, base.rarity)) || base;
  const rarityEmoji = RARITY_EMOJI[char.rarity];
  data.lastRolls[from] = { char, time: Date.now() };
  saveGacha(data);

  // Imagen: primero el arte del personaje puntual (misma cadena que !rw). Si no
  // se encuentra o no se puede descargar, se cae al buscador temático
  // (Pinterest) y de ahí a los respaldos (waifu.pics, nekos.best, nekosia...).
  let imageBuffer = null;
  let imageMimetype = "image/jpeg";
  try {
    const img = await resolveRollImage(label, char, pinterestFallback ? [pinterestFallback] : []);
    if (img) { imageBuffer = img.buffer; imageMimetype = img.mimetype; }
  } catch (error) {
    logError(`[${label}] Error obteniendo imagen del personaje:`, error);
  }

  const bonus = claimBonusFor(char, sock);
  const dupRate = Math.round(duplicateRateFor(char, sock) * 100);
  const text =
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n` +
    `${rarityEmoji} *¡${label} apareció!*${prem ? " 🔥" : ""}\n` +
    `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n\n` +
    `☆ Nombre ⋆ ${char.name}\n` +
    `☆ Serie ⋆ ${char.series}\n` +
    `☆ Rareza ⋆ ${char.rarity}\n` +
    `☆ Valor ⋆ ${char.value} coins\n` +
    `${rollExtraLines(data, user, char)}\n\n` +
    `🎁 *!claim* → +${bonus} coins (nuevo) o ~${dupRate}% si ya lo tienes\n` +
    (freeRoll ? `🎟️ *¡Roll gratis diario premium!* 🔥\n` : "") +
    `_✎ Primer claim del chat en ${Math.round(getClaimWindowMs(sock) / 60000)} min · Costo roll: ${freeRoll ? "gratis" : rollCost}${prem ? " 🔥" : ""}_`;

  await deliverRoll(sock, msg, from, {
    imageBuffer, imageMimetype, text,
    refund: makeRollRefund({ economy, sender, from, data, user, cooldownField, charge: rollCharge, freeRoll }),
  });
}

async function cmdRollWaifuCharacter(sock, msg, sender, from, economy) {
  const pool = CHARACTERS_DB.filter((c) => WAIFU_ID_SET.has(c.id));
  await rollThemedCharacter(sock, msg, sender, from, economy, {
    pool,
    label: "Una waifu",
    pinterestFallback: fetchRandomWaifuFromPinterest,
    cooldownField: "lastWaifuRollAt",
    cmdLabel: "!waifu",
    kind: "waifu",
    useAniListFallback: false,
  });
}

async function cmdRollNekoCharacter(sock, msg, sender, from, economy) {
  await rollThemedCharacter(sock, msg, sender, from, economy, {
    pool: NEKO_CHARACTERS_DB,
    label: "Un neko",
    pinterestFallback: fetchRandomNekoFromPinterest,
    cooldownField: "lastNekoRollAt",
    cmdLabel: "!neko",
    kind: "neko",
    useAniListFallback: false,
  });
}


// v2.6.100 · Claim de multi-roll: todos, por número o por nombre.
// Cada personaje: nuevo → harem + bonus; duplicado → coins.
async function claimMulti(sock, msg, sender, from, args, economy, data, lastRoll) {
  const list = lastRoll.chars.slice();
  const tag = `@${sender.split("@")[0]}`;
  let targets = list;
  let single = false;
  if (args.length) {
    const q = args.join(" ").trim().toLowerCase();
    const num = Number(q);
    if (Number.isInteger(num) && num >= 1 && num <= list.length) {
      targets = [list[num - 1]];
      single = true;
    } else {
      const hit = list.find((c) => c.name.toLowerCase() === q)
        || list.find((c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()));
      if (!hit) {
        const names = list.map((c, i) => `${i + 1}. ${c.name}`).join("\n");
        await sock.sendMessage(from, {
          text: `❌ "${args.join(" ")}" no está en el roll. Disponibles:\n${names}\nUsa *!claim* (todos) o *!claim <número>*`,
        }, { quoted: msg });
        return;
      }
      targets = [hit];
      single = true;
    }
  }

  const user = getUser(data, sender, from);
  const lines = [];
  let coins = 0;
  for (const char of targets) {
    const em = RARITY_EMOJI[char.rarity] || "✨";
    if (user.harem.find((h) => h.id === char.id)) {
      const rate = duplicateRateFor(char, sock);
      const refund = Math.max(25, Math.floor((Number(char.value) || 500) * rate));
      coins += refund;
      user.duplicateClaims = (user.duplicateClaims || 0) + 1;
      lines.push(`♻️ ${em} *${char.name}* (duplicado) → +${refund} coins`);
    } else {
      user.harem.push({ ...char, claimedAt: Date.now() });
      user.totalClaims = (user.totalClaims || 0) + 1;
      const bonus = claimBonusFor(char, sock);
      coins += bonus;
      lines.push(`🎉 ${em} *${char.name}* (${char.rarity}) → +${bonus} coins`);
    }
  }
  const claimedIds = new Set(targets.map((c) => c.id));
  const rest = list.filter((c) => !claimedIds.has(c.id));
  if (rest.length) {
    data.lastRolls[from] = { char: rest[0], chars: rest, multi: true, time: lastRoll.time };
  } else {
    delete data.lastRolls[from];
  }
  saveGacha(data);

  if (coins && economy && typeof economy.loadEconomy === "function") {
    try {
      const ecoData = economy.loadEconomy();
      const ecoUser = economy.getEcoUser(ecoData, sender, from);
      ecoUser.wallet = (Number(ecoUser.wallet) || 0) + coins;
      economy.saveEconomy(ecoData);
    } catch (e) {
      logError("claim multi coins", e);
    }
  }

  const haremValue = user.harem.reduce((s, h) => s + (Number(h.value) || 0), 0);
  let text = single
    ? `${lines[0]}\n`
    : `🎁 *¡${tag} reclamó ${targets.length} personajes del multi-roll!*\n\n${lines.join("\n")}\n`;
  text += `\n💰 Total: *+${coins} coins*\n📚 Harem: *${user.harem.length}* chars · Valor: *${haremValue}* coins`;
  if (rest.length) {
    const names = rest.map((c, i) => `${i + 1}. ${RARITY_EMOJI[c.rarity] || "•"} ${c.name}`).join("\n");
    text += `\n\n⏳ Quedan por reclamar:\n${names}\n_!claim los reclama todos · !claim <número> uno solo_`;
  }
  await sock.sendMessage(from, { text, mentions: [sender] }, { quoted: msg });
}

async function cmdClaim(sock, msg, sender, from, args, economy) {
  const data = loadGacha();
  const lastRoll = data.lastRolls[from];

  if (!lastRoll || Date.now() - lastRoll.time > getClaimWindowMs(sock)) {
    await sock.sendMessage(from, {
      text: `❌ No hay personaje disponible para reclamar (o ya expiró).\nUsa *!rw*, *!waifu* o *!neko* primero.`,
    }, { quoted: msg });
    return;
  }

  // v2.6.100 · Multi-roll: !claim reclama todos; !claim <n> el de
  // la lista; !claim <nombre> por nombre. Los no reclamados quedan
  // disponibles hasta que expire la ventana.
  if (Array.isArray(lastRoll.chars) && lastRoll.chars.length) {
    return claimMulti(sock, msg, sender, from, args, economy, data, lastRoll);
  }

  const char = lastRoll.char;

  if (args.length) {
    const charName = args.join(" ").toLowerCase();
    const ok =
      char.name.toLowerCase() === charName ||
      char.name.toLowerCase().includes(charName) ||
      charName.includes(char.name.toLowerCase());
    if (!ok) {
      await sock.sendMessage(from, {
        text: `❌ El personaje disponible es *${char.name}*, no "${args.join(" ")}".\nUsa *!claim*`,
      }, { quoted: msg });
      return;
    }
  }

  const user = getUser(data, sender, from);
  const alreadyHas = user.harem.find((h) => h.id === char.id);
  const rarityEmoji = RARITY_EMOJI[char.rarity] || "✨";
  const tag = `@${sender.split("@")[0]}`;

  // ── Duplicado: convertir en coins (el roll no se desperdicia) ──
  if (alreadyHas) {
    const rate = duplicateRateFor(char, sock);
    const refund = Math.max(25, Math.floor((Number(char.value) || 500) * rate));
    delete data.lastRolls[from];
    user.duplicateClaims = (user.duplicateClaims || 0) + 1;
    saveGacha(data);

    if (economy && typeof economy.loadEconomy === "function") {
      try {
        const ecoData = economy.loadEconomy();
        const ecoUser = economy.getEcoUser(ecoData, sender, from);
        ecoUser.wallet = (Number(ecoUser.wallet) || 0) + refund;
        economy.saveEconomy(ecoData);
      } catch (e) {
        logError("claim duplicate refund", e);
      }
    }

    await sock.sendMessage(from, {
      text:
        `${rarityEmoji} *${tag}* ya tenía a *${char.name}*.\n` +
        `♻️ Duplicado convertido en *+${refund} coins* (${Math.round(rate * 100)}% del valor).\n` +
        `_Los duplicados siempre pagan coins — sigue tirando._`,
      mentions: [sender],
    }, { quoted: msg });
    return;
  }

  // ── Primer claim: personaje + bonus de coins ──
  user.harem.push({ ...char, claimedAt: Date.now() });
  user.totalClaims = (user.totalClaims || 0) + 1;
  delete data.lastRolls[from];
  saveGacha(data);

  const bonus = claimBonusFor(char, sock);
  if (economy && typeof economy.loadEconomy === "function") {
    try {
      const ecoData = economy.loadEconomy();
      const ecoUser = economy.getEcoUser(ecoData, sender, from);
      ecoUser.wallet = (Number(ecoUser.wallet) || 0) + bonus;
      economy.saveEconomy(ecoData);
    } catch (e) {
      logError("claim first bonus", e);
    }
  }

  const haremValue = user.harem.reduce((s, h) => s + (Number(h.value) || 0), 0);
  const claimText = user.claimMsg
    ? user.claimMsg.replace("{char}", char.name).replace("{user}", tag)
    : `${rarityEmoji} *¡${tag} reclamó a ${char.name}!* 🎉`;

  await sock.sendMessage(from, {
    text:
      `${claimText}\n\n` +
      `💰 Bonus de claim: *+${bonus} coins*\n` +
      `📚 Harem: *${user.harem.length}* chars · Valor total: *${haremValue}* coins\n` +
      `_Vende en !sell · intercambia · o presume con !harem_`,
    mentions: [sender],
  }, { quoted: msg });
}

async function cmdHarem(sock, msg, sender, from, args, mentionedJid) {
  const data = loadGacha();
  const targetId = mentionedJid || sender;
  const user = getUser(data, targetId, from);
  const tag = `@${targetId.split("@")[0]}`;

  if (!user.harem.length) {
    await sock.sendMessage(from, {
      text: `${tag} no tiene personajes reclamados aún.\n_Usa !rw para hacer un roll._`,
      mentions: [targetId],
    });
    return;
  }

  const ssrList = user.harem.filter(h => h.rarity === "SSR");
  const srList = user.harem.filter(h => h.rarity === "SR");
  const rList = user.harem.filter(h => h.rarity === "R");

  const haremValue = user.harem.reduce((s, h) => s + (Number(h.value) || 0), 0);
  let text = `🌸 *Harem de ${tag}*\n`;
  text += `_Total: ${user.harem.length} · Valor: ${haremValue} coins_\n`;
  text += `_Claims: ${user.totalClaims || user.harem.length} · Duplicados: ${user.duplicateClaims || 0}_\n\n`;

  if (ssrList.length) {
    text += `🌟 *SSR (${ssrList.length})*\n`;
    ssrList.forEach(h => { text += `  • ${h.name} *(${h.series})* — ${h.value || "?"}\n`; });
    text += "\n";
  }
  if (srList.length) {
    text += `⭐ *SR (${srList.length})*\n`;
    srList.forEach(h => { text += `  • ${h.name} *(${h.series})* — ${h.value || "?"}\n`; });
    text += "\n";
  }
  if (rList.length) {
    text += `✨ *R (${rList.length})*\n`;
    rList.forEach(h => { text += `  • ${h.name} *(${h.series})* — ${h.value || "?"}\n`; });
  }

  if (user.favorito) text += `\n💖 *Favorito:* ${user.favorito}`;

  await sock.sendMessage(from, { text, mentions: [targetId] }, { quoted: msg });
}

async function cmdCharInfo(sock, msg, from, args) {
  const name = args.join(" ");
  if (!name) {
    await sock.sendMessage(from, { text: `Usa: *!charinfo <nombre>*` });
    return;
  }
  if (!findChar(name)) await anilist.search(name);
  const char = findChar(name);
  if (!char) {
    await sock.sendMessage(from, { text: `❌ No encontré el personaje *"${name}"* en la base de datos.` });
    return;
  }
  const rarityEmoji = RARITY_EMOJI[char.rarity];
  const data = loadGacha();
  const totalClaims = Object.values(data.users).filter(u => u.harem.find(h => h.id === char.id)).length;
  const totalVotes = Object.values(data.users).reduce((acc, u) => acc + (u.votes[char.id] || 0), 0);

  let imageBuffer = null;
  try {
    const imgUrl = char.image || await fetchCharImage(char.name, char.series);
    if (imgUrl) {
      const imgRes = await fetch(imgUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
      if (imgRes.ok) imageBuffer = Buffer.from(await imgRes.arrayBuffer());
    }
  } catch {}

  const text =
    `${rarityEmoji} *${char.name}*\n\n` +
    `📺 *Serie:* ${char.series}\n` +
    `💎 *Rareza:* ${char.rarity}\n` +
    `💰 *Valor:* ${char.value} coins\n` +
    `❤️ *Reclamado por:* ${totalClaims} usuarios\n` +
    `👍 *Votos:* ${totalVotes}`;

  if (imageBuffer && imageBuffer.length > 1000) {
    try {
      await sendGacha(sock, from, { image: imageBuffer, caption: text, mimetype: "image/jpeg" }, { quoted: msg });
    } catch (e) {
      logError("[charinfo] imagen no salió, cae a texto:", e);
      await sendGacha(sock, from, { text }, { quoted: msg });
    }
  } else {
    await sendGacha(sock, from, { text }, { quoted: msg });
  }
}

async function cmdDeleteWaifu(sock, msg, sender, from, args) {
  const name = args.join(" ");
  if (!name) {
    await sock.sendMessage(from, { text: `Usa: *!delwaifu <nombre>*` });
    return;
  }
  const data = loadGacha();
  const user = getUser(data, sender, from);
  const idx = user.harem.findIndex(h => h.name.toLowerCase() === name.toLowerCase());
  if (idx === -1) {
    await sock.sendMessage(from, { text: `❌ No tienes a *${name}* en tu harem.` });
    return;
  }
  const removed = user.harem.splice(idx, 1)[0];
  if (user.favorito === removed.name) user.favorito = null;
  saveGacha(data);
  await sock.sendMessage(from, { text: `✅ Eliminaste a *${removed.name}* de tu harem.` }, { quoted: msg });
}

async function cmdGiveChar(sock, msg, sender, from, args, mentionedJid) {
  if (!mentionedJid || !args.length) {
    await sock.sendMessage(from, { text: `Usa: *!givechar <nombre> @usuario*` });
    return;
  }
  const charName = args.filter(a => !a.startsWith("@")).join(" ");
  if (!charName) {
    await sock.sendMessage(from, { text: `Debes especificar el nombre del personaje.` });
    return;
  }
  const data = loadGacha();
  const fromUser = getUser(data, sender, from);
  const toUser = getUser(data, mentionedJid, from);
  const idx = fromUser.harem.findIndex(h => h.name.toLowerCase() === charName.toLowerCase());
  if (idx === -1) {
    await sock.sendMessage(from, { text: `❌ No tienes a *${charName}* en tu harem.` });
    return;
  }
  const char = fromUser.harem.splice(idx, 1)[0];
  toUser.harem.push(char);
  if (fromUser.favorito === char.name) fromUser.favorito = null;
  saveGacha(data);

  await sock.sendMessage(from, {
    text: `🎁 *@${sender.split("@")[0]}* le regaló a *${char.name}* a *@${mentionedJid.split("@")[0]}*`,
    mentions: [sender, mentionedJid],
  }, { quoted: msg });
}

async function cmdTrade(sock, msg, sender, from, args, mentionedJid) {
  if (!mentionedJid || args.length < 2) {
    await sock.sendMessage(from, { text: `Usa: *!trade <tu personaje> / <personaje que quieres>*\nEjemplo: *!trade Rem / Nezuko @usuario*` });
    return;
  }
  const fullArgs = args.join(" ");
  const parts = fullArgs.split("/");
  if (parts.length < 2) {
    await sock.sendMessage(from, { text: `Separa los personajes con */*\nEjemplo: *!trade Rem / Nezuko @usuario*` });
    return;
  }
  const myChar = parts[0].replace(/@\w+/g, "").trim();
  const wantChar = parts[1].replace(/@\w+/g, "").trim();

  const data = loadGacha();
  const fromUser = getUser(data, sender, from);
  const toUser = getUser(data, mentionedJid, from);

  const myIdx = fromUser.harem.findIndex(h => h.name.toLowerCase() === myChar.toLowerCase());
  const wantIdx = toUser.harem.findIndex(h => h.name.toLowerCase() === wantChar.toLowerCase());

  if (myIdx === -1) {
    await sock.sendMessage(from, { text: `❌ No tienes a *${myChar}* en tu harem.` });
    return;
  }
  if (wantIdx === -1) {
    await sock.sendMessage(from, {
      text: `❌ *@${mentionedJid.split("@")[0]}* no tiene a *${wantChar}* en su harem.`,
      mentions: [mentionedJid],
    });
    return;
  }

  const myC = fromUser.harem.splice(myIdx, 1)[0];
  const wantC = toUser.harem.splice(wantIdx, 1)[0];
  fromUser.harem.push(wantC);
  toUser.harem.push(myC);
  if (fromUser.favorito === myC.name) fromUser.favorito = null;
  if (toUser.favorito === wantC.name) toUser.favorito = null;
  saveGacha(data);

  await sock.sendMessage(from, {
    text:
      `🔄 *¡Intercambio realizado!*\n\n` +
      `@${sender.split("@")[0]} dio: *${myC.name}*\n` +
      `@${mentionedJid.split("@")[0]} dio: *${wantC.name}*`,
    mentions: [sender, mentionedJid],
  }, { quoted: msg });
}

async function cmdSetFav(sock, msg, sender, from, args) {
  const name = args.join(" ");
  if (!name) {
    await sock.sendMessage(from, { text: `Usa: *!setfav <nombre del personaje>*` });
    return;
  }
  const data = loadGacha();
  const user = getUser(data, sender, from);
  const char = user.harem.find(h => h.name.toLowerCase() === name.toLowerCase());
  if (!char) {
    await sock.sendMessage(from, { text: `❌ No tienes a *${name}* en tu harem.` });
    return;
  }
  user.favorito = char.name;
  saveGacha(data);
  await sock.sendMessage(from, { text: `💖 Estableciste a *${char.name}* como tu personaje favorito.` }, { quoted: msg });
}

async function cmdDelFav(sock, msg, sender, from) {
  const data = loadGacha();
  const user = getUser(data, sender, from);
  if (!user.favorito) {
    await sock.sendMessage(from, { text: `No tienes ningún personaje favorito establecido.` });
    return;
  }
  const old = user.favorito;
  user.favorito = null;
  saveGacha(data);
  await sock.sendMessage(from, { text: `✅ Eliminaste a *${old}* de tus favoritos.` }, { quoted: msg });
}

async function cmdVote(sock, msg, sender, from, args) {
  const name = args.join(" ");
  if (!name) {
    await sock.sendMessage(from, { text: `Usa: *!vote <nombre del personaje>*` });
    return;
  }
  const char = findChar(name);
  if (!char) {
    await sock.sendMessage(from, { text: `❌ No encontré *${name}* en la base de datos.` });
    return;
  }
  const data = loadGacha();
  const user = getUser(data, sender, from);
  const lastVote = user.votes[`vote_${char.id}_time`] || 0;
  const cooldown = 12 * 60 * 60 * 1000;
  if (Date.now() - lastVote < cooldown) {
    const remaining = Math.ceil((cooldown - (Date.now() - lastVote)) / 3600000);
    await sock.sendMessage(from, { text: `⏳ Ya votaste por *${char.name}* hoy. Vuelve en *${remaining}h*.` });
    return;
  }
  user.votes[char.id] = (user.votes[char.id] || 0) + 1;
  user.votes[`vote_${char.id}_time`] = Date.now();
  saveGacha(data);
  const totalVotes = Object.values(data.users).reduce((acc, u) => acc + (u.votes[char.id] || 0), 0);
  await sock.sendMessage(from, {
    text: `👍 Votaste por *${char.name}*!\n_Total de votos: ${totalVotes}_`,
  }, { quoted: msg });
}

async function cmdWaifusTop(sock, msg, from, args) {
  const data = loadGacha();
  const page = parseInt(args[0]) || 1;
  const perPage = 10;

  const charVotes = {};
  for (const char of allCharacters()) {
    charVotes[char.id] = {
      char,
      votes: Object.values(data.users).reduce((acc, u) => acc + (u.votes[char.id] || 0), 0),
      claims: Object.values(data.users).filter(u => u.harem.find(h => h.id === char.id)).length,
    };
  }

  const sorted = Object.values(charVotes).sort((a, b) => b.votes - a.votes || b.claims - a.claims);
  const totalPages = Math.ceil(sorted.length / perPage);
  const slice = sorted.slice((page - 1) * perPage, page * perPage);

  let text = `🏆 *Top Personajes* — Página ${page}/${totalPages}\n\n`;
  slice.forEach((entry, i) => {
    const pos = (page - 1) * perPage + i + 1;
    const emoji = pos === 1 ? "🥇" : pos === 2 ? "🥈" : pos === 3 ? "🥉" : `${pos}.`;
    text += `${emoji} *${entry.char.name}* _(${entry.char.series})_\n`;
    text += `   👍 ${entry.votes} votos • 🏠 ${entry.claims} dueños\n\n`;
  });
  text += `_Usa !wtop <página> para navegar_`;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdFavTop(sock, msg, from) {
  const data = loadGacha();
  const favCount = {};
  for (const user of Object.values(data.users)) {
    if (user.favorito) {
      favCount[user.favorito] = (favCount[user.favorito] || 0) + 1;
    }
  }
  const sorted = Object.entries(favCount).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (!sorted.length) {
    await sock.sendMessage(from, { text: `Nadie ha establecido un personaje favorito aún.` });
    return;
  }
  let text = `💖 *Top Personajes Favoritos*\n\n`;
  sorted.forEach(([name, count], i) => {
    const pos = i + 1;
    const emoji = pos === 1 ? "🥇" : pos === 2 ? "🥈" : pos === 3 ? "🥉" : `${pos}.`;
    text += `${emoji} *${name}* — ${count} usuarios\n`;
  });
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdSerieList(sock, msg, from, args = []) {
  // Conteo por serie en una sola pasada (el catálogo ya tiene miles de personajes)
  const counts = new Map();
  for (const c of allCharacters()) counts.set(c.series, (counts.get(c.series) || 0) + 1);
  const series = [...counts.keys()].sort((x, y) => x.localeCompare(y, "es", { sensitivity: "base" }));

  const PER_PAGE = 40;
  const pages = Math.max(1, Math.ceil(series.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, parseInt(args?.[0], 10) || 1));
  const start = (page - 1) * PER_PAGE;

  let text = `📺 *Series disponibles (${series.length})*  —  Página ${page}/${pages}\n\n`;
  series.slice(start, start + PER_PAGE).forEach((s, i) => {
    text += `${start + i + 1}. *${s}* — ${counts.get(s)} personajes\n`;
  });
  if (page < pages) text += `\n➡️ _Siguiente página: !serielist ${page + 1}_`;
  text += `\n_Usa !ainfo <serie> para más detalles_`;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdSerieInfo(sock, msg, from, args) {
  const name = args.join(" ");
  if (!name) {
    await sock.sendMessage(from, { text: `Usa: *!ainfo <nombre de la serie>*` });
    return;
  }
  const chars = allCharacters().filter(c => c.series.toLowerCase().includes(name.toLowerCase()));
  if (!chars.length) {
    await sock.sendMessage(from, { text: `❌ No encontré la serie *"${name}"*.` });
    return;
  }
  const serieName = chars[0].series;
  let text = `📺 *${serieName}*\n_${chars.length} personajes_\n\n`;
  const ssrC = chars.filter(c => c.rarity === "SSR");
  const srC = chars.filter(c => c.rarity === "SR");
  const rC = chars.filter(c => c.rarity === "R");
  if (ssrC.length) text += `🌟 *SSR:* ${ssrC.map(c => c.name).join(", ")}\n`;
  if (srC.length) text += `⭐ *SR:* ${srC.map(c => c.name).join(", ")}\n`;
  if (rC.length) text += `✨ *R:* ${rC.map(c => c.name).join(", ")}\n`;
  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdGachaInfo(sock, msg, sender, from) {
  const data = loadGacha();
  const user = getUser(data, sender, from);
  const ssrCount = user.harem.filter(h => h.rarity === "SSR").length;
  const srCount = user.harem.filter(h => h.rarity === "SR").length;
  const rCount = user.harem.filter(h => h.rarity === "R").length;
  const totalValue = user.harem.reduce((acc, h) => acc + h.value, 0);

  const text =
    `🎴 *Tu Info de Gacha*\n\n` +
    `🌟 SSR: ${ssrCount}\n` +
    `⭐ SR: ${srCount}\n` +
    `✨ R: ${rCount}\n` +
    `📦 Total: ${user.harem.length} personajes\n` +
    `💰 Valor total: ${totalValue} coins\n` +
    `💖 Favorito: ${user.favorito || "Sin establecer"}\n\n` +
    `_Tasas: SSR ${RARITY_RATES.SSR}% • SR ${RARITY_RATES.SR}% • R ${RARITY_RATES.R}%_\n` +
    `_Costo por roll: ${ROLL_COST} coins_`;

  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdSetClaimMsg(sock, msg, sender, from, args) {
  const text = args.join(" ");
  if (!text) {
    await sock.sendMessage(from, {
      text: `Usa: *!setclaim <mensaje>*\nVariables: {char} = nombre del personaje, {user} = tu nombre\nEjemplo: *!setclaim {user} reclamó a {char} 🎉*`,
    });
    return;
  }
  const data = loadGacha();
  const user = getUser(data, sender, from);
  user.claimMsg = text;
  saveGacha(data);
  await sock.sendMessage(from, { text: `✅ Mensaje de claim personalizado guardado.` }, { quoted: msg });
}

async function cmdDelClaimMsg(sock, msg, sender, from) {
  const data = loadGacha();
  const user = getUser(data, sender, from);
  user.claimMsg = null;
  saveGacha(data);
  await sock.sendMessage(from, { text: `✅ Mensaje de claim restablecido al predeterminado.` }, { quoted: msg });
}

async function cmdHaremShop(sock, msg, from, args) {
  const data = loadGacha();
  const now = Date.now();
  data.shop = (data.shop || []).filter(item => now - item.listedAt < SALE_EXPIRY_MS);
  saveGacha(data);
  const page = parseInt(args[0]) || 1;
  const perPage = 8;
  const forSale = data.shop || [];

  if (!forSale.length) {
    await sock.sendMessage(from, { text: `🛒 La tienda está vacía.\n_Usa !sell <valor> <personaje> para vender._` });
    return;
  }

  const totalPages = Math.ceil(forSale.length / perPage);
  const slice = forSale.slice((page - 1) * perPage, page * perPage);

  let text = `🛒 *Tienda de Personajes* — Página ${page}/${totalPages}\n\n`;
  slice.forEach((item, i) => {
    const rEmoji = RARITY_EMOJI[item.char.rarity];
    text += `${(page - 1) * perPage + i + 1}. ${rEmoji} *${item.char.name}* _(${item.char.series})_\n`;
    text += `   💰 Precio: ${item.price} coins | Vendedor: @${item.seller.split("@")[0]}\n\n`;
  });
  text += `_Usa !buychar <nombre> para comprar_\n_Usa !wshop <página> para navegar_`;

  await sock.sendMessage(from, { text }, { quoted: msg });
}

async function cmdSell(sock, msg, sender, from, args) {
  if (args.length < 2) {
    await sock.sendMessage(from, { text: `Usa: *!sell <precio> <nombre del personaje>*\nEjemplo: *!sell 1000 Rem*` });
    return;
  }
  const price = parseInt(args[0]);
  const charName = args.slice(1).join(" ");
  if (isNaN(price) || price <= 0) {
    await sock.sendMessage(from, { text: `❌ El precio debe ser un número positivo.` });
    return;
  }
  if (price < SALE_MIN_PRICE) {
    await sock.sendMessage(from, { text: `❌ El precio mínimo para vender un personaje es de *${SALE_MIN_PRICE} coins*.` });
    return;
  }
  if (price > SALE_MAX_PRICE) {
    await sock.sendMessage(from, { text: `❌ El precio máximo permitido es de *${SALE_MAX_PRICE} coins*.` });
    return;
  }
  const data = loadGacha();
  const user = getUser(data, sender, from);
  const idx = user.harem.findIndex(h => h.name.toLowerCase() === charName.toLowerCase());
  if (idx === -1) {
    await sock.sendMessage(from, { text: `❌ No tienes a *${charName}* en tu harem.` });
    return;
  }
  const char = user.harem.splice(idx, 1)[0];
  if (user.favorito === char.name) user.favorito = null;
  if (!data.shop) data.shop = [];
  data.shop.push({ char, price, seller: sender, listedAt: Date.now() });
  saveGacha(data);

  await sock.sendMessage(from, {
    text: `✅ Pusiste a *${char.name}* en venta por *${price} coins*.\n_La venta expira en 3 días si nadie la compra._`,
  }, { quoted: msg });
}

async function cmdBuyChar(sock, msg, sender, from, args, economy) {
  const name = args.join(" ");
  if (!name) {
    await sock.sendMessage(from, { text: `Usa: *!buychar <nombre del personaje>*` });
    return;
  }
  const data = loadGacha();
  const now = Date.now();
  data.shop = (data.shop || []).filter(item => now - item.listedAt < SALE_EXPIRY_MS);
  const shopIdx = data.shop.findIndex(i => i.char.name.toLowerCase() === name.toLowerCase());
  if (shopIdx === -1) {
    await sock.sendMessage(from, { text: `❌ *${name}* no está en la tienda (o la venta expiró). Usa *!wshop* para ver lo disponible.` });
    saveGacha(data);
    return;
  }
  const item = data.shop[shopIdx];
  if (item.seller === sender) {
    await sock.sendMessage(from, { text: `❌ No puedes comprarte tu propio personaje.` });
    return;
  }

  const ecoData = economy.loadEconomy();
  const buyer = economy.getEcoUser(ecoData, sender, from);
  if (buyer.wallet < item.price) {
    await sock.sendMessage(from, {
      text: `❌ No tienes suficientes coins. Necesitas *${item.price}* y tienes *${buyer.wallet}*.`,
    });
    return;
  }

  buyer.wallet -= item.price;
  const sellerEco = economy.getEcoUser(ecoData, item.seller, from);
  sellerEco.wallet += item.price;
  economy.saveEconomy(ecoData);

  data.shop.splice(shopIdx, 1);
  const buyerGacha = getUser(data, sender, from);
  buyerGacha.harem.push(item.char);
  saveGacha(data);

  await sock.sendMessage(from, {
    text:
      `🛒 *¡Compra exitosa!*\n\n` +
      `Compraste a *${item.char.name}* por *${item.price} coins*.\n` +
      `El vendedor @${item.seller.split("@")[0]} recibió el pago.`,
    mentions: [item.seller],
  }, { quoted: msg });
}

async function cmdRemoveSale(sock, msg, sender, from, args) {
  const name = args.join(" ");
  if (!name) {
    await sock.sendMessage(from, { text: `Usa: *!removerventa <nombre>*` });
    return;
  }
  const data = loadGacha();
  const idx = (data.shop || []).findIndex(i => i.seller === sender && i.char.name.toLowerCase() === name.toLowerCase());
  if (idx === -1) {
    await sock.sendMessage(from, { text: `❌ No tienes *${name}* en venta.` });
    return;
  }
  const item = data.shop.splice(idx, 1)[0];
  const user = getUser(data, sender, from);
  user.harem.push(item.char);
  saveGacha(data);
  await sock.sendMessage(from, { text: `✅ Retiraste a *${item.char.name}* de la tienda y lo devolviste a tu harem.` }, { quoted: msg });
}

async function cmdCharImage(sock, msg, from, args) {
  const name = args.join(" ");
  if (!name) {
    await sock.sendMessage(from, { text: `Usa: *!cimage <nombre del personaje>*` });
    return;
  }
  if (!findChar(name)) await anilist.search(name);
  const char = findChar(name);
  if (!char) {
    await sock.sendMessage(from, { text: `❌ No encontré *${name}* en la base de datos.` });
    return;
  }
  try {
    const imgUrl = char.image || await fetchCharImage(char.name, char.series);
    if (!imgUrl) throw new Error("Sin imagen");
    const imgRes = await fetch(imgUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!imgRes.ok) throw new Error("Fetch fallido");
    const buffer = Buffer.from(await imgRes.arrayBuffer());
    await sock.sendMessage(from, {
      image: buffer,
      caption: `🖼️ *${char.name}* — ${char.series}`,
      mimetype: "image/jpeg",
    }, { quoted: msg });
  } catch {
    await sock.sendMessage(from, { text: `❌ No pude obtener una imagen de *${char.name}*.` });
  }
}

async function cmdGiveAllHarem(sock, msg, sender, from, mentionedJid) {
  if (!mentionedJid) {
    await sock.sendMessage(from, { text: `Usa: *!giveallharem @usuario*` });
    return;
  }
  const data = loadGacha();
  const fromUser = getUser(data, sender, from);
  const toUser = getUser(data, mentionedJid, from);
  if (!fromUser.harem.length) {
    await sock.sendMessage(from, { text: `No tienes personajes en tu harem para regalar.` });
    return;
  }
  const count = fromUser.harem.length;
  toUser.harem.push(...fromUser.harem);
  fromUser.harem = [];
  fromUser.favorito = null;
  saveGacha(data);
  await sock.sendMessage(from, {
    text: `🎁 *@${sender.split("@")[0]}* le regaló *${count} personajes* a *@${mentionedJid.split("@")[0]}*`,
    mentions: [sender, mentionedJid],
  }, { quoted: msg });
}

function fmtTimeLeft(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  let out = "";
  if (h > 0) out += `${h}h `;
  if (m > 0) out += `${m}m `;
  if (s > 0 || out === "") out += `${s}s`;
  return out.trim();
}

async function cmdRobWaifu(sock, msg, sender, from, mentionedJid) {
  const data = loadGacha();
  const robber = getUser(data, sender, from);
  const now = Date.now();

  if (robber.lastRobAt && now < robber.lastRobAt) {
    await sock.sendMessage(from, {
      text: `⏳ Debes esperar *${fmtTimeLeft(robber.lastRobAt - now)}* para volver a robar.`,
    });
    return;
  }

  const targetId = mentionedJid;
  if (!targetId) {
    await sock.sendMessage(from, { text: `Usa: *!robwaifu @usuario*` });
    return;
  }
  if (targetId === sender) {
    await sock.sendMessage(from, { text: `❌ No puedes robarte a ti mismo.` });
    return;
  }

  const victim = getUser(data, targetId, from);
  if (!victim.harem.length) {
    await sock.sendMessage(from, {
      text: `❌ *@${targetId.split("@")[0]}* no tiene personajes que puedas robar.`,
      mentions: [targetId],
    });
    return;
  }

  if (!robber.robVictims) robber.robVictims = {};
  const lastRobOfVictim = robber.robVictims[targetId];
  if (lastRobOfVictim && now - lastRobOfVictim < ROB_VICTIM_COOLDOWN_MS) {
    await sock.sendMessage(from, {
      text: `❌ Ya le robaste a *@${targetId.split("@")[0]}* recientemente. Solo puedes robarle una vez cada 24 horas.`,
      mentions: [targetId],
    });
    return;
  }

  // Inicia el cooldown del ladrón sin importar el resultado
  robber.lastRobAt = now + ROB_COOLDOWN_MS;
  saveGacha(data);

  const success = Math.random() < ROB_SUCCESS_RATE;
  if (!success) {
    await sock.sendMessage(from, {
      text: `🛡️ El intento de robo falló. *@${targetId.split("@")[0]}* defendió su harem.`,
      mentions: [targetId],
    }, { quoted: msg });
    return;
  }

  // El personaje favorito está protegido
  const stealable = victim.harem.filter(h => h.name !== victim.favorito);
  if (!stealable.length) {
    await sock.sendMessage(from, {
      text: `🛡️ *@${targetId.split("@")[0]}* solo tiene a su favorito, no puedes robarlo.`,
      mentions: [targetId],
    });
    return;
  }

  const stolen = stealable[Math.floor(Math.random() * stealable.length)];
  const idx = victim.harem.findIndex(h => h.id === stolen.id);
  victim.harem.splice(idx, 1)[0];
  robber.harem.push(stolen);
  robber.robVictims[targetId] = now;
  saveGacha(data);

  await sock.sendMessage(from, {
    text:
      `🦹 *@${sender.split("@")[0]}* le robó a *${stolen.name}* del harem de *@${targetId.split("@")[0]}*!`,
    mentions: [sender, targetId],
  }, { quoted: msg });
}

// Helper para el minijuego "!adivinapj" (games.js): tira un personaje
// cualquiera de la base (sin gastar coins ni afectar cooldown de !rw, es un
// juego aparte). Se reutiliza CHARACTERS_DB para no duplicar/mantener dos
// listas de personajes en el bot.
function rollCharacterForGuessGame() {
  if (!CHARACTERS_DB.length) return null;
  return CHARACTERS_DB[Math.floor(Math.random() * CHARACTERS_DB.length)];
}


/**
 * Reinicia progreso de gacha de todos los usuarios (harems, rolls, shop claims).
 */
function resetGachaUsers() {
  const data = loadGacha();
  const users = Object.keys(data.users || {}).length;
  data.users = {};
  data.shop = [];
  data.lastRolls = {};
  saveGacha(data);
  return { usersCleared: users };
}

// ── Batallas de harem (personajes / waifus PvP) ──────────────────────────────
const activeHaremBattles = new Map(); // chatId → battle
const HAREM_BATTLE_TIMEOUT_MS = 90 * 1000;
const HAREM_BATTLE_REWARD = { win: 180, lose: 40 };

function haremPower(char) {
  const rarityBonus = { SSR: 120, SR: 55, R: 20 };
  const base = Math.floor((Number(char.value) || 500) / 12);
  return base + (rarityBonus[char.rarity] || 20);
}

function findHaremChar(user, query) {
  if (!query) return user.harem[0] || null;
  const q = String(query).toLowerCase().trim();
  return (
    user.harem.find((h) => h.name.toLowerCase() === q) ||
    user.harem.find((h) => h.name.toLowerCase().startsWith(q)) ||
    user.harem.find((h) => h.name.toLowerCase().includes(q)) ||
    null
  );
}

/**
 * !hbattle @user [personaje]
 * Desafía a otro usuario. El oponente acepta con !haccept [personaje].
 */
async function cmdHaremBattle(sock, msg, sender, from, args, mentionedJid) {
  const target = mentionedJid;
  if (!target || target === sender) {
    return sock.sendMessage(from, {
      text:
        `⚔️ *Batalla de personajes*\n\n` +
        `Usa: \`!hbattle @usuario [tu personaje]\`\n` +
        `El otro acepta: \`!haccept [su personaje]\`\n\n` +
        `Ej: \`!hbattle @amigo Gojo\`\n` +
        `Poder = valor del char + rareza (SSR > SR > R).\n` +
        `Premio: ~${HAREM_BATTLE_REWARD.win} coins al ganador.`,
    }, { quoted: msg });
  }

  for (const [, b] of activeHaremBattles) {
    if (b.chat === from && b.status !== "ended" &&
      (b.p1 === sender || b.p2 === sender || b.p1 === target || b.p2 === target)) {
      return sock.sendMessage(from, { text: "❌ Uno de los dos ya tiene una batalla pendiente aquí." }, { quoted: msg });
    }
  }

  const data = loadGacha();
  const u1 = getUser(data, sender, from);
  const u2 = getUser(data, target, from);
  if (!u1.harem.length) {
    return sock.sendMessage(from, { text: "❌ No tienes personajes. Usa `!rw` y `!claim`." }, { quoted: msg });
  }
  if (!u2.harem.length) {
    return sock.sendMessage(from, { text: "❌ El oponente no tiene personajes en su harem." }, { quoted: msg });
  }

  // Nombre del char: todo lo que no sea mención
  const nameQuery = args.filter((a) => !a.startsWith("@") && !/^\d+$/.test(a)).join(" ").trim();
  const myChar = findHaremChar(u1, nameQuery);
  if (!myChar) {
    return sock.sendMessage(from, {
      text: nameQuery
        ? `❌ No tienes *${nameQuery}* en tu harem.\nRevisa con \`!harem\`.`
        : `❌ Indica tu personaje.\nEj: \`!hbattle @user ${u1.harem[0].name}\``,
    }, { quoted: msg });
  }

  const id = `${from}:${Date.now()}`;
  activeHaremBattles.set(id, {
    id,
    chat: from,
    p1: sender,
    p2: target,
    char1: myChar,
    char2: null,
    status: "pending",
    createdAt: Date.now(),
  });
  setTimeout(() => {
    const b = activeHaremBattles.get(id);
    if (b && b.status === "pending") activeHaremBattles.delete(id);
  }, HAREM_BATTLE_TIMEOUT_MS);

  const pow = haremPower(myChar);
  await sock.sendMessage(from, {
    text:
      `⚔️ *@${sender.split("@")[0]}* desafía a *@${target.split("@")[0]}*\n\n` +
      `🎴 ${RARITY_EMOJI[myChar.rarity] || "✨"} *${myChar.name}* (${myChar.rarity})\n` +
      `⚡ Poder aprox: *${pow}*\n\n` +
      `@${target.split("@")[0]} → \`!haccept [personaje]\` (${Math.floor(HAREM_BATTLE_TIMEOUT_MS / 1000)}s)\n` +
      `Ej: \`!haccept ${u2.harem[0].name}\``,
    mentions: [sender, target],
  }, { quoted: msg });
}

async function cmdAcceptHaremBattle(sock, msg, sender, from, args, economy) {
  let battle = null;
  for (const [, b] of activeHaremBattles) {
    if (b.chat === from && b.p2 === sender && b.status === "pending") {
      battle = b;
      break;
    }
  }
  if (!battle) {
    return sock.sendMessage(from, {
      text: "❌ No tienes un desafío de batalla pendiente aquí.\nTe deben retar con `!hbattle @tú`.",
    }, { quoted: msg });
  }

  const data = loadGacha();
  const u2 = getUser(data, sender, from);
  const nameQuery = args.join(" ").trim();
  const theirChar = findHaremChar(u2, nameQuery);
  if (!theirChar) {
    return sock.sendMessage(from, {
      text: nameQuery
        ? `❌ No tienes *${nameQuery}* en tu harem.`
        : `❌ Indica tu personaje: \`!haccept ${u2.harem[0]?.name || "Nombre"}\``,
    }, { quoted: msg });
  }

  battle.char2 = theirChar;
  battle.status = "ended";
  activeHaremBattles.delete(battle.id);

  const p1 = haremPower(battle.char1);
  const p2 = haremPower(battle.char2);
  const roll1 = p1 * (0.85 + Math.random() * 0.3);
  const roll2 = p2 * (0.85 + Math.random() * 0.3);
  const p1Wins = roll1 >= roll2;

  const winner = p1Wins ? battle.p1 : battle.p2;
  const loser = p1Wins ? battle.p2 : battle.p1;
  const winChar = p1Wins ? battle.char1 : battle.char2;
  const loseChar = p1Wins ? battle.char2 : battle.char1;

  // Rewards
  if (economy && typeof economy.loadEconomy === "function") {
    try {
      const ecoData = economy.loadEconomy();
      const wUser = economy.getEcoUser(ecoData, winner, from);
      const lUser = economy.getEcoUser(ecoData, loser, from);
      wUser.wallet = (Number(wUser.wallet) || 0) + HAREM_BATTLE_REWARD.win;
      lUser.wallet = (Number(lUser.wallet) || 0) + HAREM_BATTLE_REWARD.lose;
      economy.saveEconomy(ecoData);
    } catch (e) {
      logError("harem battle reward", e);
    }
  }

  const wStats = getUser(data, winner, from);
  const lStats = getUser(data, loser, from);
  wStats.battlesWon = (wStats.battlesWon || 0) + 1;
  lStats.battlesLost = (lStats.battlesLost || 0) + 1;
  saveGacha(data);

  await sock.sendMessage(from, {
    text:
      `⚔️ *¡Batalla de personajes!*\n\n` +
      `${RARITY_EMOJI[battle.char1.rarity] || "✨"} *${battle.char1.name}* (${Math.floor(roll1)})\n` +
      `vs\n` +
      `${RARITY_EMOJI[battle.char2.rarity] || "✨"} *${battle.char2.name}* (${Math.floor(roll2)})\n\n` +
      `🏆 Gana *@${winner.split("@")[0]}* con *${winChar.name}*!\n` +
      `💰 +${HAREM_BATTLE_REWARD.win} coins · Perdedor +${HAREM_BATTLE_REWARD.lose} coins\n` +
      `_${loseChar.name} luchó con honor._`,
    mentions: [battle.p1, battle.p2, winner],
  }, { quoted: msg });
}

async function cmdHaremBattleCancel(sock, msg, sender, from) {
  for (const [id, b] of activeHaremBattles) {
    if (b.chat === from && b.status === "pending" && (b.p1 === sender || b.p2 === sender)) {
      activeHaremBattles.delete(id);
      return sock.sendMessage(from, { text: "🚫 Batalla cancelada." }, { quoted: msg });
    }
  }
  return sock.sendMessage(from, { text: "❌ No hay batalla pendiente para cancelar." }, { quoted: msg });
}

/**
 * Multi-roll premium: !rwx5 / !rwx10
 * Cobra N * costo_premium con 15% de descuento en el lote.
 * Deja el mejor personaje (por rareza, luego valor) listo para !claim.
 * No descarga N imágenes (evita flood y timeouts).
 */
async function cmdMultiRoll(sock, msg, sender, from, economy, count) {
  const n = Math.max(2, Math.min(10, Number(count) || 5));
  if (!isPremiumSock(sock)) {
    return sock.sendMessage(from, {
      text:
        `🔒 *Multi-roll* es exclusivo *premium* 🔥\n` +
        `Usa *!rw* normal o pide premium al owner principal.`,
    }, { quoted: msg });
  }
  const data = loadGacha();
  const user = getUser(data, sender, from);
  const rollCd = getRollCooldownMs(sock);
  const elapsed = Date.now() - (user.lastRollAt || 0);
  if (elapsed < rollCd) {
    return sock.sendMessage(from, {
      text: `⏳ Espera *${fmtTimeLeft(rollCd - elapsed)}* para volver a tirar. 🔥`,
    }, { quoted: msg });
  }
  const unitCost = getRollCost(sock);
  // 15% dto en lote
  const totalCost = Math.max(1, Math.floor(unitCost * n * 0.85));
  const ecoData = economy.loadEconomy();
  const ecoUser = economy.getEcoUser(ecoData, sender, from);
  if ((ecoUser.wallet || 0) < totalCost) {
    return sock.sendMessage(from, {
      text: `❌ Necesitas *${totalCost} coins* para un x${n} (dto premium 15%).\nTienes: *${ecoUser.wallet || 0}*`,
    }, { quoted: msg });
  }
  ecoUser.wallet -= totalCost;
  economy.saveEconomy(ecoData);
  user.lastRollAt = Date.now();

  const results = [];
  for (let i = 0; i < n; i++) {
    const base = withPity(user, pickWithLuck(sock, rollCharacter), () => rollFromRarity(CHARACTERS_DB));
    results.push((await anilist.pick("any", base.rarity)) || base);
  }
  const RRANK = { R: 1, SR: 2, SSR: 3 };
  results.sort((a, b) => {
    const rd = (RRANK[b.rarity] || 0) - (RRANK[a.rarity] || 0);
    if (rd !== 0) return rd;
    return (b.value || 0) - (a.value || 0);
  });
  const best = results[0];
  // v2.6.100 · El multi-roll deja TODOS los personajes reclamables
  // (antes solo el mejor y los otros 9 se perdían).
  data.lastRolls[from] = { char: best, chars: results, multi: true, time: Date.now() };
  saveGacha(data);

  const lines = results.map((c, i) => {
    const em = RARITY_EMOJI[c.rarity] || "•";
    return `${i + 1}. ${em} *${c.name}* (${c.rarity}) — ${c.series}`;
  });
  const text =
    `🎰 *Multi-roll x${n}* 🔥\n` +
    `Costo: *${totalCost} coins* (−15% lote)\n\n` +
    lines.join("\n") +
    `\n\n⭐ *Mejor resultado:* ${RARITY_EMOJI[best.rarity]} *${best.name}* · ${best.rarity} · ${best.series}\n` +
    `🎁 *!claim* reclama TODOS · *!claim 3* reclama el n.º 3 · *!claim <nombre>* por nombre\n` +
    `_Ventana de claim: ${Math.round(getClaimWindowMs(sock) / 60000)} min_`;

  try {
    await sendGacha(sock, from, { text }, { quoted: msg });
  } catch (e) {
    logError("[multiroll] resultado no salió, reembolso:", e);
    makeRollRefund({ economy, sender, from, data, user, cooldownField: "lastRollAt", charge: totalCost, freeRoll: false })();
    try {
      await sock.sendMessage(from, { text: "⏳ WhatsApp está limitando los envíos de este bot por un momento. Tu multi-roll no se cobró: espera unos segundos y vuelve a intentarlo." }, { quoted: msg });
    } catch {}
  }
}

module.exports = {
  cmdRollWaifu, cmdMultiRoll, cmdClaim, cmdHarem, cmdCharInfo, cmdDeleteWaifu,
  cmdGiveChar, cmdTrade, cmdSetFav, cmdDelFav, cmdVote,
  cmdWaifusTop, cmdFavTop, cmdSerieList, cmdSerieInfo, cmdGachaInfo,
  cmdSetClaimMsg, cmdDelClaimMsg, cmdHaremShop, cmdSell, cmdBuyChar,
  cmdRemoveSale, cmdCharImage, cmdGiveAllHarem, cmdRobWaifu,
  loadGacha, getUser,
  fetchCharImage, rollCharacterForGuessGame, fetchRandomWaifuFromPinterest,
  fetchRandomNekoFromPinterest,
  cmdRollWaifuCharacter, cmdRollNekoCharacter,
  cmdSetRw, cmdClearRw, cmdSearchRw,
  setForcedRoll, clearForcedRoll, peekForcedRoll, findCharFuzzy, searchChars,
  cmdHaremBattle, cmdAcceptHaremBattle, cmdHaremBattleCancel,
  // Premium (main.js registra el checker)
  setPremiumChecker,
  isPremiumSock,
  getClaimWindowMs,
  claimBonusFor,
  duplicateRateFor,
  pickWithLuck,
  freeRollReady,
  resetGachaUsers,
  PREMIUM_ROLL,
};
