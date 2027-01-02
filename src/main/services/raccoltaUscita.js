// L'uscita di un comando tenuta in memoria: l'inizio e la fine, con scritto nel punto del taglio quanto manca.
// La fine non si perde mai: è lì che un comando dice perché non è riuscito (#4313.2).
// Prove: tests/unit/comandiLunghi.test.mjs.

'use strict';

const alta = (c) => c >= 0xD800 && c <= 0xDBFF;
const bassa = (c) => c >= 0xDC00 && c <= 0xDFFF;

// Un'emoji occupa due unità di testo: un taglio in mezzo lascerebbe un rombo.
function inizio(s, n) {
  const t = s.slice(0, n);
  return alta(t.charCodeAt(t.length - 1)) ? t.slice(0, -1) : t;
}
function fine(s, n) {
  const t = s.length > n ? s.slice(s.length - n) : s;
  return bassa(t.charCodeAt(0)) ? t.slice(1) : t;
}

function unisci(prima, dopo, totale) {
  const N = globalThis.SN_NUMERI;
  const mancano = totale - prima.length - dopo.length;
  return { text: `${prima}\n[… qui mancano ${N ? N.cifra(mancano) : mancano} caratteri: l'uscita era troppo lunga per tenerla tutta …]\n${dopo}`, truncated: true };
}

// Oltre `tetto` caratteri restano metà inizio e metà fine.
function raccogli(tetto) {
  const meta = Math.floor(tetto / 2);
  let testa = '';
  let coda = '';
  let totale = 0;
  return {
    aggiungi(pezzo) {
      const s = String(pezzo);
      totale += s.length;
      const posto = Math.max(0, meta - testa.length);
      if (posto) testa += s.slice(0, posto);
      coda += s.slice(posto);
      if (coda.length > tetto) coda = coda.slice(-meta);
    },
    ultimi: (n) => fine(coda.length >= n ? coda : testa + coda, n),
    // `togli`: caratteri in fondo che non sono del comando (il segno della shell).
    testo(togli = 0) {
      const utile = totale - togli;
      if (testa.length + coda.length < totale) return unisci(inizio(testa, meta), fine(coda.slice(0, coda.length - togli), meta), utile);
      const tutto = (testa + coda).slice(0, utile);
      return tutto.length <= tetto ? { text: tutto, truncated: false } : unisci(inizio(tutto, meta), fine(tutto, meta), utile);
    },
  };
}

module.exports = { raccogli, inizio, fine };
