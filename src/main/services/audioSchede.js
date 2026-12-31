// Il suono di ogni scheda di Filo (#2406): quali suonano, e volume, muto e uscita di una sola. Il muto è quello della
// scheda; volume e uscita li applica ai lettori della pagina il preload (preload/volume-scheda.js).
// Prove: tests/unit/audioSchede.test.mjs e tests/volume-scheda.spec.mjs.
'use strict';

const nomiUscite = require('./nomiUscite');
const { nomeDellaScheda } = require('./nomeDellaScheda');
const { nuovoVolume } = require('./audioElenco');

// Una scheda ferma da poco è «in pausa»; una che ha suonato stamattina no.
const IN_PAUSA_MS = 30 * 60 * 1000;
const RISPOSTA_MS = 1500;
const RISPOSTA_USCITA_MS = 5000;
const INCOGNITO = 'Scheda in incognito';

let finestre = () => { const { BrowserWindow } = require('electron'); return BrowserWindow ? BrowserWindow.getAllWindows() : []; };
const attese = new Map();
let giro = 0;

function tutte() {
  return finestre().flatMap((w) => {
    try { return w && !w.isDestroyed() && w._filoTabs ? w._filoTabs.tabs.map((tab) => ({ tab, win: w })) : []; } catch (_) { return []; }
  });
}
function contenuto(tab) {
  try { const wc = tab.view && tab.view.webContents; return wc && !wc.isDestroyed() ? wc : null; } catch (_) { return null; }
}
const sitoDi = (tab) => { try { return new URL(tab.url).host; } catch (_) { return ''; } };

// Quello che l'utente ha scelto vale per il sito aperto nella scheda, ricariche comprese: un altro sito riparte da zero.
function stato(tab) {
  const sito = sitoDi(tab);
  if (!tab._audio || tab._audio.sito !== sito) tab._audio = { sito, volume: null, uscita: null, letto: null };
  return tab._audio;
}

// Volume a zero o muto: il motore non la sente più, ma sta ancora suonando.
const suona = (tab, s) => !!tab.audible || !!(tab._mediaInCorso && (tab.muted || s.volume === 0 || s.letto === 0));

// `nome` è il titolo vero, per l'utente; `alModello` quello che possono leggere il modello e il registro delle azioni.
function riga({ tab, win }, ora, nomeAlModello) {
  const s = stato(tab);
  const attivo = suona(tab, s);
  if (!attivo && !(tab.audioAt > 0 && ora - tab.audioAt <= IN_PAUSA_MS)) return null;
  const incognito = !!win._filoIncognito;
  const v = s.volume ?? s.letto;
  return {
    id: `scheda:${tab.id}`, nome: incognito ? INCOGNITO : String(tab.title || s.sito || 'Scheda'),
    alModello: incognito ? INCOGNITO : nomeAlModello(tab),
    ...(incognito ? {} : { sito: s.sito.replace(/^www\./, '').replace(/\.[^.]*$/, '') }),
    volume: v == null ? null : Math.round(v * 100), muto: !!tab.muted, attivo,
    regolabile: v != null, uscita: s.uscita ? s.uscita.id : null, portabile: v != null,
  };
}

async function elenco({ ora = Date.now() } = {}) {
  const nomeAlModello = await nomeDellaScheda();
  return tutte().map((x) => riga(x, ora, nomeAlModello)).filter(Boolean);
}

const trova = (id) => tutte().find((x) => `scheda:${x.tab.id}` === id) || null;

