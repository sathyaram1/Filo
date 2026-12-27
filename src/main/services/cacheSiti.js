// Le copie in cache dei siti (#825.1): via per origine quando l'utente cancella le loro schede o pagine, tutte con
// «Svuota la cache». Cookie, accessi e cronologia non si toccano mai da qui. Prove: tests/cronologia-cancella-periodo.spec.mjs.

'use strict';

function origineDi(url) {
  try {
    const u = new URL(String(url || ''));
    return /^https?:$/.test(u.protocol) ? u.origin : '';
  } catch (_) { return ''; }
}

// Le sessioni vive (le stesse di «Cancella tutti i dati») e i barattoli dei siti, anche quelli senza schede aperte.
function sessioni() {
  const tutte = new Set(require('../cancellaTutto').dip.sessioni());
  try { for (const s of require('./cookies').sessioniDeiSiti()) tutte.add(s); } catch (_) {}
  return [...tutte];
}

// La cache non si toglie per sito visitato: le copie di ciò che il sito ha preso da altri indirizzi (le immagini di una
// CDN) restano se non si nomina anche quell'indirizzo. Si ricordano qui, per origine della pagina (#1810 r1).
// Le sessioni che restano sul disco li ricordano anche dopo un riavvio, come la loro cache (#1810.1); quelle che
// muoiono con Filo (incognito, siti non fidati in Privacy) solo in memoria.
// I tetti tengono ferme memoria e file su un uso lunghissimo: passati, lo dice il log.
const TERZI_PER_SITO = 2000;
const SITI = 20_000;
const terzi = new Map();
const effimeri = new Map();
let tettoDetto = false;

const FILE = 'cache-siti-terzi.json';
const RIPOSO_MS = 1500;
let caricato = false;
let bloccato = false;  // il file c'è ma non si legge: non si sovrascrive
let sporco = false;
let timer = null;
const Disco = require('./scritturaAtomica');

function file() {
  return require('node:path').join(require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') ||require('electron').app.getPath('userData'), FILE);
}

function carica() {
  if (caricato) return;
  caricato = true;
  let dati = null;
  try {
    const buf = Disco.leggiSync(file());
    if (!buf) return;
    // Rovinato si butta, non si mette da parte: è un elenco di siti visitati, e perderlo costa solo qualche copia in cache.
    try { dati = JSON.parse(Disco.togliBom(buf.toString('utf8'))); } catch (_) {
      programma();
      console.warn('[Filo] cache dei siti: il file degli indirizzi presi da altri non si legge, riparte vuoto');
      return;
    }
  } catch (e) {
    bloccato = true;
    console.warn('[Filo] cache dei siti: il file degli indirizzi presi da altri non si apre:', e?.message || e);
    return;
  }
  const siti = dati && typeof dati.siti === 'object' && !Array.isArray(dati.siti) ? dati.siti : {};
  for (const [top, lista] of Object.entries(siti)) {
    if (origineDi(top) !== top || !Array.isArray(lista) || terzi.size >= SITI) continue;
    const s = new Set(lista.filter((o) => origineDi(o) === o).slice(0, TERZI_PER_SITO));
    if (s.size) terzi.set(top, s);
  }
}

function contenuto() {
  const siti = {};
  for (const [top, s] of terzi) siti[top] = [...s];
  return JSON.stringify({ siti });
}

function programma() {
  if (bloccato) return;
  sporco = true;
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    if (!sporco) return;
    sporco = false;
    Disco.scrivi(file(), contenuto()).catch((e) => { sporco = true; console.warn('[Filo] cache dei siti: indirizzi presi da altri non scritti:', e?.message || e); });
  }, RIPOSO_MS);
  timer.unref?.();
}

function scriviSubito() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!sporco || bloccato) return;
  sporco = false;
  try { Disco.scriviSync(file(), contenuto()); } catch (_) { sporco = true; }
}
try {
  const { app } = require('electron');
  if (app && typeof app.on === 'function') for (const ev of ['before-quit', 'will-quit']) app.on(ev, scriviSubito);
} catch (_) {}

