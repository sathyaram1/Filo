// I nomi di tutti i file del computer in memoria, e la ricerca fra loro mentre si scrive (#4486). Solo nomi e cartelle:
// niente contenuti, niente sul disco. Gira nel processo a parte nomiFiglio.js. Prove: tests/unit/cartelleElenco.test.mjs.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
require('../../../shared/fileApp.js');

const F = globalThis.SN_FILE_APP;
// Due milioni di nomi sono circa 400 MB: un computer di casa sta sotto il mezzo milione, oltre si dice che non ci sono tutti.
const NOMI_MAX = 2_000_000;
const RISULTATI = 200;
const INSIEME = 16;

function crea() {
  const nomi = []; const padri = []; const cartelle = [];
  const posti = new Map(); // parola → numeri dei nomi che la contengono
  const radici = new Map(); // numero → percorso intero
  function metti(nome, padre, cartella, radice = '') {
    const i = nomi.length;
    nomi.push(nome); padri.push(padre); cartelle.push(cartella ? 1 : 0);
    if (radice) { radici.set(i, radice); return i; }
    for (const w of new Set(F.spezza(nome))) { const l = posti.get(w); if (l) l.push(i); else posti.set(w, [i]); }
    return i;
  }
  function percorso(i) {
    const pezzi = [];
    while (!radici.has(i)) { pezzi.push(nomi[i]); i = padri[i]; }
    return path.join(radici.get(i), ...pezzi.reverse());
  }

  /** Le voci dove ogni parola trova qualcosa, le più somiglianti prima: { voci: [{ p, n, c }], altri }. */
  function cerca(parole, { limite = RISULTATI } = {}) {
    let buoni = null; // numero → quanto è lontano
    for (const q of parole) {
      const gradi = [[], [], [], []];
      for (const [w, l] of posti) { const g = F.somiglia(q, w); if (g >= 0) gradi[g].push(l); }
      // Gli errori di battitura si perdonano solo a una parola che scritta così non c'è.
      const usa = gradi[0].length || gradi[1].length ? gradi.slice(0, 2) : gradi[2].length ? [[], [], gradi[2]] : gradi;
      const trovati = new Map();
      usa.forEach((ll, g) => { for (const l of ll) for (const i of l) { if (buoni && !buoni.has(i)) continue; if (!trovati.has(i) || trovati.get(i) > g) trovati.set(i, g); } });
      if (buoni) for (const [i, g] of trovati) trovati.set(i, g + buoni.get(i));
      buoni = trovati;
      if (!buoni.size) return { voci: [], altri: 0 };
    }
    if (!buoni) return { voci: [], altri: 0 };
    const ordine = [...buoni].sort((a, b) => a[1] - b[1] || nomi[a[0]].length - nomi[b[0]].length || a[0] - b[0]);
    return { voci: ordine.slice(0, limite).map(([i, g]) => ({ p: percorso(i), n: nomi[i], c: !!cartelle[i], g })), altri: Math.max(0, ordine.length - limite) };
  }
  return { metti, cerca, percorso, quanti: () => nomi.length };
}

/**
 * Percorre le radici (le prime per prime) e riempie `m`. `salta`: nomi di cartelle; `fuori`: percorsi interi.
 * `via()` vero ferma il giro. → { pieno }
 */
async function percorri(m, radici, { salta = [], fuori = [], privatiIn = '', aperti = [], via = () => false } = {}) {
  const saltati = new Set(salta.map((s) => s.toLowerCase()));
  const basso = process.platform === 'win32' || process.platform === 'darwin';
  const norma = (p) => (basso ? p.toLowerCase() : p);
  const esclusi = new Set(fuori.map(norma));
  const fatte = new Set();
  const coda = [];
  for (const r of radici) coda.push([r, m.metti(path.basename(r) || r, -1, true, r), 0]);
  let pieno = false; let testa = 0; let attivi = 0;
  await new Promise((fine) => {
    const avanti = () => {
      if (pieno || via() || (testa >= coda.length && !attivi)) { if (!attivi) fine(); return; }
      while (attivi < INSIEME && testa < coda.length) {
        const [dir, n, prof] = coda[testa];
        coda[testa++] = null;
        if (fatte.has(norma(dir)) || esclusi.has(norma(dir)) || prof > 40) continue;
        fatte.add(norma(dir));
        attivi += 1;
        fsp.readdir(dir, { withFileTypes: true }).then((l) => {
          for (const d of l) {
            if (m.quanti() >= NOMI_MAX) { pieno = true; break; }
            const nome = d.name;
            if (nome.startsWith('.') || nome.startsWith('~$')) continue;
            const c = d.isDirectory();
            if (c && (saltati.has(nome.toLowerCase()) || esclusi.has(norma(path.join(dir, nome))))) continue;
            const i = m.metti(nome, n, c && !/\.app$/i.test(nome));
            if (!c || /\.app$/i.test(nome)) continue;
            // Della Libreria del Mac solo ciò che l'utente ci tiene davvero: il resto fa chiedere permessi al sistema.
            if (privatiIn && norma(path.join(dir, nome)) === norma(privatiIn)) { for (const a of aperti) coda.push([a, i, prof + 1]); continue; }
            coda.push([path.join(dir, nome), i, prof + 1]);
          }
        }, () => {}).then(() => { attivi -= 1; avanti(); });
      }
      if (testa >= coda.length && !attivi) fine();
    };
    avanti();
  });
  return { pieno };
}

module.exports = { crea, percorri, NOMI_MAX, RISULTATI };