// A ogni frame della pagina; risponde quando hanno risposto tutti, o allo scadere con chi c'è.
function manda(wc, dati, ms) {
  const n = giro += 1;
  let frame = [];
  try { frame = wc.mainFrame.framesInSubtree.filter((f) => /^(https?|file):|^filo:\/\/audio\//i.test(f.url)); } catch (_) {}
  if (!frame.length) return Promise.resolve([]);
  return new Promise((ok) => {
    const a = { wc, attesi: frame.length, esiti: [] };
    const fine = () => { clearTimeout(a.timer); attese.delete(n); ok(a.esiti); };
    a.fine = fine;
    a.timer = setTimeout(fine, ms);
    attese.set(n, a);
    for (const f of frame) { try { f.send('filo:volume-scheda', { id: n, ...dati }); } catch (_) { a.attesi -= 1; } }
    if (a.esiti.length >= a.attesi) fine();
  });
}

const almenoUno = (esiti) => esiti.some((e) => e.lettori > 0 && e.ok);

// { ok, volume, muto, prima } o { ok: false, errore }.
async function regola(id, { livello, passo, muto } = {}) {
  const x = trova(id);
  const wc = x && contenuto(x.tab);
  if (!wc) return { ok: false, errore: 'programma-muto' };
  const s = stato(x.tab);
  const era = s.volume ?? s.letto;
  const prima = era == null ? null : Math.round(era * 100);
  const nuovo = nuovoVolume({ volume: prima, muto: !!x.tab.muted }, { livello, passo, muto });
  if (livello != null || passo) {
    if (nuovo.livello == null) return { ok: false, errore: 'scheda-non-regolabile' };
    const scelto = s.volume;
    s.volume = nuovo.livello / 100;
    if (!almenoUno(await manda(wc, { volume: s.volume }, RISPOSTA_MS))) {
      s.volume = scelto;
      return { ok: false, errore: 'scheda-non-regolabile' };
    }
    s.letto = s.volume;
  }
  if (nuovo.muto != null) x.win._filoTabs.setMuted(x.tab.id, nuovo.muto);
  const v = s.volume ?? s.letto;
  return { ok: true, volume: v == null ? null : Math.round(v * 100), muto: !!x.tab.muted, prima };
}

// `uscita`: { id, nome } col nome intero del sistema, che è quello con cui la elenca Chromium; null: quella del computer.
async function porta(id, uscita) {
  const x = trova(id);
  const wc = x && contenuto(x.tab);
  if (!wc) return { ok: false, errore: 'programma-muto' };
  const s = stato(x.tab);
  const prima = s.uscita;
  s.uscita = uscita || null;
  if (almenoUno(await manda(wc, { uscita: uscita ? uscita.nome : null }, RISPOSTA_USCITA_MS))) {
    if (uscita) { s.partito = Date.now(); sorveglia(); }
    return { ok: true, prima };
  }
  s.uscita = prima;
  return { ok: false, errore: 'uscita-non-cambiata' };
}

function dalMittente(event) {
  return tutte().find((x) => contenuto(x.tab) === event.sender) || null;
}

// I tre canali delle pagine (ipc.js): un lettore è partito o ha cambiato volume, cerca la sua uscita, ha applicato.
function lettore(event, { volume, scelto } = {}) {
  const x = dalMittente(event);
  if (!x) return null;
  const s = stato(x.tab);
  if (Number.isFinite(volume) && volume >= 0 && volume <= 1) {
    s.letto = volume;
    if (scelto === true && s.volume != null) s.volume = volume;
  }
  if (s.uscita) { s.partito = Date.now(); sorveglia(true); }
  return { volume: s.volume, uscita: s.uscita ? s.uscita.nome : null };
}
function apreUscite(event, { apri } = {}) {
  const x = dalMittente(event);
  const origine = nomiUscite.origineDi(event);
  if (apri !== true) { nomiUscite.chiudi(event.sender, origine); return false; }
  return !!x && !!stato(x.tab).uscita && nomiUscite.apri(event.sender, origine);
}
// La pagina sta per leggere l'elenco dei dispositivi, o ha finito (preload/nomi-uscite.js).
function leggePagina(event, inizio) {
  const origine = nomiUscite.origineDi(event);
  if (inizio === true) event.returnValue = nomiUscite.legge(event.sender, origine);
  else nomiUscite.letto(event.sender, origine);
}
function fatto(event, { id, lettori, ok } = {}) {
  const a = attese.get(id);
  if (!a || a.wc !== event.sender) return;
  a.esiti.push({ lettori: Number(lettori) || 0, ok: ok === true });
  if (a.esiti.length >= a.attesi) a.fine();
}

// Le cuffie staccate lascerebbero muta la scheda che ci suonava: torna sull'uscita del computer.
function riportaOrfane(uscite) {
  for (const { tab } of tutte()) {
    const u = tab._audio && tab._audio.uscita;
    if (u && !uscite.some((x) => x.id === u.id)) porta(`scheda:${tab.id}`, null).catch(() => {});
  }
}

// Le cuffie si spengono senza avvisare, e chi guarda un video non ha la home aperta: finché suona una scheda portata su
// un'uscita sua, e a ogni suo play, le uscite si rileggono da qui. Chi rilegge passa da riportaOrfane.
const RICONTROLLA_MS = 5000;
const APPENA_LETTO_MS = 1500;
const APPENA_PARTITO_MS = 60 * 1000;
let rileggi = () => require('./comandiSistema').comanda({ cosa: 'volume', elenca: true });
let guardia = null;
let riletto = 0;

const daGuardare = () => tutte().some(({ tab }) => {
  const s = tab._audio;
  return !!(s && s.uscita) && (!!tab.audible || tab._mediaInCorso > 0 || Date.now() - (s.partito || 0) < APPENA_PARTITO_MS);
});
function sorveglia(subito = false) {
  const adesso = subito && Date.now() - riletto > APPENA_LETTO_MS;
  if (guardia && !adesso) return;
  clearTimeout(guardia);
  guardia = setTimeout(async () => {
    guardia = null;
    riletto = Date.now();
    try { await rileggi(); } catch (_) {}
    if (daGuardare()) sorveglia();
  }, adesso ? 0 : RICONTROLLA_MS);
  if (guardia.unref) guardia.unref();
}

module.exports = {
  lettore, apreUscite, leggePagina, fatto, elenco, regola, porta, riportaOrfane,
  _perProve: { usaFinestre(fn) { finestre = fn; }, usaRilettura(fn) { rileggi = fn; riletto = 0; clearTimeout(guardia); guardia = null; } },
};
