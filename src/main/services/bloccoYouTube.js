// Le pubblicità di YouTube tolte prima che partano (#1974): scarica ogni giorno le liste di uAssets, ne tiene le regole
// di iniezione per YouTube e le dà al preload di ogni frame di YouTube. Quando non reggono, la scheda torna al solo «Salta»; alla seconda, tutte.
// Interruttore: settings.security.youtubeAds.enabled. Regole: tests/unit/bloccoYouTube.test.mjs.
'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const R = require('./regoleYouTube');

// Le liste di uBlock Origin: i file «!#include» di filters.txt stanno accanto, nella stessa cartella.
const CARTELLA_LISTE = 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/';
const SORGENTI = ['filters.txt', 'quick-fixes.txt'];
const MAX_INCLUSI = 24;
// I manutentori le aggiornano più volte a settimana quando YouTube cambia: una al giorno.
const OGNI_MS = 24 * 60 * 60 * 1000;
// Dopo un ripiego le regole si riscaricano subito, ma non più di una volta all'ora.
const FORZATO_MS = 60 * 60 * 1000;
const FORMATO = 1;

let acceso = true;
let insieme = { regole: [], eccezioni: [], ignote: [] };
let versione = '';
let aggiornateIl = 0;
let ultimoForzato = 0;
let giro = null;
let timer = null;
// Le schede dove il blocco non regge: tornano al blocco quando le regole cambiano.
const spente = new Map();
// Le schede che hanno ricevuto regole nel documento di adesso, e quali: solo loro possono dirle rotte.
const conRegole = new Map();
// Le schede che hanno visto rompersi le regole di adesso, anche se poi chiuse. Una può essere la rete lenta; alla
// seconda il blocco si spegne per tutte, fino alle regole nuove (decisione dell'owner, #1974.2).
const rotte = new Set();
const SCHEDE_PER_TUTTE = 2;
let versioneSpenta = '';
const spentoPerTutte = () => !!versione && versioneSpenta === versione;

function attivo(settings) {
  return settings?.security?.youtubeAds?.enabled !== false;
}

function impronta(ins) {
  return crypto.createHash('sha256').update(JSON.stringify([ins.regole, ins.eccezioni])).digest('hex').slice(0, 16);
}

function usa(nuovo, quando) {
  const v = impronta(nuovo);
  insieme = nuovo;
  aggiornateIl = quando;
  if (v !== versione) {
    versione = v;
    dimenticaRotture();
    offri();
  }
}

function dimenticaRotture() {
  spente.clear();
  rotte.clear();
  versioneSpenta = '';
}

// ─── schede aperte ──────────────────────────────────────────────────────────

// Le schede vere vengono da Electron; i test di logica, che girano senza, ne danno di finte.
let schede = {
  daId(id) { try { return require('electron').webContents.fromId(id) || null; } catch (_) { return null; } },
  tutte() { try { return require('electron').webContents.getAllWebContents(); } catch (_) { return []; } },
};
const viva = (wc) => { try { return !!wc && !wc.isDestroyed(); } catch (_) { return false; } };
const frameDi = (wc) => { try { return wc.mainFrame.framesInSubtree || []; } catch (_) { return []; } };
const suYouTube = (f) => { try { return !!f && R.hostYouTube(R.hostDi(String(f.url || ''))); } catch (_) { return false; } };

// I frame di YouTube più in alto della scheda: ricaricarli ricarica anche quelli di YouTube che contengono.
function cimeYouTube(wc) {
  const padre = (f) => { try { return f.parent; } catch (_) { return null; } };
  return frameDi(wc).filter((f) => suYouTube(f) && !suYouTube(padre(f)));
}

function aiFrameDiYouTube(canale) {
  for (const wc of schede.tutte()) {
    if (!viva(wc)) continue;
    for (const f of frameDi(wc)) if (suYouTube(f)) { try { f.send(canale); } catch (_) {} }
  }
}

// Ai frame di YouTube rimasti senza regole: ce ne sono di nuove. Chi le ha già le ignora.
function offri() {
  if (acceso) aiFrameDiYouTube(R.CANALE_PRONTE);
}

// Nei test gli scaricamenti a tempo restano spenti, tranne quando la prova dà le liste da un server suo: così quelli
// all'avvio, di ogni giorno e dopo un ripiego si provano veri (tests/unit/bloccoYouTubeScaricamenti.test.mjs).
const listeDiProva = () => (process.env.NODE_ENV === 'test' ? String(process.env.FILO_TEST_LISTE_YOUTUBE || '') : '');
const cartellaListe = () => listeDiProva() || CARTELLA_LISTE;
const { variabileDiProva } = require('../variabiliDiProva');
function inTest() { return !listeDiProva() && (process.env.NODE_ENV === 'test' || !!variabileDiProva('FILO_SMOKE')); }
let prendiListe = (url) => require('./adblock').fetchList(url);

// ─── cache su disco ─────────────────────────────────────────────────────────

