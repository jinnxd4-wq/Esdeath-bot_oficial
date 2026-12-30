// lib/participantPhoneIndex.js — v2.6.60
// Índice bareNumber → teléfono de un participante, construido UNA vez por
// invocación de !bots. Antes resolveReal() recorría TODOS los participantes
// por cada sub-bot (O(S×P): ~26.500 iteraciones con 53 subs × 500 miembros);
// ahora cada búsqueda es O(1).
//
// La búsqueda conserva el desempate del bucle original: se paraba en el
// PRIMER participante que coincidiera con el lid o con el id del socket.
// Si lid e id coinciden en participantes distintos, gana el de menor índice.
"use strict";

/**
 * Construye el índice a partir de la lista de participantes de groupMetadata.
 * @param {Array} participants - metadata.participants (o [])
 * @param {Function} bare - normalizador bareNumber (main.js)
 * @returns {Map<string, { phone: string, idx: number }>} bareId -> { phone, idx }
 */
function buildParticipantPhoneIndex(participants, bare) {
  const index = new Map();
  const list = Array.isArray(participants) ? participants : [];
  list.forEach((p, idx) => {
    const phone = bare(p.phoneNumber || p.pn || p.jid || p.id);
    if (!phone) return;
    for (const raw of [p.id, p.jid, p.lid]) {
      const b = bare(raw);
      if (b && !index.has(b)) index.set(b, { phone, idx });
    }
  });
  return index;
}

/**
 * Busca el teléfono real de un socket en el índice.
 * @param {Map} index - resultado de buildParticipantPhoneIndex
 * @param {string} lidBare - bareNumber(sock.user?.lid)
 * @param {string} idBare - bareNumber(sock.user?.id)
 * @returns {string|null} teléfono (bareNumber) o null si no hay coincidencia
 */
function lookupParticipantPhone(index, lidBare, idBare) {
  const lidHit = lidBare ? index.get(lidBare) : undefined;
  const idHit = idBare ? index.get(idBare) : undefined;
  if (lidHit && idHit) return lidHit.idx <= idHit.idx ? lidHit.phone : idHit.phone;
  return (lidHit || idHit || {}).phone || null;
}

module.exports = { buildParticipantPhoneIndex, lookupParticipantPhone };
