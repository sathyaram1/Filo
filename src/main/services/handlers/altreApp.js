// #779 — le porte della pagina Preferenze verso il componente delle altre applicazioni. Installano un programma e aprono i
// pannelli del sistema: nessun sito le raggiunge (soloFilo). Accendere e spegnere passa dalle impostazioni, non da qui.
'use strict';

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG, broadcastToFiloPages } = ctx;
  const AltreApp = require('../altreApp');

  AltreApp.suCambio((stato) => broadcastToFiloPages({ type: MSG.ALTRE_APP_CAMBIATO, stato }));

  on(MSG.ALTRE_APP_STATO, soloFilo(async () => ({ ok: true, stato: await AltreApp.statoPerPagina({ verifica: true }) })));
  on(MSG.ALTRE_APP_REINSTALLA, soloFilo(async () => AltreApp.reinstalla()));
  on(MSG.ALTRE_APP_PERMESSO, soloFilo(async (msg) => {
    const id = msg && typeof msg.permesso === 'string' ? msg.permesso : '';
    return AltreApp.chiediPermesso(id);
  }));
  // #782 — la risposta alla domanda dei 40 passi: solo per la chat di questa pagina.
  const LavoroFuori = require('../altreApp/lavoroFuori');
  const chiave = (msg, sender) => LavoroFuori.chiaveDi({ chatId: msg && typeof msg.chatId === 'string' ? msg.chatId : '', sender });
  on(MSG.FUORI_CONTINUA, soloFilo(async (msg, sender) => LavoroFuori.continua(chiave(msg, sender))));
  on(MSG.FUORI_BASTA, soloFilo(async (msg, sender) => LavoroFuori.basta(chiave(msg, sender))));

  // I nomi vengono dal sistema e la pagina li scrive come testo; quelli di Filo restano fuori come nel gate.
  on(MSG.ALTRE_APP_APERTE, soloFilo(async () => {
    let s = {};
    try { s = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
    if (!AltreApp.attiva(s)) return { ok: true, aperte: [] };
    let w = null;
    try { w = await AltreApp.computerDriver.windows(); } catch (_) { w = null; }
    if (!w || !w.ok) return { ok: true, aperte: [] };
    const { diFilo } = require('../altreApp/usoComputer');
    const nomi = new Map();
    for (const f of w.finestre) {
      const nome = globalThis.SN_APP_PERMESSE.nomeSalvato(f.applicazione).slice(0, globalThis.SN_APP_PERMESSE.TETTO_NOME);
      if (nome && !diFilo(f, process.pid) && !nomi.has(nome.toLowerCase())) nomi.set(nome.toLowerCase(), nome);
    }
    return { ok: true, aperte: [...nomi.values()] };
  }));
};
