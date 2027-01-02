// I fogli di calcolo del computer aperti nel lettore di Filo (#3495): l'elenco di quelli scelti dall'utente, con filtri e
// punto di ciascuno, e la sola porta da cui la pagina li legge. Il file non si scrive mai. La pagina: src/pages/foglio/.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isUtf8 } = require('node:buffer');
const { randomUUID } = require('node:crypto');
const storage = require('../shim/storage');
const { stessoPercorso } = require('./stessoPercorso');

const CHIAVE = 'sn_fogli_aperti';
const URL_VISTA = 'filo://foglio/foglio.html';
// L'elenco, non i file: oltre questo numero esce il più vecchio, che resta sul disco e si riapre da capo.
const MAX_ELENCO = 300;
// I filtri e il punto di un foglio pesano pochi KB. Decine di migliaia di valori spuntati uno per uno passano il tetto:
// allora la pagina lascia fuori quel filtro, lo dice, e manda il resto.
const MAX_VISTA = 1024 * 1024;

const L = () => globalThis.SN_FOGLIO_LETTURA;
// I fogli aperti in incognito vivono qui, e spariscono con la finestra o con Filo.
const inIncognito = new Map();

let coda = Promise.resolve();
function inFila(lavoro) {
  const giro = coda.then(lavoro);
  coda = giro.catch(() => {});
  return giro;
}

const urlDi = (id) => `${URL_VISTA}?f=${encodeURIComponent(id)}`;

async function elenco() {
  const v = ((await storage.get([CHIAVE])) || {})[CHIAVE];
  const files = v && Array.isArray(v.files) ? v.files : [];
  return files.filter((f) => f && typeof f.id === 'string' && typeof f.percorso === 'string');
}
const salva = (files) => storage.set({ [CHIAVE]: { files: files.slice(0, MAX_ELENCO) } });

/**
 * Dove va un foglio, da qualunque strada arrivi: 'lettore'; con l'interruttore delle preferenze spento 'testo' per i CSV
 * (la vista codice dell'Editor); '' se tocca al suo programma, o se non è un foglio. `datoAFilo`: l'utente l'ha dato a
 * Filo («Apri con», il doppio clic): rimandarlo al suo programma, che può essere Filo, lo farebbe rimbalzare.
 */
async function doveVa(percorso, { datoAFilo = false } = {}) {
  if (!L() || !L().eFoglio(percorso)) return '';
  let acceso = true;
  try {
    const s = await require('./impostazioniEffettive').getEffectiveSettings();
    acceso = !(s && s.fogli && s.fogli.inFilo === false);
  } catch (_) {}
  return acceso ? 'lettore' : L().diTesto(percorso) ? 'testo' : datoAFilo ? 'lettore' : '';
}
/** Un foglio che `apriInSchede` sa aprire. */
const inFilo = async (percorso, opz) => !!(await doveVa(percorso, opz));

function motivoDaErrore(e) {
  const c = e && e.code;
  if (c === 'ENOENT' || c === 'ENOTDIR') return 'assente';
  if (c === 'EACCES' || c === 'EPERM') return 'permessi';
  if (c === 'EBUSY') return 'occupato';
  return 'altro';
}

async function registra(percorso, ambito = '') {
  const p = path.resolve(String(percorso || ''));
  const nome = path.basename(p);
  if (ambito) {
    const gia = [...inIncognito.values()].find((f) => f.ambito === ambito && stessoPercorso(f.percorso, p));
    const voce = gia || { id: randomUUID(), percorso: p, nome, ambito };
    inIncognito.set(voce.id, voce);
    return voce;
  }
  return inFila(async () => {
    const files = await elenco();
    const gia = files.find((f) => stessoPercorso(f.percorso, p));
    const voce = { ...(gia || {}), id: gia ? gia.id : randomUUID(), percorso: p, nome, apertoAlle: new Date().toISOString() };
    await salva([voce, ...files.filter((f) => f.id !== voce.id)]);
    return voce;
  });
}

// Un foglio dell'incognito lo legge solo la sua finestra.
async function voceDi(id, ambito = '') {
  const k = String(id || '');
  const v = inIncognito.get(k);
  if (v) return v.ambito === ambito ? v : null;
  return (await elenco()).find((f) => f.id === k) || null;
}

