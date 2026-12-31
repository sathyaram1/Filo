// «Apri file» di uno scaricamento (#3496): cosa si apre in Filo e cosa va al suo programma. Un file che il sistema apre
// già bene resta suo; in Filo vengono gli archivi, i nomi sbagliati e ciò che nessun programma sa aprire.
'use strict';

const { riconosci, bugiardo, estensione } = require('./riconosci');

async function inFilo(percorso) {
  let r;
  try { r = await riconosci(percorso); } catch (_) { return false; }
  if (r.come === 'archivio' || r.come === 'p7m') return true;
  return bugiardo(r) || !estensione(percorso);
}

/** `colProgramma`: apre il file col sistema e risolve con l'errore, o ''. */
async function apri(percorso, win, provenienza, colProgramma) {
  const Contenuto = require('./contenuto');
  if (await inFilo(percorso)) {
    const r = await Contenuto.apri(percorso, win, { provenienza });
    if (r.ok) return { ok: true, inFilo: true };
    if (r.motivo !== 'programma') return { ok: false, error: r.frase || 'Filo non riesce ad aprire questo file' };
  }
  let errore;
  try { errore = await colProgramma(); } catch (e) { errore = String((e && e.message) || e); }
  if (!errore) return { ok: true };
  const r = await Contenuto.apri(percorso, win, { provenienza, forza: true, senzaProgramma: true });
  return r.ok ? { ok: true, inFilo: true } : { ok: false, error: r.frase || errore };
}

/** Uno scaricamento che non è un foglio. `colSistema`: `shell.openPath`, la sola strada di un programma. */
function apriVoce(rec, opts, provenienza, colSistema) {
  const o = (!rec.exe && opts) || {};
  // Una foto va nel lettore di Filo, come da ogni altra strada (#3489); se non la sa aprire, dal suo programma.
  const foto = () => !!(o.inScheda && o.inScheda(rec.savePath));
  if (o.win) return apri(rec.savePath, o.win, provenienza, () => (foto() ? '' : colSistema(rec.savePath)));
  try {
    if (foto()) return { ok: true };
    const r = colSistema(rec.savePath);
    // openPath ritorna una stringa d'errore (non vuota) se non riesce.
    if (r && typeof r.then === 'function') {
      return r.then((msg) => (msg ? { ok: false, error: msg } : { ok: true }));
    }
    return { ok: true };
  } catch (e) { return { ok: false, error: e?.message || 'apertura fallita' }; }
}

module.exports = { apriVoce };
