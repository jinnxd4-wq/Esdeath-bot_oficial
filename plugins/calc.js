/**
 * plugins/calc.js — calculadora segura
 * !calc / !calcular / !calculadora <expresión>
 * Solo números y operadores; sin variables ni llamadas.
 * v2.6.205 · único !calc del bot (se quitó el case del switch). "math" se quitó
 * porque !math es el reto de matemáticas de la economía (main.js).
 * Coma decimal (2,5) y porcentaje (200*10%) bien interpretados.
 */
module.exports = {
  name: ["calc", "calcular", "calculadora"],
  description: "Calcula una expresión matemática simple",
  ownerOnly: false,
  async run(ctx) {
    const { args, reply, usedPrefix, command } = ctx;
    const expr = args.join(" ").trim();
    if (!expr) {
      await reply({
        text:
          `❄ Uso: *${usedPrefix}${command} (2+3)*5*\n` +
          `Operadores: \`+\` \`-\` \`*\` \`/\` \`%\` \`^\` \`()\``,
      });
      return;
    }
    if (expr.length > 120) {
      await reply({ text: "❄ Expresión demasiado larga (máx. 120 caracteres)." });
      return;
    }
    // Solo dígitos, espacios y operadores seguros
    if (!/^[\d\s+\-*/().%,^]+$/.test(expr)) {
      await reply({ text: "❄ Solo números y operadores + - * / ( ) % ^" });
      return;
    }
    // Evitar notación científica / exponentes enormes por repetición
    if (/\*{3,}|\^{3,}/.test(expr) || (expr.match(/\d/g) || []).length > 40) {
      await reply({ text: "❄ Expresión no permitida." });
      return;
    }
    try {
      // v2.6.205 · "2,5" = 2.5 (antes JS lo leía como operador coma) y
      // "N%" = N/100 (antes "200*10%" acababa en "/100*" y daba error).
      const safe = expr
        .replace(/(\d),(\d)/g, "$1.$2")
        .replace(/,/g, "")
        .replace(/\^/g, "**")
        .replace(/(\d+(?:\.\d+)?)\s*%/g, "($1/100)");
      // eslint-disable-next-line no-new-func
      const result = Function(`"use strict"; return (${safe})`)();
      if (typeof result !== "number" || !Number.isFinite(result)) {
        await reply({ text: "❄ Resultado no válido (¿división por cero?)." });
        return;
      }
      // Evitar notación científica fea en enteros grandes
      const shown =
        Number.isInteger(result) && Math.abs(result) < 1e15
          ? String(result)
          : Number(result.toPrecision(12)).toString();
      await reply({ text: `🔢 *${expr}* = *${shown}*` });
    } catch {
      await reply({ text: "❄ Expresión inválida." });
    }
  },
};