/** Il file per la pagina: i byte, o il testo già decodificato quando non è UTF-8 (un CSV salvato da Excel). */
async function leggi(id, ambito) {
  const v = await voceDi(id, ambito);
  if (!v) return { ok: false, motivo: 'ignoto' };
  const base = { nome: v.nome, percorso: v.percorso };
  try {
    const st = await fs.promises.stat(v.percorso);
    if (!st.isFile()) return { ok: false, motivo: 'altro', ...base };
    if (st.size > L().MAX_BYTE) return { ok: false, motivo: 'grande', byte: st.size, massimo: L().MAX_BYTE, ...base };
    const buf = await fs.promises.readFile(v.percorso);
    const esito = { ok: true, ...base, mtimeMs: st.mtimeMs, byte: st.size, vista: v.vista || null, diTesto: L().diTesto(v.nome) };
    if (L().eTesto(buf) && !isUtf8(buf)) {
      const d = require('./codificaTesto').testoDiUnFile(buf);
      return d.ok ? { ...esito, testo: d.text } : { ok: false, motivo: 'rovinato', ...base };
    }
    return { ...esito, dati: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
  } catch (e) {
    return { ok: false, motivo: motivoDaErrore(e), ...base };
  }
}

async function stato(id, ambito) {
  const v = await voceDi(id, ambito);
  if (!v) return { ok: false, motivo: 'ignoto' };
  try { const st = await fs.promises.stat(v.percorso); return { ok: true, mtimeMs: st.mtimeMs }; } catch (e) { return { ok: false, motivo: motivoDaErrore(e) }; }
}

async function tieniVista(id, vista, ambito) {
  if (!vista || typeof vista !== 'object' || JSON.stringify(vista).length > MAX_VISTA) return { ok: false, motivo: 'grande' };
  if (inIncognito.has(String(id))) {
    const v = await voceDi(id, ambito);
    if (v) v.vista = vista;
    return { ok: !!v };
  }
  return inFila(async () => {
    const files = await elenco();
    const v = files.find((f) => f.id === String(id || ''));
    if (!v) return { ok: false, motivo: 'ignoto' };
    v.vista = vista;
    await salva(files);
    return { ok: true };
  });
}

const ambitoDi = (win) => require('./downloads').scopeOfWindow(win);

// Apre i fogli dove dice `doveVa`, una scheda ciascuno (quella già aperta sullo stesso file torna davanti). Chi chiama ha
// già deciso che li ha scelti l'utente. `avvisa`: se un CSV non si apre come testo lo dice Filo. → quanti ne ha aperti.
async function apriInSchede(percorsi, win, { sfondo = false, avvisa = false } = {}) {
  let aperti = 0;
  const tabs = win && !win.isDestroyed() && win._filoTabs;
  if (!tabs) return 0;
  for (const p of (Array.isArray(percorsi) ? percorsi : []).slice(0, 50)) {
    if (await doveVa(p) === 'testo') {
      const apre = () => require('./fileCodice').apriInSchede([p], win, { avvisa, comeTesto: true });
      // L'Editor tiene l'elenco dei file aperti: in incognito vive in memoria, da qualunque strada si arrivi qui.
      aperti += (await (win._filoIncognito ? storage.runIncognito(apre) : apre())).aperti.length;
      continue;
    }
    const v = await registra(p, ambitoDi(win));
    const url = urlDi(v.id);
    // Ogni foglio ha la sua scheda: senza allowDuplicate il secondo prenderebbe il posto del primo, come per le altre pagine di Filo.
    const gia = tabs.tabs.find((t) => t.url === url);
    if (gia) { if (!sfondo) tabs.activate(gia.id); aperti++; } else if (tabs.openTab(url, { activate: !sfondo, allowDuplicate: true, origine: { tipo: 'filo', gesto: true } })) aperti++;
  }
  return aperti;
}

// ── un foglio scaricato dal web ──
// Quanto vale ancora il clic che l'ha chiesto: dopo un minuto chi l'ha chiesto sta facendo altro, e trova l'avviso.
const ENTRO_MS = 60000;
// I link salvati col tasto destro («Salva file»): chi salva non ha chiesto di aprire.
const daSalvare = new Map();
function soloSalvare(url) { daSalvare.set(String(url), Date.now()); }

const finestraDavanti = (ambito) => {
  const w = require('electron').BrowserWindow.getFocusedWindow() || require('electron').BrowserWindow.getAllWindows().find((x) => x._filoTabs && x.isVisible() && ambitoDi(x) === ambito);
  return w && !w.isDestroyed() && w._filoTabs && ambitoDi(w) === ambito ? w : null;
};

/** Dov'era l'utente quando ha cliccato il link di un foglio; null se il file non va aperto da sé. */
function chiestoCol(nome, urls, { gesto, ambito = '' }) {
  const salvato = urls.some((u) => { const t = daSalvare.get(u); daSalvare.delete(u); return t && Date.now() - t < ENTRO_MS; });
  if (!gesto || salvato || !L() || !L().eFoglio(nome)) return null;
  const win = finestraDavanti(ambito);
  return win ? { win, scheda: win._filoTabs.activeId, alle: Date.now(), ambito } : null;
}

/**
 * Arrivato in fondo: si apre se l'utente è ancora dove ha cliccato (o la scheda vuota del link si è chiusa da sé). Con
 * l'interruttore spento no: chi l'ha spento non vuole una scheda che compare da sola.
 */
async function apriArrivato(da, percorso) {
  if (!da || Date.now() - da.alle > ENTRO_MS || da.win.isDestroyed() || (await doveVa(percorso)) !== 'lettore') return false;
  const tabs = da.win._filoTabs;
  if (tabs.activeId !== da.scheda && tabs.tabs.some((t) => t.id === da.scheda)) return false;
  return (await apriInSchede([percorso], da.win)) > 0;
}

/** «Apri file» su un foglio dei download: vero se l'ha aperto Filo. */
async function apriDaiDownload(percorso, ambito = '') {
  const win = finestraDavanti(ambito);
  return !!win && await inFilo(percorso) &&(await apriInSchede([percorso], win)) > 0;
}

// Un file rinominato da Filo resta lo stesso foglio, coi suoi filtri.
function spostato(da, a) {
  return inFila(async () => {
    const files = await elenco();
    const v = files.find((f) => stessoPercorso(f.percorso, da));
    if (!v) return;
    v.percorso = a;
    v.nome = path.basename(a);
    await salva(files);
  });
}

function dimentica(ambito) {
  for (const [id, v] of inIncognito) if (v.ambito === ambito) inIncognito.delete(id);
}

module.exports = { CHIAVE, URL_VISTA, urlDi, inFilo,registra, voceDi, leggi, stato, tieniVista, ambitoDi, apriInSchede, soloSalvare, chiestoCol, apriArrivato, apriDaiDownload, spostato, dimentica };
