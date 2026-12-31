// I documenti Word e LibreOffice aperti in Filo (#3494): l'elenco, ciò che l'utente ci ha cambiato (in file propri, legati
// al documento e non al suo percorso), le copie che escono e la firma. L'originale non si scrive mai da qui.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const storage = require('../shim/storage');
require('../../shared/nomiFile.js');

const CHIAVE = 'sn_documenti_aperti';
const URL_VISTA = 'filo://documento/documento.html';
const MAX_ELENCO = 500;
// Un .docx di sole foto arriva a qualche decina di MB: oltre questo non è un documento da leggere, e lo si dice.
const MAX_BYTE = 200 * 1024 * 1024;
const MAX_FIRME = 8;

const eDocumento = (p) => !!globalThis.SN_NOMI_FILE.estensioneScritto(p);
const urlDi = (id) => `${URL_VISTA}?f=${encodeURIComponent(id)}`;
const idDi = (url) => { try { const u = new URL(String(url || '')); return u.protocol === 'filo:' && u.hostname === 'documento' ? u.searchParams.get('f') || '' : ''; } catch (_) { return ''; } };
const idValido = (id) => /^[0-9a-f-]{36}$/.test(String(id || ''));
const impronta = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const cartella = (...p) => path.join(require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') || require('electron').app.getPath('userData'), 'documenti', ...p);

// Una finestra in incognito non lascia niente sul disco: elenco, modifiche e firme nuove stanno qui finché ce n'è una.
const nascosto = { files: [], stati: new Map(), firme: null, ricordi: null };
function dimenticaIncognito() { nascosto.files = []; nascosto.stati.clear(); nascosto.firme = null; nascosto.ricordi = null; for (const [k, t] of [...tolti]) if (t.pri) tolti.delete(k); for (const [k, c] of [...pronte]) if (c.pri) { pronte.delete(k); fs.rmSync(c.dir, { recursive: true, force: true }); } }

let coda = Promise.resolve();
function inFila(lavoro) {
  const giro = coda.then(lavoro);
  coda = giro.catch(() => {});
  return giro;
}
const stessoPercorso = (a, b) => (process.platform === 'win32' || process.platform === 'darwin'
  ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);

async function elencoGrezzo(pri) {
  if (pri) return nascosto.files;
  const out = await storage.get([CHIAVE]);
  const v = out && out[CHIAVE];
  return (v && Array.isArray(v.files) ? v.files : []).filter((f) => f && idValido(f.id) && typeof f.percorso === 'string');
}
async function salvaElenco(files, pri) {
  if (pri) { nascosto.files = files; return; }
  // Chi ha modifiche non esce mai da solo: perderebbe il lavoro di chi ha scritto.
  let tenuti = 0;
  const resto = files.filter((f) => { tenuti += 1; return tenuti <= MAX_ELENCO || f.modificato; });
  const via = files.filter((f) => !resto.includes(f));
  await storage.set({ [CHIAVE]: { files: resto } });
  for (const f of via) await cancellaFile(f.id);
}
async function cancellaFile(id) {
  for (const n of [`${id}.json`, `${id}.orig`]) await fs.promises.rm(cartella(n), { force: true }).catch(() => {});
}

function motivoDaErrore(e) {
  const c = e && e.code;
  if (c === 'ENOENT' || c === 'ENOTDIR') return 'assente';
  if (c === 'EACCES' || c === 'EPERM') return 'permessi';
  if (c === 'EBUSY') return 'occupato';
  if (c === 'ENOSPC') return 'spazio';
  if (c === 'EROFS') return 'solaLettura';
  return 'altro';
}

async function leggiFile(p) {
  let st;
  try { st = await fs.promises.stat(p); } catch (e) { return { ok: false, motivo: motivoDaErrore(e) }; }
  if (!st.isFile()) return { ok: false, motivo: st.isDirectory() ? 'cartella' : 'altro' };
  if (st.size > MAX_BYTE) return { ok: false, motivo: 'grande', byte: st.size };
  try { return { ok: true, buf: await fs.promises.readFile(p) }; } catch (e) { return { ok: false, motivo: motivoDaErrore(e) }; }
}

/**
 * Un documento scelto dall'utente entra nell'elenco. Lo stesso file ritrova le sue modifiche anche spostato o rinominato;
 * una copia uguale accanto all'originale è un altro documento. `da`: la pagina da cui è stato scaricato.
 */
async function registra(percorso, { da = null, pri = false } = {}) {
  const p = path.resolve(String(percorso || ''));
  const nome = path.basename(p);
  const r = await leggiFile(p);
  if (!r.ok) return { ...r, nome };
  const hash = impronta(r.buf);
  return inFila(async () => {
    const files = await elencoGrezzo(pri);
    const esiste = (f) => { try { return fs.statSync(f.percorso).isFile(); } catch (_) { return false; } };
    // Riaperto dal suo archivio, un documento è una copia nuova dello stesso: ritrova le modifiche.
    const dentro = (require('./archivi/registro').origineDi(p) || {}).chiave || '';
    const gia = files.find((f) => stessoPercorso(f.percorso, p))
      || files.find((f) => f.hash === hash && (dentro && f.dentro ? f.dentro === dentro : !esiste(f)));
    const voce = {
      ...(gia || {}), id: gia ? gia.id : crypto.randomUUID(), percorso: p, nome, ...(dentro ? { dentro } : {}),
      // L'impronta è quella su cui sono state fatte le modifiche: se il file è cambiato fuori lo si scopre leggendolo.
      hash: gia && gia.modificato ? gia.hash : hash,
      da: pulisciDa(da) || (gia && gia.da) || null, apertoAlle: new Date().toISOString(),
    };
    await salvaElenco([voce, ...files.filter((f) => f.id !== voce.id)], pri);
    return { ok: true, id: voce.id, nome };
  });
}
function pulisciDa(da) {
  if (!da || !/^https?:\/\//i.test(String(da.url || ''))) return null;
  return { url: String(da.url).slice(0, 4000), titolo: String(da.titolo || '').replace(/\s+/g, ' ').trim().slice(0, 200) };
}

async function voceDi(id, pri) { return (await elencoGrezzo(pri)).find((f) => f.id === String(id || '')) || null; }

async function statoSalvato(id, pri) {
  if (pri) return nascosto.stati.get(id) || null;
  for (const n of [`${id}.json`, `${id}.json.nuovo`]) {
    try { return JSON.parse(await fs.promises.readFile(cartella(n), 'utf8')); } catch (_) {}
  }
  return null;
}

/** I byte del documento e ciò che l'utente ci aveva fatto. Sparito dal disco, si legge la copia tenuta con le modifiche. */
async function leggi(id, { pri = false } = {}) {
  const v = await voceDi(id, pri);
  if (!v) return { ok: false, motivo: 'ignoto' };
  // Riaperto mentre la scheda chiusa sta ancora salvando.
  await inScrittura.get(v.id);
  const stato = await statoSalvato(v.id, pri);
  const base = { nome: v.nome, da: v.da || null, percorso: v.percorso };
  const r = await leggiFile(v.percorso);
  if (r.ok) {
    const hash = impronta(r.buf);
    return { ok: true, ...base, bytes: r.buf, hash, stato, cambiato: !!(stato && stato.hash && stato.hash !== hash) };
  }
  if (stato && stato.modificato) {
    const o = pri ? { ok: false } : await leggiFile(cartella(`${v.id}.orig`));
    if (o.ok) return { ok: true, ...base, bytes: o.buf, hash: impronta(o.buf), stato, cambiato: false, sparito: true };
  }
  return { ...r, ...base };
}

const inScrittura = new Map();
/** Lo stato intero, scritto accanto e poi messo al posto di quello di prima: a metà non resta mai. */
function salvaStato(id, stato, { pri = false } = {}) {
  if (!idValido(id) || !stato || typeof stato !== 'object') return Promise.resolve({ ok: false });
  if (pri) { nascosto.stati.set(id, stato); return Promise.resolve({ ok: true }); }
  const testo = JSON.stringify(stato);
  const prima = inScrittura.get(id) || Promise.resolve();
  const giro = prima.then(async () => {
    const v = await voceDi(id, false);
    if (!v) return { ok: false, motivo: 'ignoto' };
    try {
      await fs.promises.mkdir(cartella(), { recursive: true });
      const nuovo = cartella(`${id}.json.nuovo`);
      await fs.promises.writeFile(nuovo, testo, 'utf8');
      await fs.promises.rename(nuovo, cartella(`${id}.json`));
      const mod = !!stato.modificato;
      if (mod) await tieniOriginale(v, stato.hash);
      if (mod !== !!v.modificato || (stato.hash && stato.hash !== v.hash)) {
        await inFila(async () => {
          const files = await elencoGrezzo(false);
          await salvaElenco(files.map((f) => (f.id === id ? { ...f, modificato: mod, hash: stato.hash || f.hash } : f)), false);
        });
      }
      return { ok: true };
    } catch (e) { return { ok: false, motivo: motivoDaErrore(e) }; }
  });
  inScrittura.set(id, giro.catch(() => {}));
  return giro;
}
const originali = new Map();
async function tieniOriginale(v, hash) {
  if (!hash || originali.get(v.id) === hash) return;
  const r = await leggiFile(v.percorso);
  if (!r.ok || impronta(r.buf) !== hash) return;
  await fs.promises.writeFile(cartella(`${v.id}.orig`), r.buf);
  originali.set(v.id, hash);
}

async function rinominato(da, a) {
  for (const pri of [false, true]) {
    await inFila(async () => {
      const files = await elencoGrezzo(pri);
      if (!files.some((f) => stessoPercorso(f.percorso, da))) return;
      await salvaElenco(files.map((f) => (stessoPercorso(f.percorso, da) ? { ...f, percorso: a, nome: path.basename(a) } : f)), pri);
    });
  }
}

// Ciò che è stato tolto dalle Preferenze, per «Rimetti»: solo in memoria, così dal disco sparisce subito.
const tolti = new Map();
/** Toglie un documento e ciò che ci era stato fatto: il file dell'utente resta dov'è. */
async function togli(id, { pri = false } = {}) {
  return inFila(async () => {
    const files = await elencoGrezzo(pri);
    const voce = files.find((f) => f.id === id);
    if (!voce) return { ok: false };
    const o = voce.modificato && !pri && !fs.existsSync(voce.percorso) ? await leggiFile(cartella(`${id}.orig`)) : {};
    tolti.set(id, { pri, voce, stato: await statoSalvato(id, pri), orig: o.ok ? o.buf : null });
    await salvaElenco(files.filter((f) => f.id !== id), pri);
    originali.delete(id);
    if (pri) nascosto.stati.delete(id); else await cancellaFile(id);
    return { ok: true };
  });
}
async function rimetti(id, { pri = false } = {}) {
  const t = tolti.get(id);
  if (!t || t.pri !== pri) return { ok: false };
  await inFila(async () => {
    const files = await elencoGrezzo(pri);
    await salvaElenco([...files.filter((f) => f.id !== id), t.voce], pri);
    if (t.orig) { await fs.promises.mkdir(cartella(), { recursive: true }); await fs.promises.writeFile(cartella(`${id}.orig`), t.orig); }
  });
  tolti.delete(id);
  return t.stato ? salvaStato(id, t.stato, { pri }) : { ok: true };
}

// ── le copie che escono ──────────────────────────────────────────────────────
const nomePulito = (n) => (String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 180) || 'Documento');

// L'ultima copia salvata di ogni documento: «Mostra nella cartella» e «Apri in Word» la chiedono senza dire un percorso.
const copie = new Map();
/** La copia nella cartella che l'utente sceglie. Sull'originale no: non si cambia mai da qui. */
async function salvaCopia(id, { nome, bytes, wc, pri }) {
  const v = await voceDi(id, pri);
  if (!v) return { ok: false, motivo: 'ignoto' };
  const { scegliDestinazione } = require('./destinazioneFile');
  // Accanto a una copia uscita da un archivio c'è una cartella di Filo che si svuota da sé.
  const dir = require('./archivi/registro').eCopia(v.percorso) ? require('electron').app.getPath('documents') : path.dirname(v.percorso);
  const d = await scegliDestinazione(wc, null, () => null, nomePulito(nome), { cartella: fs.existsSync(dir) ? dir : '' });
  if (d.cancelled) return { ok: false, annullata: true };
  if (!d.filePath) return { ok: false, motivo: 'altro' };
  if (stessoPercorso(path.resolve(d.filePath), path.resolve(v.percorso))) return { ok: false, motivo: 'originale' };
  try {
    await fs.promises.writeFile(d.filePath, Buffer.from(bytes));
    copie.set(id, d.filePath);
    return { ok: true, percorso: d.filePath, nome: path.basename(d.filePath) };
  } catch (e) { return { ok: false, motivo: motivoDaErrore(e) }; }
}

// Per trascinare un file fuori il sistema ne vuole uno vero: sta in una cartella sua, tolta alla chiusura di Filo.
const pronte = new Map();
const cartellaPronte = () => path.join(require('electron').app.getPath('temp'), `filo-copie-${process.pid}`);
// Un Filo caduto lascia le sue: se ne vanno quando quel processo non c'è più.
let pulite = false;
async function pulisciCadute() {
  if (pulite) return;
  pulite = true;
  const temp = require('electron').app.getPath('temp');
  for (const n of await fs.promises.readdir(temp).catch(() => [])) {
    const m = /^filo-copie-(\d+)$/.exec(n);
    if (!m || Number(m[1]) === process.pid) continue;
    try { process.kill(Number(m[1]), 0); } catch (e) { if (e.code === 'ESRCH') await fs.promises.rm(path.join(temp, n), { recursive: true, force: true }).catch(() => {}); }
  }
}
async function preparaCopia(id, { nome, bytes, pri = false }) {
  pulisciCadute().catch(() => {});
  const chiave = crypto.randomBytes(16).toString('base64url');
  const dir = path.join(cartellaPronte(), chiave);
  await fs.promises.mkdir(dir, { recursive: true });
  const p = path.join(dir, nomePulito(nome));
  await fs.promises.writeFile(p, Buffer.from(bytes));
  // La copia di prima resta finché ne arrivano altre: può essere ancora nel bottone della mail.
  pronte.set(chiave, { id, percorso: p, dir, pri });
  while (pronte.size > 40) { const [k, v] = pronte.entries().next().value; pronte.delete(k); fs.promises.rm(v.dir, { recursive: true, force: true }).catch(() => {}); }
  return { ok: true, chiave };
}
function percorsoPronto(chiave) { const c = pronte.get(String(chiave || '')); return c && fs.existsSync(c.percorso) ? c.percorso : ''; }
function buttaPronte() { try { fs.rmSync(cartellaPronte(), { recursive: true, force: true }); } catch (_) {} pronte.clear(); }

async function pdf(wc) { return wc.printToPDF({ printBackground: true, preferCSSPageSize: true }); }

// ── rimandare a chi l'ha mandato ─────────────────────────────────────────────
function schedaDi(url, win) {
  const { BrowserWindow } = require('electron');
  const senza = (u) => String(u || '').replace(/#.*$/, '');
  const mie = win && win._filoTabs;
  const finestre = BrowserWindow.getAllWindows().filter((w) => w._filoTabs && !!w._filoIncognito === !!(win && win._filoIncognito));
  finestre.sort((a) => (a._filoTabs === mie ? -1 : 1));
  // Prima la stessa conversazione, poi una scheda dello stesso sito: una webmail cambia indirizzo a ogni messaggio.
  for (const uguale of [(u) => u === url, (u) => senza(u) === senza(url)]) {
    for (const w of finestre) { const t = w._filoTabs.tabs.find((x) => uguale(x.url)); if (t) return { win: w, tab: t }; }
  }
  return null;
}
/** Porta alla pagina da cui veniva il file, con la copia pronta da trascinare. L'invio lo fa l'utente. */
async function rimanda(id, { chiave, testo, win, pri }) {
  const v = await voceDi(id, pri);
  const p = percorsoPronto(chiave);
  if (!v || !v.da || !p || !win || !win._filoTabs) return { ok: false };
  const gia = schedaDi(v.da.url, win);
  const doveWin = gia ? gia.win : win;
  let tabId = gia && gia.tab.id;
  if (gia) { doveWin._filoTabs.activate(tabId); if (doveWin !== win) doveWin.focus(); } else tabId = win._filoTabs.openTab(v.da.url, { origine: { tipo: 'filo', gesto: true } });
  const tab = tabId && doveWin._filoTabs.tabs.find((t) => t.id === tabId);
  if (!tab) return { ok: false };
  const fatto = await require('./aiutoDocumenti').mostraCopia(tab, { percorso: p, nome: path.basename(p), testo: String(testo || '').slice(0, 1200), attendi: !gia });
  return { ok: true, mostrata: fatto };
}

// ── la firma conservata ──────────────────────────────────────────────────────
const fileFirme = () => cartella('firme.json');
async function firme(pri) {
  if (pri && nascosto.firme) return nascosto.firme;
  try { const v = JSON.parse(await fs.promises.readFile(fileFirme(), 'utf8')); return Array.isArray(v) ? v : []; } catch (_) { return []; }
}
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
async function salvaFirme(lista, pri) {
  const buone = (Array.isArray(lista) ? lista : []).filter((f) => f && typeof f.png === 'string' && f.png.length < 6e6 && PNG.test(f.png) && f.w > 0 && f.h > 0)
    .slice(0, MAX_FIRME).map((f) => ({ id: String(f.id || crypto.randomUUID()).slice(0, 60), png: f.png, w: Number(f.w), h: Number(f.h) }));
  if (pri) { nascosto.firme = buone; return { ok: true, firme: buone }; }
  try {
    if (!buone.length) await fs.promises.rm(fileFirme(), { force: true });
    else { await fs.promises.mkdir(cartella(), { recursive: true }); await fs.promises.writeFile(fileFirme(), JSON.stringify(buone), { mode: 0o600 }); }
    return { ok: true, firme: buone };
  } catch (e) { return { ok: false, motivo: motivoDaErrore(e) }; }
}

// ── i dati scritti nei moduli ────────────────────────────────────────────────
const MAX_RICORDI = 400;
const fileRicordi = () => cartella('ricordi.json');
/** «Mai password, codici e numeri di carta»: i nomi dei campi dei siti, tranne IBAN e carta d'identità, che i moduli chiedono sempre. */
let segrete = null;
function eSegreto(v) {
  const C = globalThis.SN_CAMPI_SEGRETI;
  segrete = segrete || C.crea({}, () => false, { etichette: C.etichette() }).PAROLE_SEGRETE;
  return [v.nome, v.chiave].some((n) => { const t = String(n || '').replace(/\biban\b|carta (?:d.|di )identit\S*/gi, ' '); return segrete.test(t) || /\bpuk\b/i.test(t); });
}
async function ricordi(pri) {
  if (pri && nascosto.ricordi) return nascosto.ricordi;
  try { const v = JSON.parse(await fs.promises.readFile(fileRicordi(), 'utf8')); return Array.isArray(v) ? v.filter((x) => x && !eSegreto(x)) : []; } catch (_) { return []; }
}
async function scriviRicordi(lista, pri) {
  if (pri) { nascosto.ricordi = lista; return; }
  if (!lista.length) { await fs.promises.rm(fileRicordi(), { force: true }).catch(() => {}); return; }
  await fs.promises.mkdir(cartella(), { recursive: true });
  await fs.promises.writeFile(`${fileRicordi()}.nuovo`, JSON.stringify(lista), { mode: 0o600 });
  await fs.promises.rename(`${fileRicordi()}.nuovo`, fileRicordi());
}
const NUMERO_CARTA = /^(?:\d[ -]?){13,19}$/;
/** Vale l'ultimo valore scritto. `volte`: in quanti documenti diversi è stato scritto uguale. */
function ricorda(id, voci, pri) {
  return inFila(async () => {
    let l = [...await ricordi(pri)];
    for (const v of voci.slice(0, 200)) {
      const chiave = String((v && v.chiave) || '').slice(0, 160);
      const valore = String((v && v.valore) || '').slice(0, 300);
      if (!chiave || !valore || eSegreto(v) || NUMERO_CARTA.test(valore) || globalThis.SN_GUARDIANO_STATICO.carteNelTesto(valore).length) continue;
      const gia = l.find((x) => x.chiave === chiave);
      const uguale = gia && gia.valore === valore;
      if (uguale && gia.doc === id) continue;
      l = [{ chiave, valore, nome: String(v.nome || chiave).slice(0, 90), doc: id, volte: uguale ? gia.volte + 1 : 1 }, ...l.filter((x) => x !== gia)];
    }
    try { await scriviRicordi(l.slice(0, MAX_RICORDI), pri); } catch (_) {}
  });
}
const dimenticaRicordo = (chiave, pri) => inFila(async () => scriviRicordi((await ricordi(pri)).filter((x) => x.chiave !== chiave), pri));
const rimettiRicordo = (voce, pri) => inFila(async () => scriviRicordi([voce, ...(await ricordi(pri)).filter((x) => x.chiave !== voce.chiave)], pri));

// ── aprire ───────────────────────────────────────────────────────────────────
const FRASI = {
  assente: (n) => `«${n}» non c'è più: forse è stato spostato o cancellato.`,
  cartella: (n) => `«${n}» è una cartella, non un documento.`,
  grande: (n, b) => `«${n}» pesa ${Math.round((b || 0) / 1048576)} MB: Filo apre documenti fino a ${Math.round(MAX_BYTE / 1048576)} MB.`,
  permessi: (n) => `Il computer non lascia leggere «${n}» a Filo.`,
  occupato: (n) => `«${n}» è bloccato da un altro programma: chiudilo lì e riprova.`,
};
function frase(esito) {
  const f = FRASI[esito && esito.motivo];
  return f ? f(esito.nome || 'il documento', esito.byte) : `Non riesco ad aprire «${(esito && esito.nome) || 'il documento'}».`;
}

/** Ogni documento nella sua scheda; quella già aperta torna davanti. Chi chiama sa già che li ha scelti l'utente. */
async function apriInSchede(percorsi, win, { avvisa = true, da = null } = {}) {
  const aperti = [];
  const errori = [];
  const pri = !!(win && win._filoIncognito);
  for (const p of (Array.isArray(percorsi) ? percorsi : []).slice(0, 50)) {
    const r = await registra(p, { da, pri });
    if (!r.ok) { errori.push({ motivo: r.motivo, nome: r.nome, frase: frase(r) }); continue; }
    aperti.push(r.id);
    const tabs = win && !win.isDestroyed() && win._filoTabs;
    if (!tabs) continue;
    const gia = tabs.tabs.find((t) => idDi(t.url) === r.id);
    if (gia) tabs.activate(gia.id); else tabs.openTab(urlDi(r.id), { origine: { tipo: 'filo', gesto: true } });
  }
  if (avvisa && win && !win.isDestroyed()) {
    for (const e of errori) {
      try { win.webContents.send('shell:toast', { text: e.frase, opts: { unica: `documento:${e.nome}`, tipo: 'file_non_aperto' } }); } catch (_) {}
    }
  }
  return { aperti, errori };
}

/** Nel filo lo segna chi chiama, che sa da quale strada viene: `require('./accaduti').fileAperto(…)`. */
const colProgramma = (percorso) => require('./archivi/colProgramma').apri(percorso, 'Il computer non ha un programma per aprire questo documento.');
/** Se i documenti Word e LibreOffice si aprono in Filo: chi l'ha spento li vuole nel loro programma. */
async function siApronoQui() {
  try { const s = await globalThis.SN_STORAGE.getSettings(); return !(s && s.documenti && s.documenti.apriQui === false); } catch (_) { return true; }
}
/**
 * L'apertura chiesta da un bottone o da un avviso: { ok, frase? } nella forma di chi apriva col programma. Chi ha spento i
 * documenti in Filo li apre lì: qui soltanto, perché «Apri con Filo» tornerebbe a chiedere a Filo.
 */
async function apriDaBottone(percorso, win, { da = null } = {}) {
  if (!(await siApronoQui())) return colProgramma(percorso);
  const r = await apriInSchede([percorso], win, { avvisa: false, da });
  return r.aperti.length ? { ok: true, inFilo: true } : { ok: false, motivo: (r.errori[0] || {}).motivo, frase: (r.errori[0] || {}).frase || 'Non riesco ad aprire il documento.' };
}
/** Lo stesso da un collegamento, dove a dire che non si apre c'è solo un avviso. { ok, motivo? }. */
async function apriDaCollegamento(percorso, win) {
  const r = await apriDaBottone(percorso, win);
  if (r.ok) return { ok: true };
  try { win.webContents.send('shell:toast', { text: r.frase, opts: { unica: `documento:${path.basename(percorso)}`, tipo: 'file_non_aperto' } }); } catch (_) {}
  return { ok: false, motivo: r.motivo || 'altro' };
}
/** La finestra di chi chiede, o quella davanti: un avviso della barra non ha una scheda sua. */
function finestraPer(win) {
  if (win && !win.isDestroyed() && win._filoTabs) return win;
  const { BrowserWindow } = require('electron');
  const l = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w._filoTabs);
  return l.find((w) => w.isFocused()) || l.find((w) => !w._filoIncognito) || null;
}

module.exports = {
  CHIAVE, URL_VISTA, MAX_BYTE, eDocumento, urlDi, idDi, registra, leggi, salvaStato, togli, voceDi, salvaCopia, ultimaCopia: (id) => copie.get(id) || '', preparaCopia, percorsoPronto, buttaPronte,
  pdf, rimanda, schedaDi, firme, salvaFirme, frase, apriInSchede, apriDaBottone, apriDaCollegamento, colProgramma, siApronoQui, finestraPer, dimenticaIncognito, cartella, nomePulito,
  elenco: elencoGrezzo, rinominato, ricordi, ricorda, dimenticaRicordo, rimetti, rimettiRicordo,
};
