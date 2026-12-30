// lib/havanaTime.js — La hora en Cuba (America/Havana), no la del servidor.
//
// El panel va 4-5 h por delante, así que a las 3 de la mañana en Cuba el
// menú decía "este día" (para el servidor ya era de mañana). v2.6.47
// (Jinn: "pq siempre dice día si antes decía día o noche dependiendo").
//
// v2.6.52: esta función vivía en lib/menuHome.js, que se borró al restaurar
// el menú del primer zip; se mudó aquí tal cual para que el menú siga
// saludando según la hora de Cuba. Acepta una fecha para poder probarla
// con fechas fijas.
"use strict";

function getHavanaHour(date = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Havana",
      hour: "numeric",
      hourCycle: "h23",
    }).format(date)
  );
}

module.exports = { getHavanaHour };
