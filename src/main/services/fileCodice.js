// I file del computer aperti nella vista codice dell'Editor (#1435): l'elenco di quelli che l'utente ha scelto
// (dialogo, trascinamento, «Apri con» del sistema), e la sola porta da cui la pagina li legge e li riscrive: un
// percorso che non è nell'elenco non si tocca. I byte: fileCodiceFormato.js.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const storage = require('../shim/storage');
const Formato = require('./fileCodiceFormato');
const Originali = require('./originaliFile');
const { stessoPercorso } = require('./stessoPercorso');

const CHIAVE = 'sn_editor_file_disco';
const URL_VISTA = 'filo://editor/codice.html';
// L'elenco dei file aperti, non i file: oltre questo numero esce il più vecchio, che resta sul disco.
const MAX_ELENCO = 500;

let coda = Promise.resolve();
function inFila(lavoro) {
  const giro = coda.then(lavoro);
  coda = giro.catch(() => {});
  return giro;
}

async function elencoGrezzo() {
  const out = await storage.get([CHIAVE]);
  const v = out && out[CHIAVE];
  const files = v && Array.isArray(v.files) ? v.files : [];
  return files.filter((f) => f && typeof f.id === 'string' && typeof f.percorso === 'string');
}

async function salvaElenco(files) {
  await storage.set({ [CHIAVE]: { files: files.slice(0, MAX_ELENCO) } });
}

function urlDi(id) {
  return `${URL_VISTA}?f=${encodeURIComponent(id)}`;
}

function motivoDaErrore(e) {
  const c = e && e.code;
  if (c === 'ENOENT' || c === 'ENOTDIR') return 'assente';
  if (c === 'EACCES' || c === 'EPERM') return 'permessi';
  if (c === 'EROFS') return 'solaLettura';
  if (c === 'ENOSPC') return 'spazio';
  if (c === 'EBUSY') return 'occupato';
  if (c === 'EISDIR') return 'cartella';
  return 'altro';
}

// Un percorso scelto dall'utente entra nell'elenco (in cima), se è un file di testo che la vista sa reggere.
// `comeTesto`: chi lo apre ha promesso il testo, non la tabella (un CSV da fogli.js).
// { ok, id, nome } oppure { ok: false, motivo, nome, byte? }.
async function registra(percorso, { comeTesto = false } = {}) {
  const p = path.resolve(String(percorso || ''));
  const nome = path.basename(p);
  let st;
  try { st = await fs.promises.stat(p); } catch (e) { return { ok: false, motivo: motivoDaErrore(e), nome }; }
  if (st.isDirectory()) return { ok: false, motivo: 'cartella', nome };
  if (!st.isFile()) return { ok: false, motivo: 'altro', nome };
  if (st.size > Formato.MAX_BYTE) return { ok: false, motivo: 'grande', nome, byte: st.size };
  let buf;
  try { buf = await fs.promises.readFile(p); } catch (e) { return { ok: false, motivo: motivoDaErrore(e), nome }; }
  if (!Formato.decodifica(buf).ok) return { ok: false, motivo: 'binario', nome };
  return inFila(async () => {
    const files = await elencoGrezzo();
    const gia = files.find((f) => stessoPercorso(f.percorso, p));
    const voce = { id: gia ? gia.id : randomUUID(), percorso: p, nome, apertoAlle: new Date().toISOString(), ...(comeTesto ? { comeTesto } : {}) };
    await salvaElenco([voce, ...files.filter((f) => f.id !== voce.id)]);
    return { ok: true, id: voce.id, nome };
  });
}

async function voceDi(id) {
  const files = await elencoGrezzo();
  return files.find((f) => f.id === String(id || '')) || null;
}

// Quando è stato chiesto il testo, '' se l'ultima apertura non lo chiedeva: la pagina riconosce così una richiesta nuova,
// che vince sulla tabella scelta prima, da una già servita.
const chiestoTesto = (v) => (v.comeTesto === true ? String(v.apertoAlle || '') : '');

