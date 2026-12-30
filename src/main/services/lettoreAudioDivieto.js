// «Non mandare ai modelli» sul testo già trascritto (#3492): il cancello dei modelli chiede qui prima di ogni chiamata, le
// foto chiedono qui prima di partire. Nessun'altra strada sa se un audio è vietato.
// Prova: tests/lettore-audio.spec.mjs, «col divieto il testo già fatto…».
'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const Lettore = require('./lettoreAudio');

const mittente = new AsyncLocalStorage();

// Da qui in su è una citazione; sotto, parole che chiunque scrive. Una battuta più corta vale se c'è tutta.
const DI_FILA = 8;
const BATTUTA = 5;

/** L'id dell'audio vietato mostrato a un indirizzo, o null. */
function dellaPagina(url) {
  const id = Lettore.idDi(url);
  return id && Lettore.stato(id).nonMandare ? id : null;
}

/** L'id dell'audio vietato che si vede in una pagina, o null. */
function dellaFoto(wc) {
  try { return dellaPagina(wc.getURL()); } catch (_) { return null; }
}

/** Le chiamate che `fn` fa partire portano ciò che si vede a questo indirizzo. */
function perConto(url, fn) {
  return Lettore.ePagina(url) ? mittente.run(String(url), fn) : fn();
}

// L'Aiuto compone la sua scheda senza il testo del file, e una dettatura porta parole di chi parla.
function senzaLaPagina(action) {
  const A = globalThis.SN_CONST.ACTIONS;
  return action === A.HELP || action === A.DICTATION_CLEANUP;
}

function errore(id) {
  const nome = (Lettore.voce(id) || {}).nome;
  return Object.assign(new Error(`Hai chiesto di non mandare ${nome ? `«${nome}»` : 'questo file'} ai modelli: per continuare serve toglierlo.`), { code: 'VIETATO', audio: id });
}

// I minuti fra una frase e l'altra e gli a capo scritti dentro un JSON non spezzano una citazione.
const conPosto = (t) => [...String(t).replace(/\[\d+(?::\d\d)+\]|\\[nrt]/g, (m) => ' '.repeat(m.length)).matchAll(/[\p{L}\p{N}]+/gu)]
  .map((m) => ({ p: m[0].toLowerCase(), da: m.index, a: m.index + m[0].length }));
const parole = (t) => conPosto(t).map((x) => x.p);

const indici = new Map();
function indiceDi(id) {
  const frasi = ((Lettore.stato(id).testo || {}).frasi || []).map((f) => String(f.testo || ''));
  const testo = frasi.join('\n');
  const gia = indici.get(id);
  if (gia && gia.testo === testo) return gia;
  const pezzi = new Set();
  const inizi = new Set();
  const metti = (p) => { pezzi.add(p.join(' ')); inizi.add(p.slice(0, 3).join(' ')); };
  const tutte = parole(testo);
  for (let i = 0; i + DI_FILA <= tutte.length; i++) metti(tutte.slice(i, i + DI_FILA));
  for (const f of frasi) {
    const p = parole(f);
    if (p.length >= BATTUTA && p.length < DI_FILA && new Set(p).size >= BATTUTA - 1) metti(p);
  }
  const nuovo = { testo, pezzi, inizi };
  indici.set(id, nuovo);
  return nuovo;
}

// I tratti di `testo` presi dall'audio, come [prima parola, ultima parola], in ordine.
function* citazioni(p, indice) {
  for (let i = 0; i + BATTUTA <= p.length; i++) {
    if (!indice.inizi.has(`${p[i]} ${p[i + 1]} ${p[i + 2]}`)) continue;
    for (let n = BATTUTA; n <= DI_FILA && i + n <= p.length; n++) if (indice.pezzi.has(p.slice(i, i + n).join(' '))) yield [i, i + n - 1];
  }
}
const cita = (testo, indice) => !citazioni(parole(testo), indice).next().done;

const TOLTO = '[Qui c\'era il testo di un audio che l\'utente ha chiesto di non mandare ai modelli.]';
// Le righe che citano l'audio se ne vanno intere; i segni di una busta (<<<…>>>) restano, o il resto ne uscirebbe.
const CONFINE = /\n|<<<[^<>\n]*>>>/g;