function fileCache() {
  let base = '';
  try { base = require('electron').app.getPath('userData'); } catch (_) { base = variabileDiProva('FILO_USER_DATA') || '.'; }
  return path.join(base, 'adblock', 'youtube.json');
}

async function caricaCache() {
  try {
    const d = JSON.parse(await fsp.readFile(fileCache(), 'utf8'));
    if (d && d.formato === FORMATO && d.insieme && Array.isArray(d.insieme.regole)) {
      usa({ regole: d.insieme.regole, eccezioni: d.insieme.eccezioni || [], ignote: d.insieme.ignote || [] }, Number(d.aggiornateIl) || 0);
      versioneSpenta = String(d.versioneSpenta || '');
      return true;
    }
  } catch (_) {}
  return false;
}

// Una scrittura alla volta: lo spegnimento per tutte e lo scaricamento che lo segue scrivono lo stesso file.
let scrittura = Promise.resolve();
function salvaCache() {
  scrittura = scrittura.then(async () => {
    try {
      await fsp.mkdir(path.dirname(fileCache()), { recursive: true });
      await fsp.writeFile(fileCache(), JSON.stringify({ formato: FORMATO, aggiornateIl, versione, versioneSpenta, insieme }), 'utf8');
    } catch (_) {}
  });
  return scrittura;
}

// ─── scaricamento ───────────────────────────────────────────────────────────

/** I testi della lista e dei suoi «!#include»: null se la lista principale non arriva. */
async function scaricaLista(nome, prendi) {
  const testo = await prendi(cartellaListe() + nome);
  if (!testo) return null;
  const altri = R.inclusi(testo).slice(0, MAX_INCLUSI);
  const inclusi = await Promise.all(altri.map((n) => prendi(cartellaListe() + n)));
  return [testo, ...inclusi.filter(Boolean)];
}

/**
 * Riscarica le liste. Senza `forza` salta se la copia ha meno di un giorno. Una lista che non arriva lascia le regole
 * di prima: meglio regole di ieri che nessuna.
 */
function aggiorna({ forza = false, prendi = prendiListe } = {}) {
  if (giro) return giro;
  giro = (async () => {
    if (!forza && aggiornateIl && Date.now() - aggiornateIl < OGNI_MS) return { ok: true, saltato: true, versione };
    const pezzi = await Promise.all(SORGENTI.map((n) => scaricaLista(n, prendi)));
    if (pezzi.some((p) => !p)) return { ok: false, errore: 'download_failed', versione };
    const nuovo = R.leggi(...pezzi.flat());
    if (!nuovo.regole.length) return { ok: false, errore: 'vuote', versione };
    const prima = versione;
    usa(nuovo, Date.now());
    await salvaCache();
    return { ok: true, versione, cambiate: prima !== versione };
  })().catch((e) => ({ ok: false, errore: String((e && e.message) || e), versione }))
    .finally(() => { giro = null; });
  return giro;
}

const inSottofondo = require('./retryList').makeRetry(() => aggiorna(), () => acceso && !inTest());

function seguiOgniGiorno() {
  if (timer) return;
  timer = setInterval(() => { if (acceso) inSottofondo().catch(() => {}); }, OGNI_MS);
  if (timer.unref) timer.unref();
}

async function init(settings) {
  acceso = attivo(settings);
  await caricaCache();
  if (inTest() || !acceso) return;
  seguiOgniGiorno();
  if (!aggiornateIl || Date.now() - aggiornateIl >= OGNI_MS) inSottofondo().catch(() => {});
}

function configureFromSettings(settings) {
  const era = acceso;
  acceso = attivo(settings);
  if (acceso && !era) {
    // Chi lo riaccende vuole riprovare adesso: è l'uscita da due falsi allarmi, senza aspettare le regole nuove.
    const suDisco = spentoPerTutte();
    dimenticaRotture();
    if (suDisco) salvaCache();
    offri();
  }
  if (inTest() || !acceso || era) return;
  seguiOgniGiorno();
  if (!aggiornateIl || Date.now() - aggiornateIl >= OGNI_MS) inSottofondo().catch(() => {});
}

// ─── pagine ─────────────────────────────────────────────────────────────────

/** Le regole per il documento che sta nascendo in quel frame; [] se non tocca a lui. */
function regolePer(href, wc) {
  const host = R.hostDi(href);
  if (!acceso || !R.hostYouTube(host)) return [];
  const id = wc && typeof wc.id === 'number' ? wc.id : null;
  const perTutte = spentoPerTutte();
  if (perTutte || (id !== null && spente.get(id) === versione)) {
    // Tornata su YouTube, la scheda spenta riprende ad aspettare le regole nuove. Spento per tutte, magari da prima di
    // un riavvio, nessuno le stava cercando: si chiedono subito.
    if (!inTest()) { if (perTutte) cercaRegoleNuove(); ricontrolla(); }
    return [];
  }
  const out = R.perHost(insieme, host);
  if (out.length && id !== null) conRegole.set(id, versione);
  return out;
}

