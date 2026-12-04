// Ctrl+Tab per uso recente (#2376), come Alt+Tab del sistema: l'ordine delle schede e il giro fatto tenendo Ctrl.
// Pura, senza Electron: tabs.js le passa le schede e attiva quella scelta al rilascio di Ctrl.
// Sentinella: tests/unit/schedeRecenti.test.mjs; prova dell'app: tests/ctrl-tab-recenti.spec.mjs.

// Dalla davanti alla guardata meno di recente («recente» = l'ultima volta che era davanti, `activateSeq`); quelle mai
// state davanti seguono, nell'ordine della barra. Chiuse e archiviate non sono fra le schede, e quindi non entrano.
function perUso(schede, attivaId) {
  const tutte = Array.isArray(schede) ? schede.filter(Boolean) : [];
  const seq = (t) => (t.id === attivaId ? Infinity : Number(t.activateSeq) || 0);
  return tutte.map((t, i) => ({ t, i })).sort((a, b) => (seq(b.t) - seq(a.t)) || (a.i - b.i)).map((x) => x.t);
}

// Un giro: il primo Tab porta alla seconda dell'elenco (con Maiusc all'ultima), i seguenti scorrono in tondo.
function giro() {
  let lista = null;
  let i = 0;
  let colpi = 0;
  return {
    get aperto() { return !!lista; },
    get colpi() { return colpi; },
    get lista() { return lista ? lista.slice() : []; },
    get indice() { return lista ? i : -1; },
    get scelta() { return lista ? lista[i] : null; },
    // `ids` vale solo al primo colpo: durante il giro l'elenco resta fermo. Null con meno di due schede.
    passo(ids, verso) {
      if (!lista) {
        if (!Array.isArray(ids) || ids.length < 2) return null;
        lista = ids.slice();
        i = 0;
        colpi = 0;
      }
      const n = lista.length;
      i = (i + (verso === 'prima' ? n - 1 : 1)) % n;
      colpi += 1;
      return lista[i];
    },
    // Una riga scelta col puntatore.
    punta(k) {
      if (lista && Number.isInteger(k) && k >= 0 && k < lista.length) i = k;
      return this.scelta;
    },
    // Una scheda chiusa durante il giro esce dall'elenco; la scelta resta sulla stessa, o passa alla successiva.
    togli(id) {
      if (!lista) return;
      const k = lista.indexOf(id);
      if (k < 0) return;
      lista.splice(k, 1);
      if (lista.length < 2) { lista = null; return; }
      if (k < i || i >= lista.length) i = (i - (k < i ? 1 : 0) + lista.length) % lista.length;
    },
    // Torna la scelta (null se annullato) e chiude il giro.
    chiudi({ annulla = false } = {}) {
      const s = lista && !annulla ? lista[i] : null;
      lista = null;
      i = 0;
      colpi = 0;
      return s;
    },
  };
}

module.exports = { perUso, giro };
