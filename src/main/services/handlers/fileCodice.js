// I file del computer nell'Editor (#1435): aprire, leggere e riscrivere i file che l'utente ha scelto. Solo dalle
// pagine dell'Editor (filo://editor/): il resto di Filo non ha motivo di toccare il disco da qui. Regole: fileCodice.js.
'use strict';

const FileCodice = require('../fileCodice');

const vietato = { ok: false, code: 'forbidden', error: 'forbidden' };
const dallEditor = (origin) => /^filo:\/\/editor\//i.test(String(origin || ''));
const finestra = (sender) => (sender && sender.win && !sender.win.isDestroyed() ? sender.win : null);

// Il primo file si apre nella scheda che lo chiede (`qui`), gli altri in schede loro.
async function apri(percorsi, sender, qui) {
  const lista = (Array.isArray(percorsi) ? percorsi : []).filter((p) => typeof p === 'string' && p).slice(0, 50);
  if (!lista.length) return { ok: true, primo: null, errori: [] };
  const errori = [];
  let primo = null;
  let resto = lista;
  if (qui) {
    for (let i = 0; i < lista.length && !primo; i++) {
      const r = await FileCodice.registra(lista[i]);
      if (r.ok) primo = r.id;
      else errori.push({ motivo: r.motivo, nome: r.nome, frase: FileCodice.frase(r) });
      resto = lista.slice(i + 1);
    }
  }
  const altri = await FileCodice.apriInSchede(resto, finestra(sender), { avvisa: false });
  return { ok: true, primo, aperti: altri.aperti, errori: [...errori, ...altri.errori] };
}

module.exports = function registra(on) {
  const MSG = globalThis.SN_MSG.MSG;
  on(MSG.CODICE_SCEGLI, async (msg, sender, origin) => {
    if (!dallEditor(origin)) return vietato;
    const percorsi = await FileCodice.scegli(finestra(sender));
    return apri(percorsi, sender, !!(msg && msg.qui));
  });
  on(MSG.CODICE_APRI_PERCORSI, async (msg, sender, origin) => (
    dallEditor(origin) ? apri(msg && msg.percorsi, sender, !!(msg && msg.qui)) : vietato));
  on(MSG.CODICE_LEGGI, async (msg, _s, origin) => (dallEditor(origin) ? FileCodice.leggi(msg && msg.id) : vietato));
  on(MSG.CODICE_SCRIVI, async (msg, _s, origin) => (
    dallEditor(origin) ? FileCodice.scrivi(msg && msg.id, msg && msg.testo, msg && msg.formato) : vietato));
  on(MSG.CODICE_STATO, async (msg, _s, origin) => (dallEditor(origin) ? FileCodice.stato(msg && msg.id) : vietato));
  on(MSG.CODICE_ELENCO, async (_m, _s, origin) => (dallEditor(origin) ? { ok: true, file: await FileCodice.elenco() } : vietato));
  on(MSG.CODICE_TOGLI, async (msg, _s, origin) => (dallEditor(origin) ? FileCodice.togli(msg && msg.id) : vietato));
  on(MSG.CODICE_RIMETTI, async (msg, _s, origin) => (dallEditor(origin) ? FileCodice.rimetti(msg && msg.voce) : vietato));
  on(MSG.CODICE_MOSTRA_NELLA_CARTELLA, async (msg, _s, origin) => {
    if (!dallEditor(origin)) return vietato;
    const p = await FileCodice.percorsoDi(msg && msg.id);
    if (!p) return { ok: false, motivo: 'ignoto' };
    try { require('electron').shell.showItemInFolder(p); return { ok: true }; } catch (_) { return { ok: false, motivo: 'altro' }; }
  });
};