async function leggi(id) {
  const v = await voceDi(id);
  if (!v) return { ok: false, motivo: 'ignoto' };
  try {
    const st = await fs.promises.stat(v.percorso);
    if (st.size > Formato.MAX_BYTE) return { ok: false, motivo: 'grande', byte: st.size, nome: v.nome, percorso: v.percorso };
    const d = Formato.decodifica(await fs.promises.readFile(v.percorso));
    if (!d.ok) return { ok: false, motivo: d.motivo, nome: v.nome, percorso: v.percorso };
    return { ok: true, id: v.id, nome: v.nome, percorso: v.percorso, testo: d.testo, formato: d.formato, mtimeMs: st.mtimeMs, byte: st.size, chiestoTesto: chiestoTesto(v) };
  } catch (e) {
    return { ok: false, motivo: motivoDaErrore(e), nome: v.nome, percorso: v.percorso };
  }
}

// Prima di scrivere resta da parte com'era (originaliFile.js). `mtimeNoto`: il file com'era quando la pagina l'ha letto;
// se nel frattempo è cambiato, `altra` dice quale versione tenere d'occhio.
async function scrivi(id, testo, formato, { mtimeNoto = 0, incognito = false } = {}) {
  const v = await voceDi(id);
  if (!v) return { ok: false, motivo: 'ignoto' };
  if (typeof testo !== 'string') return { ok: false, motivo: 'altro' };
  try {
    let prima = null;
    if (formato && formato.misti) prima = await fs.promises.readFile(v.percorso).catch(() => null);
    const { buffer, formato: usato } = Formato.codifica(testo, formato, prima);
    if (buffer.length > Formato.MAX_BYTE) return { ok: false, motivo: 'grande', byte: buffer.length };
    const { fuori } = await Originali.primaDiScrivere(v.percorso, buffer, { mtimeNoto: Number(mtimeNoto) || 0, incognito });
    await fs.promises.writeFile(v.percorso, buffer);
    const st = await fs.promises.stat(v.percorso);
    return { ok: true, mtimeMs: st.mtimeMs, byte: st.size, formato: usato, ...(fuori ? { altra: fuori } : {}) };
  } catch (e) {
    return { ok: false, motivo: motivoDaErrore(e), messaggio: String((e && e.message) || '').slice(0, 300) };
  }
}

// { ok, originale: { quando, testo } | null, versioni: [{ id, quando, byte, come }] }.
async function originale(id, opz) {
  const v = await voceDi(id);
  if (!v) return { ok: false, motivo: 'ignoto' };
  const { originale: o, versioni } = await Originali.leggi(v.percorso, opz);
  const d = o ? Formato.decodifica(o.buffer) : null;
  return { ok: true, originale: d && d.ok ? { quando: o.quando, testo: d.testo, formato: d.formato } : null, versioni };
}

async function versione(id, quale, opz) {
  const v = await voceDi(id);
  const buf = v ? await Originali.versione(v.percorso, quale, opz) : null;
  const d = buf ? Formato.decodifica(buf) : null;
  return d && d.ok ? { ok: true, testo: d.testo, formato: d.formato } : { ok: false, motivo: 'assente' };
}

async function dimentica(id, opz) {
  const v = await voceDi(id);
  if (!v) return { ok: false, motivo: 'ignoto' };
  await Originali.dimentica(v.percorso, opz);
  return { ok: true };
}

// Una copia dove dice l'utente: il testo dato, o l'originale coi suoi byte. Il nome proposto dice quale dei due è.
async function salvaCopia(id, { testo, formato, originale: orig = false, nome = '' } = {}, win, opz) {
  const v = await voceDi(id);
  if (!v) return { ok: false, motivo: 'ignoto' };
  const o = orig ? (await Originali.leggi(v.percorso, opz)).originale : null;
  if (orig && !o) return { ok: false, motivo: 'assente' };
  const { name, ext } = path.parse(nome ? path.basename(String(nome)) : v.nome);
  const proposto = path.join(path.dirname(v.percorso), `${name}${nome ? '' : (orig ? ' (originale)' : ' (copia)')}${ext}`);
  const { dialog } = require('electron');
  const r = await dialog.showSaveDialog(win && !win.isDestroyed() ? win : undefined, { title: 'Salva una copia', defaultPath: proposto });
  if (!r || r.canceled || !r.filePath) return { ok: false, annullato: true };
  try {
    await fs.promises.writeFile(r.filePath, orig ? o.buffer : Formato.codifica(String(testo ?? ''), formato).buffer);
    return { ok: true, percorso: r.filePath, nome: path.basename(r.filePath) };
  } catch (e) { return { ok: false, motivo: motivoDaErrore(e) }; }
}

