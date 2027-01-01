// I documenti aperti nel lettore PDF di Filo (#3490): quali sono, da dove vengono, dov'era arrivato chi legge.
// La pagina è filo://pdf, ma per la scheda l'indirizzo resta quello del documento (file: o https:), come per la pagina
// d'errore. Regole: patterns/un-pdf-e-una-pagina-di-filo-con-l-indirizzo-del-documento.md.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Disco = require('./scritturaAtomica');
require('../../shared/documentoPdf.js');
const Fdc = () => require('./fileDelComputer');
const { idDi: idDellIndirizzo, indirizzo: indirizzoDi, eNome } = globalThis.SN_DOC_PDF;

const FILE = 'lettore-pdf.json';
const CARTELLA_WEB = 'pdf-del-web';
// Chi legge tanto riapre anche dopo anni: oltre questi numeri escono i più vecchi, e un documento riparte dall'inizio.
const MAX_VISTE = 5000;
const MAX_DOCUMENTI = 5000;
// Le copie dei PDF del web servono a tornare indietro e ai rimandi della chat: passate, il documento si riscarica.
const WEB_BYTE = 500 * 1024 * 1024;
const WEB_GIORNI = 14;
// Fin qui l'impronta legge tutto il file (un quarto di secondo); oltre, la lunghezza e quattro pezzi.
const IMPRONTA_INTERA = 64 * 1024 * 1024;
const PEZZO = 1024 * 1024;
const CATTURA_MS = 60 * 1000;const SENZA_NOME = 'documento.pdf';
// Un PDF scritto per intero nell'indirizzo (data:) Filo lo ricorda col suo id al posto del contenuto.
const SCRITTO_QUI = /^data:application\/pdf,([0-9a-f]{16})$/;

let attivo = true;
let riprendi = true;
let caricato = false;
let timer = null;
// id → { tipo: 'file', percorso, t } o { tipo: 'web', url, nome, copia, t, scope, stato, ricevuti, totale }
const documenti = new Map();
const viste = new Map();
const impronte = new Map();

const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const ora = () => Date.now();

function base() {
  return require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') || require('electron').app.getPath('userData');
}
const cartellaWeb = () => path.join(base(), CARTELLA_WEB);

function carica() {
  if (caricato) return;
  caricato = true;
  let dati = null;
  try {
    const buf = Disco.leggiSync(path.join(base(), FILE));
    dati = buf ? JSON.parse(Disco.togliBom(buf.toString('utf8'))) : null;
  } catch (e) { console.warn('[Filo] lettore PDF: elenco dei documenti illeggibile, riparte vuoto:', e?.message || e); }
  for (const [id, d] of Object.entries((dati && dati.documenti) || {})) {
    if (d && (d.tipo === 'file' ? typeof d.percorso === 'string' : d.tipo === 'web' && typeof d.url === 'string')) {
      documenti.set(id, { ...d, ...(d.tipo === 'web' ? { stato: 'pronto' } : {}) });
    }
  }
  for (const [k, v] of Object.entries((dati && dati.viste) || {})) if (v && typeof v === 'object') viste.set(k, v);
  pulisciCopie();
}

function scrivi() {
  clearTimeout(timer);
  timer = null;
  if (!caricato) return;
  const recenti = (m, max) => [...m].sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).slice(0, max);
  const tenuti = recenti(documenti, MAX_DOCUMENTI).filter(([, d]) => !d.scope && (d.tipo === 'file' || d.stato === 'pronto'))
    .map(([id, d]) => [id, d.tipo === 'file' ? { tipo: 'file', percorso: d.percorso, t: d.t } : { tipo: 'web', url: d.url, nome: d.nome, copia: d.copia, t: d.t, ...(d.inviato ? { inviato: true } : {}) }]);
  try {
    Disco.scriviSync(path.join(base(), FILE), JSON.stringify({ documenti: Object.fromEntries(tenuti), viste: Object.fromEntries(recenti(viste, MAX_VISTE)) }));
  } catch (e) { console.warn('[Filo] lettore PDF: elenco dei documenti non salvato:', e?.message || e); }
}