function senzaCitazioni(testo, vietati) {
  const p = conPosto(testo);
  const solo = p.map((x) => x.p);
  const tratti = vietati.flatMap((v) => [...citazioni(solo, v.indice)]).sort((x, y) => x[0] - y[0]);
  if (!tratti.length) return testo;
  const confini = [...testo.matchAll(CONFINE)].map((m) => [m.index, m.index + m[0].length]);
  const uniti = [];
  for (const [i, k] of tratti) {
    const u = uniti[uniti.length - 1];
    // Due citazioni con in mezzo poche parole sono lo stesso passaggio.
    if (u && i - u[1] <= DI_FILA && !testo.slice(p[u[1]].a, p[i].da).includes('<<<')) u[1] = Math.max(u[1], k); else uniti.push([i, k]);
  }
  let out = '';
  let fin = 0;
  for (const [i, k] of uniti) {
    const da = confini.reduce((x, c) => (c[1] <= p[i].da ? c[1] : x), 0);
    const a = (confini.find((c) => c[0] >= p[k].a) || [testo.length])[0];
    if (da >= fin) out += testo.slice(fin, da) + TOLTO;
    fin = Math.max(fin, a);
  }
  return out + testo.slice(fin);
}

// Ciò che non cambia resta lo stesso oggetto: chi prepara la cache riconosce così la domanda.
function pulito(x, vietati, chiave = '') {
  if (typeof x === 'string') {
    if (!eTesto(x)) return x;
    // Gli argomenti di uno strumento sono un JSON: tagliato a righe non si leggerebbe più.
    return chiave === 'arguments' ? (vietati.some((v) => cita(x, v.indice)) ? '{}' : x) : senzaCitazioni(x, vietati);
  }
  if (!x || typeof x !== 'object' || ArrayBuffer.isView(x)) return x;
  let cambia = false;
  const voci = Object.entries(x).map(([k, y]) => { const z = pulito(y, vietati, k); if (z !== y) cambia = true; return [k, z]; });
  if (!cambia) return x;
  return Array.isArray(x) ? voci.map(([, z]) => z) : Object.fromEntries(voci.filter(([k, z]) => z === x[k] || !k.startsWith('reasoning')));
}

// Immagini e suoni viaggiano come testo senza spazi: non sono parole.
const eTesto = (s) => !s.startsWith('data:') && (s.length < 2000 || /\s/.test(s.slice(0, 2000)));
function* testiIn(x) {
  if (typeof x === 'string') { if (eTesto(x)) yield x; } else if (x && typeof x === 'object' && !ArrayBuffer.isView(x)) for (const y of Object.values(x)) yield* testiIn(y);
}

function rifiuta(valore, vietati) {
  for (const t of testiIn(valore)) {
    const v = vietati.find((x) => cita(t, x.indice));
    if (v) throw errore(v.id);
  }
}

// Qui Filo rilegge per conto suo ciò che si è già detto: non c'è una domanda da rifiutare, e un no la fermerebbe per sempre.
function rilegge(action) {
  const A = globalThis.SN_CONST.ACTIONS;
  return [A.FILO_COMPATTAZIONE, A.FILO_CHAT_TRIAGE, A.ARCHIVE_EMBED, A.FILO_DASHBOARD].includes(action);
}

/** Ciò che può partire: dal passato di una conversazione il testo di un audio vietato si toglie; se lo porta la domanda di
 *  adesso, o la chiede la pagina dell'audio, solleva VIETATO. */
function controlla(valore, action = '') {
  const qui = dellaPagina(mittente.getStore());
  if (qui && !senzaLaPagina(action)) throw errore(qui);
  const vietati = Lettore.vietati().map((id) => ({ id, indice: indiceDi(id) })).filter((v) => v.indice.pezzi.size);
  if (!vietati.length) return valore;
  if (rilegge(action)) return pulito(valore, vietati);
  const domanda = Array.isArray(valore) ? valore.findLastIndex((m) => m && m.role === 'user') : -1;
  if (domanda < 0) { rifiuta(valore, vietati); return valore; }
  rifiuta(valore[domanda], vietati);
  return valore.map((m, i) => (i === domanda ? m : pulito(m, vietati)));
}

module.exports = { controlla, perConto, dellaPagina, dellaFoto, errore };
