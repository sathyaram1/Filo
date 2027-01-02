// Dove cade nella barra laterale una voce lasciata all'altezza `y`, per chi disegna la linea (src/renderer/barra.js) e per
// chi posa quella arrivata dal tasto destro (src/main/barra/trascina.js). Pura.

(function (global) {
  'use strict';

  // `voci`, dall'alto: { id, zona, alto, basso } per le voci in vista, { vuoto: true, alto, basso, nascoste } per il vuoto
  // fra alto e basso. Il vuoto vale per metà: sopra è la fine dell'alto, sotto l'inizio del basso. Una voce posata sotto
  // l'ultima in vista va davanti alle `nascoste`, o sparirebbe con loro. `indice`: la voce davanti a cui cade.
  function posto(voci, y, escluso) {
    for (const [indice, m] of voci.entries()) {
      if ((!m.vuoto && m.id === escluso) || y >= (m.alto + m.basso) / 2) continue;
      if (m.vuoto) return { target: 'bar', beforeId: (m.nascoste || []).find((id) => id !== escluso) || null, indice };
      return { target: m.zona, beforeId: m.id, indice };
    }
    return { target: voci.length ? 'basso' : 'bar', beforeId: null, indice: voci.length };
  }

  global.SN_POSTO_IN_BARRA = Object.freeze({ posto });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_POSTO_IN_BARRA;
})(typeof globalThis !== 'undefined' ? globalThis : self);