async function stato(id) {
  const v = await voceDi(id);
  if (!v) return { ok: false, motivo: 'ignoto' };
  try {
    const st = await fs.promises.stat(v.percorso);
    return { ok: true, mtimeMs: st.mtimeMs, byte: st.size, chiestoTesto: chiestoTesto(v) };
  } catch (e) { return { ok: false, motivo: motivoDaErrore(e) }; }
}

async function elenco() {
  return (await elencoGrezzo()).map((f) => ({ id: f.id, nome: f.nome, percorso: f.percorso, apertoAlle: f.apertoAlle || '' }));
}

async function togli(id) {
  return inFila(async () => {
    const files = await elencoGrezzo();
    const resto = files.filter((f) => f.id !== String(id || ''));
    if (resto.length === files.length) return { ok: false };
    await salvaElenco(resto);
    return { ok: true, voce: files.find((f) => f.id === String(id || '')) };
  });
}

// Rimette una voce tolta al suo posto (l'«Annulla» del togli).
async function rimetti(voce) {
  if (!voce || typeof voce.id !== 'string' || typeof voce.percorso !== 'string') return { ok: false };
  return inFila(async () => {
    const files = await elencoGrezzo();
    if (files.some((f) => f.id === voce.id)) return { ok: true };
    const pulita = { id: voce.id, percorso: path.resolve(voce.percorso), nome: path.basename(voce.percorso), apertoAlle: String(voce.apertoAlle || '') };
    const dopo = [...files, pulita].sort((a, b) => String(b.apertoAlle).localeCompare(String(a.apertoAlle)));
    await salvaElenco(dopo);
    return { ok: true };
  });
}

async function percorsoDi(id) {
  const v = await voceDi(id);
  return v ? v.percorso : '';
}

const FRASI = {
  assente: (n) => `«${n}» non c'è più: forse è stato spostato o cancellato.`,
<<<<<<< 2bdded46b1
  cartella: (n) => `«${n}» è una cartella: l'Editor apre i file.`,
  binario: (n) => require('./indirizzoFermato').fraseFormatoVecchio(n) || `«${n}» non è un file di testo: l'Editor apre testo e codice.`,
  grande: (n, b) => `«${n}» pesa ${Math.round((b || 0) / 1048576)} MB: l'Editor apre file fino a ${Math.round(Formato.MAX_BYTE / 1048576)} MB.`,
=======
  cartella: (n) => `«${n}» è una cartella: qui si aprono i file.`,
  binario: (n) => `«${n}» non è un file di testo: qui si aprono testo e codice.`,
  grande: (n, b) => `«${n}» pesa ${Math.round((b || 0) / 1048576)} MB: qui si aprono file fino a ${Math.round(Formato.MAX_BYTE / 1048576)} MB.`,
>>>>>>> origin/main
  permessi: (n) => `Il sistema non lascia leggere «${n}» a Filo.`,
  occupato: (n) => `«${n}» è bloccato da un altro programma.`,
};
function frase(esito) {
  const f = FRASI[esito && esito.motivo];
  return f ? f(esito.nome || 'il file', esito.byte) : `Non riesco ad aprire «${(esito && esito.nome) || 'il file'}».`;
}

// Un file rifiutato che ha il suo posto altrove (#3494): un Word si apre nella sua pagina, uno che Filo non mostra ha
// l'avviso con «Apri col suo programma». Falso se resta da dire la frase dell'errore.
async function altrove(r, percorso, win) {
  if (!win || win.isDestroyed() || !['binario', 'grande'].includes(r.motivo)) return false;
  const D = require('./documentiAperti');
  if (D.eDocumento(percorso)) { await D.apriInSchede([percorso], win); return true; }
  const F = require('./fileDelComputer');
  if (r.motivo !== 'binario' || F.siMostra(percorso) || !require('./documentiTesto').apribileColProgramma(percorso)) return false;
  F.avvisaNonAperto(win, { motivo: 'tipo', percorso: path.resolve(percorso) });
  return true;
}