/**
 * Il preload di un frame di YouTube vede il video rotto. La scheda torna al solo «Salta» finché le regole non cambiano;
 * si ricaricano una volta tutti i suoi frame di YouTube, perché hanno le stesse regole (due video in un articolo), e
 * l'articolo che li contiene no. Alla seconda scheda il blocco si spegne per tutte, e da lì chi si ricarica non avvisa
 * più. Ritorna cosa ha fatto, per i test e per chi chiama.
 */
function rotto(wc, frame, motivo, { avvisa = avvisoDiRipiego, ricarica = ricaricaFrame } = {}) {
  const id = wc && typeof wc.id === 'number' ? wc.id : null;
  if (id === null || !conRegole.has(id)) return { fatto: false, perche: 'senza_regole' };
  if (spente.get(id) === versione) return { fatto: false, perche: 'gia_spenta' };
  let url = '';
  try { url = String(frame && frame.url); } catch (_) { url = ''; }
  if (!R.hostYouTube(R.hostDi(url))) return { fatto: false, perche: 'non_youtube' };
  const giaPerTutte = spentoPerTutte();
  // Il guasto è di regole già sostituite, o lo spegnimento per tutte è rientrato: la scheda riparte con quelle di adesso.
  const superato = conRegole.get(id) !== versione || (motivo === 'spento' && !giaPerTutte);
  conRegole.delete(id);
  if (!superato) {
    spente.set(id, versione);
    rotte.add(id);
    if (!giaPerTutte) { try { avvisa(motivo); } catch (_) {} }
  }
  const cime = cimeYouTube(wc);
  for (const f of cime.length ? cime : [frame]) { try { ricarica(wc, f); } catch (_) {} }
  if (superato) return { fatto: true, perche: 'regole_superate' };
  if (!giaPerTutte && rotte.size >= SCHEDE_PER_TUTTE) {
    versioneSpenta = versione;
    salvaCache();
    aiFrameDiYouTube(R.CANALE_SPENTE);
  }
  if (!inTest()) { cercaRegoleNuove(); ricontrolla(); }
  return { fatto: true };
}

// Aspettano le regole nuove solo le schede spente ancora aperte su YouTube (tutte, se è spento per tutte): una chiusa
// esce, una andata altrove resta spenta ma non fa scaricare niente finché non ci torna.
function inAttesa() {
  if (spentoPerTutte()) return schede.tutte().filter((wc) => viva(wc) && frameDi(wc).some(suYouTube)).length;
  let su = 0;
  for (const id of [...spente.keys()]) {
    const wc = schede.daId(id);
    if (!viva(wc)) { spente.delete(id); continue; }
    if (frameDi(wc).some(suYouTube)) su++;
  }
  return su;
}

function cercaRegoleNuove() {
  if (Date.now() - ultimoForzato < FORZATO_MS) return;
  ultimoForzato = Date.now();
  aggiorna({ forza: true }).catch(() => {});
}

// Finché una scheda aspetta le regole nuove si guarda ogni ora, non solo al giro del giorno dopo.
let ricontrolli = null;
function ricontrolla() {
  if (ricontrolli) return;
  ricontrolli = setInterval(() => {
    if (!acceso || !inAttesa()) { clearInterval(ricontrolli); ricontrolli = null; return; }
    cercaRegoleNuove();
  }, FORZATO_MS);
  if (ricontrolli.unref) ricontrolli.unref();
}

const TESTO_RIPIEGO = 'Oggi il blocco delle pubblicità su YouTube non funziona: aggiorno le regole e riprovo';

function avvisoDiRipiego() {
  require('./avvisoFinestra').avvisoNellaFinestra(TESTO_RIPIEGO, { chiave: 'blocco-youtube', durataSec: 10, tipo: 'blocco_youtube_ripiego' });
}

function ricaricaFrame(wc, frame) {
  if (!wc || wc.isDestroyed()) return;
  const principale = (() => { try { return frame === wc.mainFrame || frame.frameTreeNodeId === wc.mainFrame.frameTreeNodeId; } catch (_) { return true; } })();
  if (principale) wc.reload(); else frame.reload();
}

function status() {
  return { enabled: acceso, regole: insieme.regole.length, ignote: insieme.ignote.slice(), versione, aggiornateIl, spente: spente.size, perTutte: spentoPerTutte() };
}

// Solo per i test: le liste come se fossero arrivate dalla rete, senza rete.
function impostaListePerTest(testi) {
  usa(R.leggi(...(Array.isArray(testi) ? testi : [testi])), Date.now());
  return status();
}

function spentaPerTest(id) { return spente.get(id) === versione; }

// Solo per i test di logica: la rete e le schede finte, senza Electron.
function impostaPrendiPerTest(fn) { prendiListe = fn; }
function impostaSchedePerTest(finte) { schede = finte; }

module.exports = {
  CARTELLA_LISTE, SORGENTI, OGNI_MS, FORZATO_MS, TESTO_RIPIEGO,
  attivo, init, configureFromSettings, aggiorna, regolePer, rotto, status, impostaListePerTest, spentaPerTest,
  impostaPrendiPerTest, impostaSchedePerTest,
};