function programma() {
  if (!timer) { timer = setTimeout(scrivi, 800); timer.unref?.(); }
}

// Via le copie che nessun elenco ricorda (l'incognito, un'uscita a metà), le vecchie, e le più vecchie oltre il tetto.
function pulisciCopie() {
  let nomi = [];
  try { nomi = fs.readdirSync(cartellaWeb()); } catch (_) { return; }
  const vive = new Map([...documenti].filter(([, d]) => d.tipo === 'web').map(([id, d]) => [d.copia, id]));
  let peso = 0;
  const copie = nomi.map((n) => {
    let st = null;
    try { st = fs.statSync(path.join(cartellaWeb(), n)); } catch (_) {}
    return { n, id: vive.get(n), byte: st ? st.size : 0, t: (documenti.get(vive.get(n)) || {}).t || 0 };
  }).sort((a, b) => b.t - a.t);
  for (const c of copie) {
    const vecchia = ora() - c.t > WEB_GIORNI * 86400000;
    if (c.id && !vecchia && peso + c.byte <= WEB_BYTE) { peso += c.byte; continue; }
    if (c.id && inUso(c.id)) continue;
    try { fs.rmSync(path.join(cartellaWeb(), c.n), { force: true }); } catch (_) {}
  }
}

// Una scheda lo mostra, o ci torna con Indietro.
function inUso(id) {
  return schede().some(({ tab }) => {
    if (idDellaScheda(tab) === id) return true;
    try {
      const h = tab.view.webContents.navigationHistory;
      for (let i = 0; i < h.length(); i++) if (idDellIndirizzo((h.getEntryAtIndex(i) || {}).url) === id) return true;
    } catch (_) {}
    return false;
  });
}

function schede() {
  const out = [];
  try {
    for (const w of require('electron').BrowserWindow.getAllWindows()) {
      const tm = w && !w.isDestroyed() && w._filoTabs;
      if (tm) for (const tab of require('../schedaDellaPagina').schede(tm)) out.push({ win: w, tm, tab });
    }
  } catch (_) {}
  return out;
}

// ── gli indirizzi (src/shared/documentoPdf.js) ──
// Il documento che la vista di questa scheda mostra, o ''. Si guarda la vista: `tab.url` è quello del documento.
function idDellaScheda(tab) {
  try { return idDellIndirizzo(tab.view.webContents.getURL()) || (tab._rinviata ? tab._pdfInAttesa || '' : ''); } catch (_) { return ''; }
}

// Una scheda che non mostra una pagina di Filo: un sito, un file, e i loro PDF nel lettore, che per l'utente sono il
// documento anche se la pagina è di Filo. Chi conta, elenca o tratta «le schede dei siti» lo chiede qui (#3490).
const nonDiFilo = (tab) => !!tab && (!tab.isInternal || !!idDellaScheda(tab));
const eSito = (tab) => nonDiFilo(tab) && /^https?:\/\//i.test(tab.url || '');

// L'indirizzo del sito da cui viene il PDF che la scheda mostra, anche se lo ha creato la sua pagina; o ''.
function sitoDelPdf(tab) {
  const d = documenti.get(idDellaScheda(tab));
  const m = d && d.tipo === 'web' ? /^(?:blob:)?(https?:.+)/i.exec(d.url) : null;
  return m ? m[1] : '';
}

const originaleDi = (d) => (d.tipo === 'file' ? Fdc().indirizzoDi(d.percorso) : d.url);

// L'indirizzo del documento dietro una pagina del lettore, quello che l'utente vede, si copia e riapre.
function originale(url) {
  const id = idDellIndirizzo(url);
  if (!id) return null;
  carica();
  const d = documenti.get(id);
  return d ? originaleDi(d) : null;
}

// L'indirizzo da cui ricaricare un PDF del web, o ''. La risposta a un modulo il sito non la ridà: resta la copia.
function daRiscaricare(url) {
  const suo = originale(url) || '';
  const d = documenti.get(idDellIndirizzo(url));
  return /^https?:/i.test(suo) && !(d.inviato && copiaPresente(d)) ? suo : '';
}

