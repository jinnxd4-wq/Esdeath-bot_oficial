// ── lib/fruitGame.js ─────────────────────────────────────────────────────────
// Datos y lógica pura del juego "Adivina la fruta" (!fruta).
// Sin dependencias: se puede probar sin node_modules (games.js necesita
// chess.js y no se puede cargar en este entorno).
//
// Las fotos son de Wikimedia Commons (fotos libres, URLs directas
// verificadas una a una con HTTP 200). Si una foto deja de cargar en el
// despliegue, la ronda cae al modo pista (nunca se rompe el juego).

const FRUITS = [
  { name: "manzana", emoji: "🍎", aliases: ["manzana"], clue: "Es roja o verde, cruje al morderla y dicen que una al día te mantiene sano.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/15/Red_Apple.jpg/960px-Red_Apple.jpg" },
  { name: "plátano", emoji: "🍌", aliases: ["platano", "banana", "guineo", "banano"], clue: "Amarillo, curvo y dulce; es la fruta favorita de los monos.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/Bananas_on_black_background_02.jpg/960px-Bananas_on_black_background_02.jpg" },
  { name: "naranja", emoji: "🍊", aliases: ["naranja", "china"], clue: "Redonda y naranja, llena de jugo y vitamina C.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Ambersweet_oranges.jpg/960px-Ambersweet_oranges.jpg" },
  { name: "uva", emoji: "🍇", aliases: ["uva"], clue: "Pequeña y redonda, crece en racimos y de mí sale el vino.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5e/Wine_grapes03.jpg/960px-Wine_grapes03.jpg" },
  { name: "fresa", emoji: "🍓", aliases: ["fresa", "frutilla"], clue: "Roja, con las semillitas por fuera y forma de corazón.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4c/Garden_strawberry_%28Fragaria_%C3%97_ananassa%29_single2.jpg/960px-Garden_strawberry_%28Fragaria_%C3%97_ananassa%29_single2.jpg" },
  { name: "piña", emoji: "🍍", aliases: ["pina", "anana", "ananas"], clue: "Tengo corona de hojas, piel áspera y por dentro soy dulce y amarilla.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/Pineapple_fruit_2.jpg/960px-Pineapple_fruit_2.jpg" },
  { name: "mango", emoji: "🥭", aliases: ["mango"], clue: "Dulce y jugoso, amarillo por dentro; en Cuba hay de muchas clases.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Mango_fruit_Nam_Dok_Mai.jpg/960px-Mango_fruit_Nam_Dok_Mai.jpg" },
  { name: "sandía", emoji: "🍉", aliases: ["sandia"], clue: "Grande, verde por fuera y roja por dentro, llena de agua.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0c/Citrullus_lanatus_03.JPG/960px-Citrullus_lanatus_03.JPG" },
  { name: "limón", emoji: "🍋", aliases: ["limon"], clue: "Ácido y amarillo, lo exprimes en el agua y en el pescado.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e4/Lemon.jpg/960px-Lemon.jpg" },
  { name: "cereza", emoji: "🍒", aliases: ["cereza"], clue: "Pequeña, roja y con un rabito; va encima de los helados.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bb/Cherry_Stella444.jpg/960px-Cherry_Stella444.jpg" },
  { name: "melocotón", emoji: "🍑", aliases: ["melocoton", "durazno"], clue: "Dulce y con pelusita, con un hueso grande en el centro.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Autumn_Red_peaches.jpg/960px-Autumn_Red_peaches.jpg" },
  { name: "pera", emoji: "🍐", aliases: ["pera"], clue: "Verde, con forma de campana y muy jugosa.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/D%27anjou_pear.jpg/960px-D%27anjou_pear.jpg" },
  { name: "kiwi", emoji: "🥝", aliases: ["kiwi"], clue: "Marrón y peludo por fuera, verde brillante por dentro.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b8/Kiwi_%28Actinidia_chinensis%29_1_Luc_Viatour.jpg/960px-Kiwi_%28Actinidia_chinensis%29_1_Luc_Viatour.jpg" },
  { name: "coco", emoji: "🥥", aliases: ["coco"], clue: "Duro como una piedra, con agua dulce adentro y piel peluda.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f1/Coconuts_-_single_and_cracked_open.jpg/960px-Coconuts_-_single_and_cracked_open.jpg" },
  { name: "melón", emoji: "🍈", aliases: ["melon"], clue: "Grande y redondo, de piel clara y dulce por dentro.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/Cucumis_melo_on_white_background.jpg/960px-Cucumis_melo_on_white_background.jpg" },
  { name: "papaya", emoji: "", aliases: ["papaya", "fruta bomba"], clue: "En Cuba me llaman fruta bomba; por dentro soy naranja y dulce.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/Papaya_-_longitudinal_section.jpg/960px-Papaya_-_longitudinal_section.jpg" },
  { name: "aguacate", emoji: "🥑", aliases: ["aguacate"], clue: "Verde por fuera, cremoso por dentro y con un hueso enorme.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/Avocado_Hass_-_single_and_halved.jpg/960px-Avocado_Hass_-_single_and_halved.jpg" },
  { name: "arándano", emoji: "🫐", aliases: ["arandano", "blueberry"], clue: "Pequeño y azul, me ponen en los panqueques y en los jugos.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Blueberries-In-Pack.jpg/960px-Blueberries-In-Pack.jpg" },
  { name: "frambuesa", emoji: "", aliases: ["frambuesa", "raspberry"], clue: "Roja y dulce, me parezco a una mora pero soy más suave.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/99/Raspberry_-_whole_%28Rubus_idaeus%29.jpg/960px-Raspberry_-_whole_%28Rubus_idaeus%29.jpg" },
  { name: "mandarina", emoji: "🍊", aliases: ["mandarina"], clue: "Como una naranja pequeña, fácil de pelar y dulce.", image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/49/Mandarin_Oranges_%28Citrus_Reticulata%29.jpg/960px-Mandarin_Oranges_%28Citrus_Reticulata%29.jpg" },
];

// Modos de ronda: la foto es la protagonista (50%), la pista y las letras
// revueltas dan variedad (25% cada una).
const FRUIT_MODES = ["imagen", "pista", "letras"];

// Normaliza una respuesta: minúsculas, sin tildes, espacios colapsados y
// plural tolerante ("uvas" vale como "uva"). Se aplica igual a la respuesta
// y a los alias, así que nunca hay que mantener dos listas.
function normalizeFruitGuess(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .replace(/s$/, "");
}

// Devuelve la fruta cuya lista de alias contiene la respuesta, o null.
// La respuesta debe ser EXACTAMENTE el nombre (no vale "me gusta la
// manzana"): así un mensaje normal nunca se traga por accidente.
function findFruit(text) {
  const norm = normalizeFruitGuess(text);
  if (!norm || norm.length > 30) return null;
  return FRUITS.find((f) => f.aliases.some((a) => normalizeFruitGuess(a) === norm)) || null;
}

// Fruta al azar; si se pasa la anterior, no se repite seguida.
function pickFruit(lastName) {
  const pool = lastName ? FRUITS.filter((f) => f.name !== lastName) : FRUITS;
  return pool[Math.floor(Math.random() * pool.length)];
}

function pickMode() {
  const r = Math.random();
  if (r < 0.5) return "imagen";
  if (r < 0.75) return "pista";
  return "letras";
}

// Revuelve las letras del nombre (sin tildes, en mayúsculas) y las devuelve
// separadas por espacios. Nunca devuelve el nombre tal cual: si tras varios
// intentos sigue igual (palabras cortas con letras repetidas, ej. "coco"),
// usa el nombre al revés.
function scrambleWord(word) {
  const clean = String(word || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const letters = clean.split("");
  if (letters.length < 2) return clean;
  let out = clean;
  for (let i = 0; i < 20 && out === clean; i++) {
    const a = [...letters];
    for (let j = a.length - 1; j > 0; j--) {
      const k = Math.floor(Math.random() * (j + 1));
      [a[j], a[k]] = [a[k], a[j]];
    }
    out = a.join("");
  }
  if (out === clean) out = clean.split("").reverse().join("");
  return out.split("").join(" ");
}

// "🍎 Manzana" (o solo "Papaya" si la fruta no tiene emoji propio).
function fruitDisplay(fruit) {
  const name = fruit.name.charAt(0).toUpperCase() + fruit.name.slice(1);
  return fruit.emoji ? `${fruit.emoji} ${name}` : name;
}

module.exports = {
  FRUITS,
  FRUIT_MODES,
  normalizeFruitGuess,
  findFruit,
  pickFruit,
  pickMode,
  scrambleWord,
  fruitDisplay,
};
