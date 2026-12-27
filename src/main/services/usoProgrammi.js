// Da quanto l'utente non torna su un programma (#2407). Usare una finestra la porta davanti alle altre: dall'ordine letto
// ogni qualche minuto si sa chi è stato usato nel frattempo, senza seguire il primo piano. Non legge il sistema.
// Prove: tests/unit/usoProgrammi.test.mjs.
'use strict';

function crea() {
  let inizio = null;
  let ultimo = 0;
  let ordine = [];
  const usata = new Map(); // finestra → l'ultima volta che può essere stata usata
  const programmi = new Map(); // chiave → { finestre, ultimo }

  const diFinestre = (ids, seIgnota) => Math.max(0, ...ids.map((x) => usata.get(x) ?? seIgnota));

  // `finestre`: dalla prima davanti all'ultima dietro.
  function segna(finestre, quando) {
    if (!Array.isArray(finestre)) return;
    // Alla prima lettura, o con l'orologio tornato indietro, di prima non si sa niente: si conta da adesso.
    if (inizio === null || quando < ultimo) {
      inizio = quando;
      usata.clear();
      programmi.clear();
      ordine = [];
    }
    const posto = new Map(ordine.map((x, i) => [x, i]));
    const ferme = new Set();
    // Chi non è stato toccato resta in fondo, nell'ordine di prima. Dal primo fuori posto in su si dà per usato.
    let sotto = Infinity;
    for (let i = finestre.length - 1; i > 0; i -= 1) {
      const p = posto.get(finestre[i]);
      if (p === undefined || p > sotto) break;
      ferme.add(finestre[i]);
      sotto = p;
    }
    const ora = new Set(finestre);
    for (const x of finestre) if (!ferme.has(x)) usata.set(x, quando);
    // Ridotta a icona o chiusa è un gesto dell'utente; quella che stava davanti è stata usata finché non l'ha lasciata.
    for (const x of ordine) if (!ora.has(x) || x === ordine[0]) usata.set(x, quando);
    ordine = [...finestre];
    ultimo = quando;
    if (usata.size > 1000) {
      const tenute = new Set([...ora, ...[...programmi.values()].flatMap((p) => p.finestre)]);
      for (const x of usata.keys()) if (!tenute.has(x)) usata.delete(x);
    }
  }

  // Il legame fra un programma e le sue finestre, com'è adesso. Chi si nasconde vicino all'orologio non ne ha più: vale
  // l'ultima che aveva.
  function lega(chiave, finestre, nato = 0) {
    if (inizio === null) return;
    const p = programmi.get(chiave);
    const ids = Array.isArray(finestre) ? finestre : [];
    if (!p && !ids.length) return;
    const seIgnota = Math.max(inizio, nato || 0);
    programmi.set(chiave, { finestre: ids, ultimo: Math.max(p ? p.ultimo : 0, p ? diFinestre(p.finestre, 0) : 0, diFinestre(ids, seIgnota)) });
  }

  // null quando non si sa: chi chiede non lo racconta come fermo.
  function fermoDa(chiave, adesso) {
    const p = programmi.get(chiave);
    if (!p) return null;
    return Math.max(0, adesso - Math.max(p.ultimo, diFinestre(p.finestre, 0)));
  }

  return { segna, lega, fermoDa };
}

module.exports = { crea };