function ricordaRichiesta(d) {
  if (!d || d.resourceType === 'mainFrame' || !d.webContentsId) return;
  const res = origineDi(d.url);
  if (!res) return;
  let top = '';
  let resta = false;
  try {
    const wc = require('electron').webContents.fromId(d.webContentsId);
    if (wc && !wc.isDestroyed()) {
      top = origineDi(wc.getURL());
      const ses = wc.session;
      const Sessioni = require('./sessioni');
      if (ses && Sessioni.eDiServizio(ses)) return;
      resta = !!ses && typeof ses.isPersistent === 'function' && ses.isPersistent() && !Sessioni.eDiIncognito(ses);
    }
  } catch (_) {}
  if (!top || top === res) return;
  carica();
  const mappa = resta ? terzi : effimeri;
  let s = mappa.get(top);
  if (!s) {
    if (mappa.size >= SITI) mappa.delete(mappa.keys().next().value);
    s = new Set();
    mappa.set(top, s);
  }
  if (s.has(res)) return;
  if (s.size >= TERZI_PER_SITO) {
    if (!tettoDetto) { tettoDetto = true; console.warn(`[Filo] cache dei siti: ${top} ha preso da più di ${TERZI_PER_SITO} indirizzi, gli altri non si ricordano`); }
    return;
  }
  s.add(res);
  if (resta) programma();
}
function terziDi(url) {
  carica();
  const o = origineDi(url);
  return [...new Set([...(terzi.get(o) || []), ...(effimeri.get(o) || [])])];
}

// `altre`: gli indirizzi da cui le pagine avevano preso, ricordati altrove (la scheda chiusa li porta con sé).
async function togliOrigini(urls, altre = []) {
  // Un PDF se ne va con la visita, la copia di quello del web e il percorso di quello del computer; non quello aperto.
  try { require('./lettorePdf').dimenticaIndirizzi(Array.isArray(urls) ? urls : []); } catch (e) { console.warn('[Filo] ricordo dei PDF non tolto:', e?.message || e); }
  const proprie = [...new Set((Array.isArray(urls) ? urls : []).map(origineDi).filter(Boolean))];
  const prese = proprie.flatMap((o) => terziDi(o));
  const origini = [...new Set([...proprie, ...prese, ...(Array.isArray(altre) ? altre : []).map(origineDi).filter(Boolean)])];
  if (!origini.length) return 0;
  let tolti = false;
  for (const o of proprie) { effimeri.delete(o); if (terzi.delete(o)) tolti = true; }
  if (tolti) programma();
  await Promise.all(sessioni().map((s) => s.clearData({ dataTypes: ['cache'], origins: origini, originMatchingMode: 'third-parties-included' })
    .catch((e) => console.warn('[Filo] cache dei siti cancellati non tolta:', e?.message || e))));
  return origini.length;
}

// Senza più copie in cache il ricordo di dove le avevano prese non serve: va via anche dal disco.
async function svuota() {
  const esiti = await Promise.all(sessioni().map((s) => s.clearCache().then(() => true, (e) => {
    console.warn('[Filo] cache non svuotata:', e?.message || e);
    return false;
  })));
  const ok = esiti.every(Boolean);
  // Le copie dei PDF letti dal web sono cache anche loro: quelle aperte restano, le altre si riscaricano.
  try { require('./lettorePdf').dimenticaWeb(); } catch (e) { console.warn('[Filo] copie dei PDF non tolte:', e?.message || e); }
  if (ok) {
    carica();
    effimeri.clear();
    if (terzi.size) { terzi.clear(); programma(); }
  }
  return ok;
}

module.exports = { togliOrigini, svuota, origineDi, ricordaRichiesta, terziDi };
globalThis.SN_CACHE_SITI = module.exports;
