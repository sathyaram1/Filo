// Handler di dominio: le partenze che l'owner cambia per tutti (#3072). Solo l'owner, solo da una pagina di Filo; il
// server ricontrolla con le sue regole. Il canale sta in services/partenze.js; prove: tests/partenze.spec.mjs.
'use strict';

const auth = require('../../auth/google-auth');
const Partenze = require('../partenze');
const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;

  const owner = (handler) => soloFilo(async (msg) => {
    if (!auth.isAdmin()) return { ok: false, code: 'not_admin', error: 'Questa pagina è dell\'owner: accedi con il suo account.' };
    try {
      return await handler(msg || {});
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  });

  on(MSG.PARTENZE_GET, owner(async (msg) => {
    // `inMemoria`: la pagina rilegge dopo un avviso di cambio, e il documento è appena arrivato.
    if (msg.inMemoria !== true) await require('../defaultsStore').refresh().catch(() => {});
    return { ok: true, ...Partenze.perGestione() };
  }));
  on(MSG.PARTENZE_CAMBIA, owner(async (msg) => Partenze.cambia({ voce: String(msg.voce || ''), valore: msg.valore }, await auth.getIdToken())));
  on(MSG.PARTENZE_REGISTRO, owner(async (msg) => {
    const r = await Partenze.registro(await auth.getIdToken(), { pagina: String(msg.pagina || '') });
    return { ok: true, righe: r.righe.map(Partenze.inParole), dopo: r.dopo };
  }));
  on(MSG.PARTENZE_ANNULLA, owner(async (msg) => Partenze.annulla(String(msg.id || ''), await auth.getIdToken())));
};