const coda = (url) => { try { return new URL(url).hash; } catch (_) { return ''; } };
const senza = (u) => String(u || '').replace(/#.*$/, '');
const copiaPresente = (d) => fs.existsSync(path.join(cartellaWeb(), d.copia));

// La pagina da caricare per un indirizzo: il lettore per un PDF del computer, l'indirizzo com'è per il resto. Chi chiama
// ha già deciso che il file si può aprire (fileDelComputer.js).
function daCaricare(url, scope = '') {
  if (!attivo) return url;
  // L'indirizzo di un PDF creato da una pagina muore con lei: resta ciò che Filo ne ha.
  if (eCreato(url)) { carica(); const noto = delWeb(url, scope)[0]; return noto ? indirizzoDi(noto[0]) : url; }
  if (!/^file:/i.test(String(url || ''))) return url;
  const p = Fdc().percorsoDi(url);
  if (!p || !eNome(p)) return url;
  return indirizzoDi(registraFile(p, scope), coda(url));
}

// `scope`: la finestra in incognito che lo apre; un documento già noto fuori da lì resta com'era.
function registraFile(percorso, scope = '') {
  carica();
  const id = sha(`file\n${Fdc().chiave(percorso)}`).slice(0, 16);
  const prima = documenti.get(id);
  documenti.set(id, { tipo: 'file', percorso, t: ora(), ...(scope && (!prima || prima.scope) ? { scope } : {}) });
  programma();
  return id;
}

// Un PDF del web letto in chat senza aprirlo: il suo collegamento lo scarica, al punto chiesto (tabs/apertura.js).
function registraWeb(url, nome, scope = '') {
  carica();
  const gia = delWeb(url, scope);
  if (gia.length) return gia[0][0];
  const id = sha(`web\n${scope}\n${senza(url)}`).slice(0, 16);
  documenti.set(id, { tipo: 'web', url, nome: String(nome || '').slice(0, 200), copia: `${id}.pdf`, t: ora(), scope, stato: 'pronto' });
  programma();
  return id;
}

// I documenti di un indirizzo web, dal più recente.
const delWeb = (url, scope) => [...documenti].filter(([, d]) => d.tipo === 'web' && (d.scope || '') === scope && senza(d.url) === senza(url))
  .sort((a, b) => b[1].t - a[1].t);

// La copia ancora buona di un PDF del web, per tornarci con Indietro senza riscaricarlo.
function copiaDi(url, scope = '') {
  if (!attivo || !/^https?:/i.test(String(url || ''))) return url;
  carica();
  const buono = delWeb(url, scope).find(([, d]) => d.stato === 'pronto' && copiaPresente(d));
  return buono ? indirizzoDi(buono[0], coda(url)) : url;
}

// ── un documento chiesto col suo indirizzo del lettore («p. 12» in chat) ──
// Dove si apre: { url, lettore } con la pagina del lettore se il file c'è; se la copia di un PDF del web non c'è più, il
// sito da cui riscaricarlo e `punto`, che resta a Filo: la frase la scrive un modello e può contenere un dato
// dell'utente, quindi all'indirizzo del sito non si attacca mai. null se il documento non è noto.
function daAprire(url) {
  const scritto = SCRITTO_QUI.exec(String(url || ''));
  if (scritto) url = indirizzoDi(scritto[1]);
  const id = idDellIndirizzo(url);
  const suo = id ? originale(url) : null;
  if (!suo) return null;
  if (pronto(id)) return { url: suo, lettore: url, punto: null };
  const altra = copiaDi(suo, documenti.get(id).scope || '');
  if (altra !== suo) return { url: suo, lettore: altra.replace(/#.*$/, '') + coda(url), punto: null };
  return { url: suo, lettore: '', punto: { id, url: suo, coda: coda(url) } };
}

// La scheda mostra, o sta per mostrare, il documento con questo id: anche una sua copia scesa un'altra volta.
function mostra(tab, id) {
  const suo = documenti.get(id);
  const qui = [idDellaScheda(tab), tab._puntoPdf && tab._puntoPdf.id].filter(Boolean);
  return qui.some((x) => {
    const d = documenti.get(x);
    return x === id || !!(suo && d && suo.tipo === 'web' && d.tipo === 'web' && (suo.scope || '') === (d.scope || '') && senza(suo.url) === senza(d.url));
  });
}

// ── i PDF del web: la risposta di una scheda diventa uno scaricamento, che finisce qui invece che fra i Download ──
// Una richiesta sola: valgono i cookie, i moduli inviati e i link che si aprono una volta.
const attese = new Map();
const chiaveAttesa = (wcId, url) => `${wcId}\n${senza(url)}`;

function valoreDi(intestazioni, nome) {
  for (const [k, v] of Object.entries(intestazioni || {})) if (k.toLowerCase() === nome) return String(Array.isArray(v) ? v[0] : v);
  return '';
}

function rispostaDaPrendere(d) {
  // Un «non trovato» o un «vietato» può portare un PDF che lo spiega: si legge come gli altri.
  const errore = d.statusCode >= 400 && d.statusCode < 600;
  if (!attivo || d.resourceType !== 'mainFrame' || !(d.statusCode === 200 || errore) || !/^https?:/i.test(d.url)) return {};
  if (!/^application\/(?:x-)?pdf\b/i.test(valoreDi(d.responseHeaders, 'content-type').trim())) return {};
  // «Allegato»: il sito lo dà da scaricare, e scende nei Download come sempre.
  if (/^\s*attachment\b/i.test(valoreDi(d.responseHeaders, 'content-disposition'))) return {};
  const wc = d.webContents || require('electron').webContents.fromId(d.webContentsId);
  // Anche la pagina costruita prima del clic (#1986): diventata un file si butta, e il clic porta al lettore.
  if (!wc || !(wc._filoInGiudizio || schede().some((s) => s.tab.view && s.tab.view.webContents === wc))) return {};
  attendi(wc, d.url, { inviato: String(d.method || 'GET').toUpperCase() !== 'GET' });
  const h = {};
  let nome = '';
  for (const [k, v] of Object.entries(d.responseHeaders || {})) {
    if (k.toLowerCase() === 'content-disposition') { nome = String(Array.isArray(v) ? v[0] : v); continue; }
    h[k] = v;
  }
  h['Content-Disposition'] = [/filename/i.test(nome) ? nome.replace(/^[^;]*/, 'attachment') : 'attachment'];
  // Con lo stato d'errore Chromium butta via il corpo di uno scaricamento.
  return errore ? { responseHeaders: h, statusLine: 'HTTP/1.1 200 OK' } : { responseHeaders: h };
}

// `inviato`: la risposta a un modulo, che chiedendo di nuovo l'indirizzo non torna. `dove`: la stessa scheda (''), una
// nuova che apre Filo ('aParte'), o quella che la pagina sta aprendo ('aperta').
function attendi(wc, url, { inviato = false, dove = '' } = {}) {
  for (const [k, v] of attese) if (ora() - v.t > CATTURA_MS) attese.delete(k);
  attese.set(chiaveAttesa(wc.id, url), { t: ora(), inviato, dove });
}

// Un PDF che la pagina ha creato da sé (blob:, o scritto nell'indirizzo) non passa dalla rete. La pagina può liberarlo
// subito dopo averlo aperto: si prende quando parte, da ogni strada, e se non era un PDF si lascia.
const eCreato = (url) => /^(?:blob:https?:|data:application\/pdf[;,])/i.test(String(url || ''));
function prendiCreato(wc, url, dove = '') {
  if (!attivo || !eCreato(url) || wc.isDestroyed()) return;
  if (dove !== 'aParte') presi.set(url, '');
  attendi(wc, url, { inviato: true, dove });
  wc.downloadURL(url);
}
// Presi ma non ancora nel lettore: indirizzo → id, '' mentre scende. Chi arriva secondo, il PDF o la sua scheda, fa il
// cambio; una scheda arrivata da un'altra strada («Apri» su un popup fermato) lo prende da sé.
const presi = new Map();
function arrivata(tab, url) {
  if (!eCreato(url)) return;
  if (!presi.has(url)) { prendiCreato(tab.view.webContents, url); return; }
  const id = presi.get(url);
  const s = id && schede().find((x) => x.tab === tab);
  if (!s) return;
  presi.delete(url);
  s.tm._recreateView(tab, url, { lettore: indirizzoDi(id) });
}

// ── un PDF che resta nel visore del browser: dentro una pagina, o col lettore spento ──
const eVisore = (frame) => { try { return /^chrome-extension:\/\/mhjfbmdgcfjbbpaeojofohoefgiehjai\//i.test(frame.url); } catch (_) { return false; } };
// L'indirizzo del PDF che un riquadro del visore mostra dentro una pagina, se il lettore lo può aprire; o ''. Il tasto
// destro arriva dal foglio o dalla barra, e dopo il primo clic anche dal riquadro che contiene il visore.
function incorniciato(frame) {
  if (!attivo || !frame) return '';
  try {
    const visore = [frame, frame.parent, ...frame.frames].find((f) => f && eVisore(f));
    const chi = visore && visore.parent;
    return chi && chi.parent && (eCreato(chi.url) || /^(?:https?|file):/i.test(chi.url)) ? chi.url : '';
  } catch (_) { return ''; }
}
function nonPiuLi(win) {
  try { win.webContents.send('shell:toast', { text: 'Il sito ha già tolto questo PDF e non posso aprirlo a parte: scaricalo dal suo riquadro', opts: { durationSec: 10, unica: 'pdf-tolto', tipo: 'indirizzo_fermato'} }); } catch (_) {}
}
function apriIncorniciato(tm, tab, url) {
  const wc = tab.view.webContents;
  if (eCreato(url)) { prendiCreato(wc, url, 'aParte'); return; }
  if (/^file:/i.test(url)) { if (tm.apriFileDallaScheda(tab.id, url) === null) tm._avvisaFermato(tab, url); return; }
  tm.apriDaCollegamento(url, { daScheda: tab, fromUrl: wc.getURL(), gesto: true });
}

function segui(ses) {
  require('./intestazioniRisposta').aggiungi(ses, 'lettorePdf', rispostaDaPrendere);
}

// Un documento già noto e rimasto senza copia riprende il suo id: i collegamenti che la chat ha già scritto portano lì.
// Uno che una scheda mostra, o la cui copia c'è ancora, resta com'è: la versione nuova è un documento a parte.
function idPerLaCopia(url, scope, punto) {
  const noti = [punto && punto.id, ...delWeb(url, scope).map(([id]) => id)].filter((id) => documenti.has(id));
  return noti.find((id) => !documenti.get(id)._ferma && !inUso(id) && !copiaPresente(documenti.get(id))) || crypto.randomBytes(8).toString('hex');
}

// Il punto chiesto vale per il viaggio verso il suo documento: se la scheda va altrove, o il sito al posto del PDF ha dato
// una pagina (`arrivata`), non resta addosso alla scheda.
function lasciaPunto(tab, url, { arrivata = false } = {}) {
  if (!tab._puntoPdf || !/^(?:https?|file):/i.test(String(url || ''))) return;
  const intero = (u) => { try { return senza(new URL(u).href); } catch (_) { return senza(u); } };
  if (arrivata || intero(url) !== intero(tab._puntoPdf.url)) tab._puntoPdf = null;
}

// Vero se lo scaricamento è un PDF da leggere: lo tiene il lettore, e la scheda che l'ha chiesto ci passa subito.
function prendi(item, wc, scope = '') {
  const k = wc ? chiaveAttesa(wc.id, item.getURL()) : '';
  const attesa = k && attese.get(k);
  if (!attesa) return false;
  attese.delete(k);
  const s = schede().find((x) => x.tab.view && x.tab.view.webContents === wc);
  if (!s) return false;
  const url = item.getURL();
  if (eCreato(url) && !/^application\/(?:x-)?pdf\b/i.test(item.getMimeType())) {
    presi.delete(url);
    item.cancel();
    // Un indirizzo già liberato arriva così, senza tipo: chi ha premuto «Apri nel lettore» deve saperlo.
    if (attesa.dove === 'aParte') nonPiuLi(s.win);
    return true;
  }
  carica();
  const punto = s.tab._puntoPdf || null;
  s.tab._puntoPdf = null;
  const id = idPerLaCopia(url, scope, punto);
  const D = require('./downloads');
  const suo = /^data:/i.test(url) ? `data:application/pdf,${id}` : url;
  const d = { tipo: 'web', url: suo, nome: D.safeName((!eCreato(url) && item.getFilename()) || SENZA_NOME), copia: `${id}.pdf`, ...(attesa.inviato ? { inviato: true } : {}), t: ora(), scope, stato: 'scende', ricevuti: 0, totale: item.getTotalBytes() || 0 };
  fs.mkdirSync(cartellaWeb(), { recursive: true });
  item.setSavePath(path.join(cartellaWeb(), d.copia));
  documenti.set(id, d);
  d._ferma = () => { try { item.cancel(); } catch (_) {} };
  let ultimo = 0;
  item.on('updated', (_e, stato) => {
    d.ricevuti = item.getReceivedBytes();
    d.totale = item.getTotalBytes() || d.totale;
    // Una connessione caduta non riparte da sé: la pagina lo dice e offre «Riprova».
    if (stato === 'interrupted') { d.stato = 'fallito'; d._ferma(); annuncia(id); return; }
    if (ora() - ultimo > 120) { ultimo = ora(); annuncia(id); }
  });
  item.once('done', (_e, stato) => {
    d.ricevuti = item.getReceivedBytes();
    d.stato = stato === 'completed' ? 'pronto' : 'fallito';
    delete d._ferma;
    annuncia(id);
    if (d.stato === 'pronto') programma();
    // Un PDF creato dalla pagina vive con lei: la vista si cambia quando è sceso, e se non scende resta quella che c'è.
    if (!eCreato(url)) return;
    if (d.stato === 'pronto') { mostralo(); return; }
    documenti.delete(id);
    presi.delete(url);
    if (attesa.dove === 'aParte') nonPiuLi(s.win);
  });
  const mostralo = () => {
    // Una scheda in giudizio (#3254) passa al lettore quando compare; se era pubblicità il documento se ne va con lei.
    if (wc._filoInGiudizio) {
      wc._filoInGiudizio.aspetta(() => setImmediate(mostralo), () => { if (d._ferma) d._ferma(); documenti.delete(id); });
      return;
    }
    if (attesa.dove === 'aperta') {
      presi.set(url, id);
      const gia = schede().find(({ tab }) => { try { return tab.view.webContents.getURL() === url; } catch (_) { return false; } });
      if (gia) arrivata(gia.tab, url);
      return;
    }
    if (attesa.dove !== 'aParte') presi.delete(url);
    if (!s.tm.tabs.includes(s.tab) || !s.tab.view || s.tab.view.webContents !== wc) return;
    if (attesa.dove === 'aParte') {
      s.tm.openTab(indirizzoDi(id), { activate: true, allowDuplicate: true, openedByLink: true, dopoDi: s.tab.id, origine: { tipo: 'filo', gesto: true } });
      return;
    }
    // Una vista nata per questo indirizzo non ha ancora mostrato niente, e una che mostra un PDF creato dalla pagina è già
    // al suo posto: il lettore lo prende nella cronologia.
    const nata = (eCreato(url) && wc.getURL() === url) || !s.tab._everNavigated || !!(s.tab._vistaNuova && s.tab._vistaNuova.wc === wc);
    s.tm._recreateView(s.tab, url, { nuova: !nata, lettore: indirizzoDi(id, punto ? punto.coda : coda(s.tab._verso)) });
  };
  // Dopo questo giro: la vista che ha chiesto il file sta ancora chiudendo la sua navigazione.
  if (!eCreato(url)) setImmediate(mostralo);
  return true;
}

function annuncia(id) {
  const d = documenti.get(id);
  if (d) alLettore(id, { tipo: 'stato', stato: d.stato, ricevuti: d.ricevuti, totale: d.totale });
}

function alLettore(id, dati) {
  const MSG = globalThis.SN_MSG.MSG;
  for (const { tab } of schede()) {
    if (idDellaScheda(tab) !== id) continue;
    try { tab.view.webContents.send('filo:broadcast', { type: MSG.PDF_AVVISO, d: id, ...dati }); } catch (_) {}
  }
}

// Il lettore già aperto su questo documento va al punto dell'indirizzo («#p=12&t=…»), senza ricaricarsi; se il documento
// sta ancora scendendo ci arriva quando si apre.
function vai(tab, url) {
  const h = coda(url);
  if (!h) return;
  if (tab._puntoPdf) { tab._puntoPdf.coda = h; return; }
  const id = idDellaScheda(tab);
  if (!id) return;
  try { tab.view.webContents.send('filo:broadcast', { type: globalThis.SN_MSG.MSG.PDF_AVVISO, d: id, tipo: 'vai', dove: h }); } catch (_) {}
}

// ── ciò che chiede la pagina ──
function percorsoLetto(id) {
  carica();
  const d = documenti.get(String(id || ''));
  if (!d) return '';
  return d.tipo === 'file' ? d.percorso : path.join(cartellaWeb(), d.copia);
}

function nomeDi(id) {
  const d = documenti.get(String(id || ''));
  return d ? (d.tipo === 'file' ? path.basename(d.percorso) : d.nome) : '';
}

// Il documento si può mostrare adesso? La copia di un PDF del web può essere stata tolta.
function pronto(id) {
  const d = documenti.get(id);
  return !!d && (d.tipo === 'file' || (d.stato || 'pronto') !== 'pronto' || fs.existsSync(percorsoLetto(id)));
}

async function improntaDi(percorso) {
  const st = await fs.promises.stat(percorso);
  const k = `${percorso}\n${st.size}\n${st.mtimeMs}`;
  if (impronte.has(k)) return impronte.get(k);
  const h = crypto.createHash('sha256');
  if (st.size <= IMPRONTA_INTERA) for await (const b of fs.createReadStream(percorso, { highWaterMark: PEZZO })) h.update(b);
  else {
    h.update(`a pezzi ${st.size}`);
    const fh = await fs.promises.open(percorso, 'r');
    try {
      for (const f of [0, 1 / 3, 2 / 3, 1]) {
        const b = Buffer.alloc(PEZZO);
        await fh.read(b, 0, PEZZO, Math.floor((st.size - PEZZO) * f));
        h.update(b);
      }
    } finally { await fh.close(); }
  }
  const v = h.digest('hex').slice(0, 32);
  if (impronte.size > 500) impronte.clear();
  impronte.set(k, v);
  return v;
}

// Un sito può chiedere un indirizzo filo:// e leggerne la risposta: il documento va solo a chi porta questa chiave, che
// `apri` dà alle sole pagine del lettore.
const chiave = crypto.randomBytes(16).toString('hex');

// { ok, nome, url, locale, stato, ricevuti, totale, byte, impronta, chiave, vista } o { ok: false, motivo }.
async function apri(id) {
  carica();
  const d = documenti.get(String(id || ''));
  if (!d) return { ok: false, motivo: 'ignoto' };
  const comune = { ok: true, nome: d.tipo === 'file' ? path.basename(d.percorso) : d.nome, url: originaleDi(d), locale: d.tipo === 'file', stato: d.stato || 'pronto', ricevuti: d.ricevuti || 0, totale: d.totale || 0 };
  if (comune.stato !== 'pronto') return comune;
  const p = percorsoLetto(id);
  try {
    const st = await fs.promises.stat(p);
    if (!st.isFile()) return { ...comune, ok: false, motivo: 'assente' };
    const impronta = await improntaDi(p);
    d.t = ora();
    programma();
    return { ...comune, byte: st.size, impronta, chiave, vista: (riprendi && viste.get(impronta)) || null };
  } catch (e) {
    const manca = e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');
    return { ...comune, ok: false, motivo: !manca ? 'illeggibile' : d.inviato ? 'perso' : 'assente' };
  }
}

// Un PDF creato dalla pagina non ha un nome: vale il titolo scritto nel documento, che legge solo la sua pagina.
function intitola(id, titolo) {
  const d = documenti.get(id);
  const t = typeof titolo === 'string' ? titolo.trim().slice(0, 150) : '';
  if (d && t && d.nome === SENZA_NOME && eCreato(d.url)) {
    d.nome = require('./downloads').safeName(eNome(t) ? t : `${t}.pdf`);
    programma();
  }
  return nomeDi(id);
}

const numero = (v, min, max) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : min);

function ricorda(impronta, v) {
  if (!/^[0-9a-f]{32}$/.test(String(impronta || '')) || !v || typeof v !== 'object') return false;
  carica();
  viste.set(impronta, {
    p: Math.round(numero(v.p, 1, 1e6)), y: numero(v.y, -1, 1), x: numero(v.x, 0, 1), zoom: numero(v.zoom, 0, 20), giro: [0, 90, 180, 270].includes(v.giro) ? v.giro : 0,
    due: v.due === true, file: v.file === true, t: ora(),
  });
  programma();
  return true;
}

// Il documento coi Range: pdf.js ne chiede solo i pezzi che servono alla pagina davanti.
async function risposta(request, id) {
  if (new URL(request.url).searchParams.get('k') !== chiave) return new Response('', { status: 403 });
  const p = percorsoLetto(id);
  const d = documenti.get(String(id || ''));
  if (!p || (d.stato && d.stato !== 'pronto')) return new Response('', { status: 404 });
  return require('./rispostaAPezzi').aPezzi(request, p, 'application/pdf');
}

function configureFromSettings(s) {
  const c = (s && s.lettorePdf) || {};
  attivo = c.attivo !== false;
  riprendi = c.riprendi !== false;
}

// Una finestra in incognito chiusa: le sue copie se ne vanno con lei.
function dimenticaScope(scope) {
  if (!scope) return;
  for (const [id, d] of [...documenti]) {
    if ((d.scope || '') !== scope) continue;
    if (d._ferma) d._ferma();
    documenti.delete(id);
    if (d.copia) fs.rm(path.join(cartellaWeb(), d.copia), { force: true }, () => {});
  }
}

// I documenti chiusi che `quali` sceglie escono dall'elenco, quelli del web con la loro copia. Uno aperto resta.
function dimentica(quali) {
  carica();
  for (const [id, d] of [...documenti]) {
    if (d.scope || d._ferma || inUso(id) || !quali(d)) continue;
    documenti.delete(id);
    if (d.copia) try { fs.rmSync(path.join(cartellaWeb(), d.copia), { force: true }); } catch (_) {}
  }
  programma();
}
// «Svuota la cache» toglie ciò che si può riscaricare: le copie dei PDF del web.
const dimenticaWeb = () => dimentica((d) => d.tipo === 'web');
// La cronologia cancellata toglie anche da dove venivano, i percorsi dei file del computer compresi: tutta, o le pagine
// tolte (`urls`). Dov'era arrivato chi legge resta: è legato al contenuto del documento, senza nome né percorso.
const dimenticaTutti = () => dimentica(() => true);
function dimenticaIndirizzi(urls) {
  const andati = new Set((urls || []).map(senza));
  dimentica((d) => { try { return andati.has(senza(originaleDi(d))); } catch (_) { return false; } });
}

// Un PDF aperto dai Download: in una delle finestre di chi l'ha scaricato. `null` se qui non si apre.
function apriScaricato(percorso, finestre) {
  const win = attivo && eNome(percorso) && finestre.find((w) => w._filoTabs);
  return win ? Fdc().apriDaUnClic(win, Fdc().indirizzoDi(percorso)) : null;
}

module.exports = {
  apriScaricato, pronto, nomeDi, daCaricare, copiaDi, daAprire, mostra, originale, idDellIndirizzo, idDellaScheda, nonDiFilo, eSito, sitoDelPdf, indirizzoDi, registraFile, registraWeb,
  segui, prendi, prendiCreato, arrivata, eVisore, incorniciato, apriIncorniciato, intitola, daRiscaricare, lasciaPunto, vai, apri, ricorda, risposta, percorsoLetto, configureFromSettings, dimenticaScope, dimenticaWeb, dimenticaTutti, dimenticaIndirizzi, rispostaDaPrendere, improntaDi, scrivi, attivo: () => attivo,
  documento: (id) => { carica(); return documenti.get(String(id || '')) || null; },
};
