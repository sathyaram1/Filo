// La ricerca nel contenuto per l'app File (#4486), sui documenti che l'indice ha già letto (documentiIndice.js): ogni
// parola deve stare nel documento, e una che non c'è si prova con un errore di battitura. Prove: cartelleNomi.test.mjs.

'use strict';

const Ricerca = require('../documentiRicerca');

const F = () => globalThis.SN_FILE_APP;
const fiato = () => new Promise((r) => { setImmediate(r); });
const contiene = (piano, w) => piano.startsWith(w) || piano.includes(` ${w}`);

// Le parole di tutti i documenti, per gli errori di battitura: si rifanno quando i documenti cambiano, a pezzi per non
// fermare le finestre.
let vocabolario = { chiave: '', parole: new Set() };
async function paroleDi(documenti, segnale) {
  const chiave = `${documenti.length}:${documenti.reduce((a, d) => a + d.piano.length, 0)}`;
  if (vocabolario.chiave === chiave) return vocabolario.parole;
  const parole = new Set();
  for (let i = 0; i < documenti.length; i++) {
    if (i % 20 === 19) { await fiato(); if (segnale && segnale.aborted) return new Set(); }
    for (const w of documenti[i].piano.split(' ')) if (w.length > 3) parole.add(w);
  }
  vocabolario = { chiave, parole };
  return parole;
}

// La riga ne mostra poche parole: la frase comincia poco prima di quella cercata, così si vede.
function dallaParola(frase, parola) {
  const piano = F().piega(frase);
  const i = Math.min(...parola.split(' ').map((w) => piano.indexOf(w)).filter((n) => n >= 0));
  if (!(i > 28) || !Number.isFinite(i) || piano.length !== frase.length) return frase;
  return `…${frase.slice(frase.indexOf(' ', i - 24) + 1)}`;
}

/** `interi`: anche le pagine dei documenti lunghi che stanno sul disco. → { voci: [{ percorso, frase, pagina }], lunghi, legge } */
async function cerca(parole, { limite = 40, segnale = null, interi = false } = {}) {
  const { documenti, legge } = await require('../documentiIndice').giaLetti();
  const forme = [];
  for (const q of parole) {
    if (documenti.some((d) => contiene(d.piano, q) || contiene(d.nome, q))) { forme.push([q]); continue; }
    const simili = [];
    for (const w of await paroleDi(documenti, segnale)) if (F().somiglia(q, w) === 3) simili.push(w);
    forme.push(simili.length ? simili.slice(0, 12) : [q]);
  }
  const tutte = (piano, nome) => forme.every((ff) => ff.some((w) => contiene(piano, w) || contiene(nome, w)));
  const nelTesto = (piano) => forme.some((ff) => ff.some((w) => contiene(piano, w)));
  const trovati = []; const lunghi = [];
  for (const d of documenti) {
    if (tutte(d.piano, d.nome)) { if (nelTesto(d.piano)) trovati.push({ d, testo: d.testo, piano: d.piano }); } else if (d.intero) lunghi.push(d);
  }
  if (interi) {
    for (let i = 0; i < lunghi.length && trovati.length < limite; i += 4) {
      if (segnale && segnale.aborted) return { voci: [], lunghi: 0, legge };
      for (const x of await Promise.all(lunghi.slice(i, i + 4).map(async (d) => { try { return { d, ...(await d.intero()) }; } catch (_) { return null; } }))) {
        if (x && tutte(x.piano, x.d.nome)) trovati.push(x);
      }
    }
  }
  const voci = trovati.slice(0, limite).map((x) => {
    const parola = forme.map((ff) => ff.find((w) => contiene(x.piano, w))).filter(Boolean).join(' ');
    const { testo, pagina } = Ricerca.squarcioConPagina(x.testo, parola, 150);
    return { percorso: x.d.p, frase: dallaParola(testo.replace(/\s+/g, ' ').trim(), parola), pagina: x.d.pagine > 1 ? pagina : 0, parole: parola };
  });
  return { voci, lunghi: interi ? 0 : lunghi.length, legge };
}

module.exports = { cerca };
