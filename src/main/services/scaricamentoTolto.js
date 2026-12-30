// Lo scaricamento appena tolto dall'elenco, dal tasto destro o dal pulsante, nella pagina e nel pannello: tolto per sbaglio,
// torna dall'avviso (#2556). Basta l'ultimo, e solo finché Filo è aperto. Lo usa downloads.js, che gli dà il registro.
// Prove: tests/downloads-page.spec.mjs, tests/scaricamenti-pannello-tasto-destro.spec.mjs.

const { rifacibile } = require('../../shared/azioniScaricamento');

module.exports = function creaTolto({ records, scopeOf, elenco, persist, broadcast, riprova, shellToast, shortName }) {
  let ultima = null;

  function tolto(rec, daRifare, scope = '') {
    ultima = { rec, daRifare };
    shellToast(`${shortName(rec.filename || 'Lo scaricamento')} non è più nell’elenco`, {
      durationSec: 10, tipo: 'download_tolto', indirizzo: rec.url,
      actions: [{ label: 'Annulla', verbo: 'undo', rimettiDownloadId: rec.id }],
    }, scope);
  }

  function rimetti(id, scope = '') {
    const t = ultima;
    if (!t || t.rec.id !== id || scopeOf(t.rec) !== String(scope || '') || records.has(id)) return { ok: false, error: 'Non si può più rimettere', ...elenco(scope) };
    ultima = null;
    if (t.daRifare) Object.assign(t.rec, { state: 'cancelled', paused: false, endedAt: t.rec.endedAt || new Date().toISOString() });
    records.set(id, t.rec);
    persist();
    broadcast('progress', t.rec);
    // Fermato togliendolo: rimesso, riparte da capo.
    if (t.daRifare && rifacibile(t.rec)) return riprova(id, scope);
    return { ok: true, ...elenco(scope) };
  }

  return { tolto, rimetti };
};