// Apre i percorsi nella vista codice, una scheda ciascuno (quella già aperta sullo stesso file torna davanti). Chi
// chiama ha già deciso che li ha scelti l'utente. { aperti: [id], errori: [{ motivo, nome, frase }] }.
<<<<<<< 2bdded46b1
async function apriInSchede(percorsi, win, { avvisa = true, rimanda = avvisa } = {}) {
  const aperti = [];
  const errori = [];
  for (const p of (Array.isArray(percorsi) ? percorsi : []).slice(0, 50)) {
    const r = await registra(p);
    if (!r.ok) {
      if (!rimanda || !await altrove(r, p, win)) errori.push({ motivo: r.motivo, nome: r.nome, frase: frase(r) });
      continue;
    }
=======
function apriInSchede(percorsi, win, opz = {}) {
  // L'elenco è quello della finestra che apre: da un'altra strada (la fila, i Download) un file di una finestra in
  // incognito finirebbe scritto su disco, e la sua scheda non lo troverebbe.
  const giro = () => apriQui(percorsi, win, opz);
  return win && win._filoIncognito ? storage.runIncognito(giro) : giro();
}
async function apriQui(percorsi, win, { avvisa = true, comeTesto = false }) {
  const aperti = [];
  const errori = [];
  for (const p of (Array.isArray(percorsi) ? percorsi : []).slice(0, 50)) {
    const r = await registra(p, { comeTesto });
    if (!r.ok) { errori.push({ motivo: r.motivo, nome: r.nome, frase: frase(r) }); continue; }
>>>>>>> origin/main
    aperti.push(r.id);
    const tabs = win && !win.isDestroyed() && win._filoTabs;
    if (!tabs) continue;
    const url = urlDi(r.id);
    const gia = tabs.tabs.find((t) => t.url === url);
    if (gia) tabs.activate(gia.id);
    else tabs.openTab(url, { origine: { tipo: 'filo', gesto: true } });
  }
  if (avvisa && errori.length && win && !win.isDestroyed()) {
    for (const e of errori) {
      try { win.webContents.send('shell:toast', { text: e.frase, opts: { unica: `codice:${e.nome}`, tipo: 'file_non_aperto' } }); } catch (_) {}
    }
  }
  return { aperti, errori };
}

async function scegli(win) {
  const { dialog } = require('electron');
  const r = await dialog.showOpenDialog(win && !win.isDestroyed() ? win : undefined, {
    title: 'Apri un file',
    properties: ['openFile', 'multiSelections'],
  });
  return r && !r.canceled && Array.isArray(r.filePaths) ? r.filePaths : [];
}

// I file passati dal sistema all'avvio o a Filo già acceso («Apri con», doppio clic col programma predefinito): fra
// gli argomenti, che portano anche le opzioni di Chromium e, in sviluppo, il punto d'ingresso di Filo stesso.
function fileDaArgv(argv, { sviluppo = !!process.defaultApp } = {}) {
  const out = [];
  for (const a of (Array.isArray(argv) ? argv : []).slice(sviluppo ? 2 : 1)) {
    const s = String(a || '');
    if (!s || s.startsWith('-') || /^[a-z][\w+.-]*:\/\//i.test(s)) continue;
    const p = path.resolve(s);
    try { if (fs.statSync(p).isFile()) out.push(p); } catch (_) {}
  }
  return out;
}

<<<<<<< 2bdded46b1
module.exports = { CHIAVE, URL_VISTA, MAX_ELENCO, urlDi, registra, leggi, scrivi, stato, elenco, togli, rimetti, percorsoDi, frase, altrove, apriInSchede, scegli, fileDaArgv };
=======
module.exports = { CHIAVE, URL_VISTA, MAX_ELENCO, urlDi, registra, leggi, scrivi, originale, versione, dimentica, salvaCopia, stato, elenco, togli, rimetti, percorsoDi, frase, apriInSchede, scegli, fileDaArgv };
>>>>>>> origin/main
