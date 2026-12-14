// Le somme dei tempi di risposta per la scheda Contatori di Gestione (#3181): logica pura, niente rete né disco. Alla
// pagina escono solo somme per elemento o attesa, e una cella contata su meno di cinque copie esce senza numero.
// La lettura sta in src/main/services/contatori.js; la forma dei documenti in src/shared/contatoriTempi.js.

'use strict';

const Somme = require('./contatoriSomme');

const CAMPI_LETTI = Object.freeze(['v', 'pseudonimo', 'giorno', 'app', 'os', 'ram', 'core', 'gesti', 'attese']);
const di = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

// Dai campi di Firestore a un documento coi soli campi letti, o null se non è dei tempi.
function documentoDa(fields, T = globalThis.SN_CONTATORI_TEMPI) {
  const d = {};
  for (const k of CAMPI_LETTI) d[k] = Somme.daFs(di(fields, k));
  if (d.v !== T.VERSIONE || typeof d.pseudonimo !== 'string' || typeof d.giorno !== 'string') return null;
  for (const c of T.MAPPE) if (!d[c] || typeof d[c] !== 'object') d[c] = {};
  return d;
}

// Il filtro della classe del PC: '' tutti, oppure «ram:g8» o «core:c4».
function classeValida(classe, T = globalThis.SN_CONTATORI_TEMPI) {
  if (!classe) return true;
  const [k, v] = String(classe).split(':');
  if (k === 'ram') return [...T.RAM.map(([x]) => x), T.IGNOTA].includes(v);
  if (k === 'core') return [...T.CORE.map(([x]) => x), T.IGNOTA].includes(v);
  return false;
}

// Una cella tiene gli eventi per fascia e le copie per mese: lo pseudonimo cambia ogni mese, e per la soglia vale il
// mese con più copie, che non conta mai una copia due volte.
function cella() { return { fasce: new Map(), mesi: new Map() }; }
function aggiungi(c, fascia, n, pseudonimo, mese) {
  const f = c.fasce.get(fascia) || { n: 0, mesi: new Map() };
  f.n += n;
  for (const m of [c.mesi, f.mesi]) {
    if (!m.has(mese)) m.set(mese, new Set());
    m.get(mese).add(pseudonimo);
  }
  c.fasce.set(fascia, f);
}
const copie = (mesi) => Math.max(0, ...[...mesi.values()].map((s) => s.size));

// Le fasce che stanno tutte sopra la soglia del lento: quelle che cominciano dove la soglia finisce o oltre.
function fasceLente(T = globalThis.SN_CONTATORI_TEMPI) {
  return T.FASCE.filter((_f, i) => i > 0 && T.FASCE[i - 1][1] >= T.LENTO_MS).map(([k]) => k);
}

// Regole della soglia: patterns/una-somma-su-meno-di-cinque-copie-non-dice-il-numero.md. Lo zero è sotto soglia come gli
// altri; quota e peso nascono dalle volte lente, e si mostrano solo se le volte lente stanno sopra la soglia.
function chiusa(c, T) {
  if (!c || copie(c.mesi) < Somme.SOGLIA_COPIE) return { sotto: true };
  const nomi = T.FASCE.map(([k]) => k);
  const lente = fasceLente(T);
  const mesiLenti = new Map();
  let n = 0;
  let lenti = 0;
  const fasce = nomi.map((k) => {
    const f = c.fasce.get(k);
    if (!f) return { sotto: true };
    n += f.n;
    if (lente.includes(k)) {
      lenti += f.n;
      for (const [m, s] of f.mesi) mesiLenti.set(m, new Set([...(mesiLenti.get(m) || []), ...s]));
    }
    return copie(f.mesi) < Somme.SOGLIA_COPIE ? { sotto: true } : { n: f.n };
  });
  const vede = copie(mesiLenti) >= Somme.SOGLIA_COPIE;
  return { n, copie: copie(c.mesi), fasce, lentiSotto: !vede, quota: vede ? lenti / n : null, peso: vede ? lenti : null };
}

// Le righe dell'elenco chiuso intero, anche mai viste: sotto soglia nessuna dice di esistere per qualcuno (il nome).
function righeChiuse(T) {
  const g = T.tuttiGliElementi().flatMap((e) => T.GESTI.map((x) => `g|${e}:${x}`));
  const a = [...new Set(T.chiaviDi('attese').map((k) => `a|${k.slice(0, k.lastIndexOf(':'))}`))];
  return [...g, ...a];
}

// `chiave` di un documento → la riga e la fascia: «barra.icone.help:clic:ms50» è la riga «barra.icone.help:clic».
function rigaDi(campo, chiave) {
  const i = chiave.lastIndexOf(':');
  if (i <= 0) return null;
  return { id: `${campo === 'gesti' ? 'g' : 'a'}|${chiave.slice(0, i)}`, fascia: chiave.slice(i + 1) };
}

// `app`: la versione letta ('' tutte); `confronto`: una seconda versione, o ''. `os` e `classe` filtrano le copie.
function somma(docs, { app = '', confronto = '', os = '', classe = '', completo = true, lettoAlle = 0, T = globalThis.SN_CONTATORI_TEMPI } = {}) {
  const versioni = new Set();
  const lati = { a: new Map(), b: new Map() };
  const [ck, cv] = classe ? String(classe).split(':') : ['', ''];
  const fasceNote = new Set(T.FASCE.map(([k]) => k));
  for (const d of Array.isArray(docs) ? docs : []) {
    if (!d) continue;
    if (typeof d.app === 'string') versioni.add(d.app);
    if (os && d.os !== os) continue;
    if (ck && d[ck] !== cv) continue;
    const quali = [];
    if (!app || d.app === app) quali.push(lati.a);
    if (confronto && d.app === confronto) quali.push(lati.b);
    if (!quali.length) continue;
    const mese = String(d.giorno).slice(0, 7);
    for (const campo of T.MAPPE) {
      for (const [k, v] of Object.entries(d[campo] || {})) {
        const r = rigaDi(campo, k);
        const n = Number(v);
        if (!r || !fasceNote.has(r.fascia) || !Number.isInteger(n) || n <= 0) continue;
        for (const lato of quali) {
          if (!lato.has(r.id)) lato.set(r.id, cella());
          aggiungi(lato.get(r.id), r.fascia, n, d.pseudonimo, mese);
        }
      }
    }
  }
  // Ogni riga dell'elenco chiuso c'è; una fuori elenco (da una versione più nuova) solo se si mostra. Un lato mai contato
  // è sotto soglia come gli altri: lo zero non si distingue.
  const conta = (c) => !!c && !c.sotto;
  const chiuse = righeChiuse(T);
  const ids = new Set([...chiuse, ...lati.a.keys(), ...(confronto ? lati.b.keys() : [])]);
  const elenco = new Set(chiuse);
  const righe = [...ids].map((id) => ({
    id,
    tipo: id[0] === 'g' ? 'gesto' : 'attesa',
    chiave: id.slice(2),
    a: chiusa(lati.a.get(id), T),
    b: confronto ? chiusa(lati.b.get(id), T) : null,
  })).filter((r) => elenco.has(r.id) || conta(r.a) || conta(r.b));
  const peso = (r) => (conta(r.a) && r.a.peso != null ? r.a.peso : -1);
  const volte = (r) => (conta(r.a) ? r.a.n : 0);
  righe.sort((x, y) => peso(y) - peso(x) || volte(y) - volte(x) || x.chiave.localeCompare(y.chiave));
  return {
    righe,
    versioni: [...versioni].sort((x, y) => y.localeCompare(x, 'it', { numeric: true })),
    app, confronto, os, classe, completo, lettoAlle,
    lentoMs: T.LENTO_MS,
  };
}

function richiestaStorta({ dal, al, app = '', os = '', confronto = '', classe = '' } = {}, C = globalThis.SN_CONTATORI, T = globalThis.SN_CONTATORI_TEMPI) {
  const base = Somme.richiestaStorta({ dal, al, app, os }, C);
  if (base) return base;
  if (confronto && !C.APP_RE.test(String(confronto))) return 'Versione di confronto non valida.';
  if (!classeValida(classe, T)) return 'Classe del computer non valida.';
  return '';
}

module.exports = { somma, documentoDa, richiestaStorta, classeValida, fasceLente, CAMPI_LETTI };
