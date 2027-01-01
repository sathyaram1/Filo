// Gestore degli scaricamenti "nativi" della navigazione (#410.1).
//
// Cosa intercetta: i download che partono cliccando un link a un file (PDF,
// ZIP, allegato) o quando un server risponde con Content-Disposition:attachment.
// Electron emette `will-download` sulla sessione che ha originato la richiesta:
// qui ascoltiamo la sessione di navigazione predefinita e quelle per-scheda
// (privacy, proxy, incognito) e SEGUIAMO ogni download —
// nome, dimensione, byte ricevuti, stato — così le superfici di Filo possono
// mostrarne l'avanzamento fedele invece di lasciarlo "al buio".
//
// Intercetta il download che il browser fa partire da solo. "Salva
// immagine/video come…" (handlers/misc.js) NON passa di qui — deve scaricare i
// byte a mano per presentare il Referer della pagina — ma dal #436 si iscrive
// allo STESSO registro via beginManual(): per l'utente i due cammini sono la
// stessa cosa, quindi devono avere la stessa barra, lo stesso pannello, la
// stessa cronologia e la stessa domanda sui programmi (#1311).
//
// Filosofia: "l'attrito è negativo" + "non salvare mai [a mano]". Per questo NON
// apriamo un dialogo "Salva come" a ogni file: salviamo direttamente nella
// cartella Download di sistema (risolvendo le collisioni di nome con un suffisso
// " (2)", " (3)"…) e mostriamo il file a fine scaricamento con "Apri file" /
// "Apri cartella". L'utente non deve decidere dove mettere ogni cosa.
//
// Persistenza: la cronologia (nome, dimensione, stato, data, percorso) vive in
// chrome.storage.local sotto STORAGE_KEYS.DOWNLOADS e sopravvive al riavvio: la
// pagina elenco (#410.3) la leggerà da lì. Schema di una voce (`publicRecord`):
//   { id, filename, url, mime, totalBytes, receivedBytes, state, savePath,
//     startedAt, endedAt, paused, canResume, canPause, velocita, restano }
//   state ∈ 'progressing' | 'paused' | 'completed' | 'interrupted' | 'cancelled'
//
// Incognito (#588.2): stesso controllo, ma la voce ha l'ambito della sua
// finestra (`_scope`): non va su disco, la vede solo quella finestra e sparisce
// quando si chiude. Il file scaricato resta nella cartella, come in ogni browser.

const path = require('node:path');
const fs = require('node:fs');
const { spingiAllaScheda } = require('./impostazioniPerOrigine');
const { vistePerAnnunci } = require('../tabs/riservaNuovaScheda');
const { stessoPercorso } = require('./stessoPercorso');
const { safeName, shortName } = require('./nomiScaricamento');
const { fileExists, forgetExists, isMissing } = require('./presenzaFile');
const { marcaOrigine, testoZoneIdentifier, valoreQuarantena } = require('./marcaOrigine');
const schedaDellaPagina = require('../schedaDellaPagina');
const { rimandiDi, chiestoPer, daFermare, fermatoPrima, rispondiAllaChat } = require('./scaricaPerLaChat');

// Tetto della cronologia: 200 è ampio per l'uso reale e non gonfia storage.json.
const HISTORY_LIMIT = 200;

// Stati non terminali: se li ritroviamo all'avvio (record salvato mentre un
// download era in corso, poi l'app si è chiusa) il DownloadItem non esiste più,
// quindi la voce va normalizzata a 'interrupted'.
const { nonFinito } = require('../../shared/azioniScaricamento');
const PrimoClic = require('./primoClicDelFile');

// #588 — un file che il sistema ESEGUE non entra nella cartella Download senza
// una risposta: scende in una cartella riservata (`quarantena` dentro i dati
// dell'app), e da lì si sposta solo se l'utente dice di sì. Stato 'pending'.
// La lista delle estensioni e le frasi stanno in src/shared/eseguibili.js.
function ESE() { return globalThis.SN_ESEGUIBILI; }

// Config letta dalle impostazioni (security.downloads). Il default CHIEDE:
// finché le impostazioni non sono arrivate, un programma si ferma comunque.
let chiediEseguibili = true;
let sitiFidati = [];
// #950 — un nome sensato da solo agli scaricamenti che arrivano con un nome che non dice niente. Spento di
// serie: il contenuto del file va a un modello senza che l'utente l'abbia chiesto per quel file.
let nomeDaSolo = false;
// Riacceso l'interruttore, l'avviso «senza modello» torna a dirsi (senzaNome).
let avvisatoSenzaNome = false;

function configureFromSettings(settings) {
  const d = (settings && settings.security && settings.security.downloads) || {};
  chiediEseguibili = d.confirmExecutables !== false;
  sitiFidati = Array.isArray(d.trustedSites) ? d.trustedSites.slice() : [];
  const prima = nomeDaSolo;
  nomeDaSolo = !!(settings && settings.nomiSensati && settings.nomiSensati.scaricamenti === true);
  if (nomeDaSolo && !prima) avvisatoSenzaNome = false;
}

// Un programma da un sito che l'utente ha dichiarato fidato scende come un PDF.
// La fiducia vale solo per un sito CERTO: un file che può venire da un
// riquadro di altri non prende quella della pagina che lo ospita (#588).
// Dopo un rimando valgono il sito cliccato E quello che ha servito i byte,
// che il browser garantisce: fidarsi di chi serve il file non presta fiducia a nessuno (#588.3).
function chiedeConferma(sito, incerto, servito) {
  if (!chiediEseguibili) return false;
  try { if (servito && ESE().fidato(servito, sitiFidati)) return false; } catch (_) {}
  if (incerto) return true;
  try { return !ESE().fidato(sito, sitiFidati); } catch (_) { return true; }
}

// Da quale sito arriva il programma, deciso qui una volta per tutte le
// superfici. Regola unica: vale solo un'origine che il browser garantisce.
// L'indirizzo del file la porta quasi sempre; un `data:` o un `blob:null` no,
// e allora vale la pagina solo se TUTTI i suoi riquadri sono di quel sito: con
// un riquadro di altri (una pubblicità) il file può venire da lui, e il sito
// resta nominato ma incerto (#588).
function sitoDi(url, webContents) {
  const leggi = (x) => { try { return ESE().sito(x); } catch (_) { return ''; } };
  const dalFile = leggi(url);
  if (dalFile) return { sito: dalFile, incerto: false };
  let pagina = '';
  let incerto = true;
  try {
    if (webContents && !webContents.isDestroyed?.()) {
      pagina = leggi(webContents.getURL() || '');
      const riquadri = webContents.mainFrame ? webContents.mainFrame.framesInSubtree : [];
      incerto = !pagina || ESE().riquadriDiAltri(pagina, riquadri.map((f) => f.origin));
    }
  } catch (_) { incerto = true; }
  return { sito: pagina, incerto };
}

// Fonte di verità in memoria: scaricamenti in corso più la cronologia caricata da storage.
const records = new Map();
// I DownloadItem di Electron non sono serializzabili: non finiscono mai nello storage.
const liveItems = new Map();
// Scaricamenti a mano: niente DownloadItem, i byte li muove handlers/misc.js (beginManual).
const liveManual = new Map();
// Sessioni già agganciate (evita doppioni se una session torna più volte).
const attached = new WeakSet();
// Cresce a ogni cambio che le superfici vedono: una lista di risposta più vecchia di un evento già arrivato non lo
// riscrive (#2307, src/shared/elencoScaricamenti.js).
let revisione = 0;
function elenco(scope = '') { return { items: listRecords(scope), rev: revisione }; }

// Ambito di chi guarda: '' per le finestre normali, la partizione per una
// finestra incognito. Una voce si vede e si comanda solo dal suo ambito.
function scopeOfWindow(win) {
  if (!win || !win._filoIncognito) return '';
  return String((win._filoTabs && win._filoTabs.partition) || 'incognito');
}
const scopeOf = (rec) => (rec && rec._scope) || '';
function recordIn(id, scope) {
  const rec = records.get(id);
  return rec && scopeOf(rec) === String(scope || '') ? rec : null;
}
function windowsOf(scope) {
  try {
    return electron().BrowserWindow.getAllWindows()
      .filter((w) => w && !w.isDestroyed?.() && scopeOfWindow(w) === String(scope || ''));
  } catch (_) { return []; }
}
const nelLettore = (rec, opz) => require('./fileDelComputer').apriNelLettore(rec.savePath, finestraDi(null, rec), opz).catch(() => false);

let loaded = false;

function electron() {
  return require('electron');
}

function uuid() {
  try { return require('node:crypto').randomUUID(); }
  catch (_) { return Date.now().toString(36) + Math.random().toString(36).slice(2); }
}

function storageKey() {
  return (globalThis.SN_CONST && globalThis.SN_CONST.STORAGE_KEYS.DOWNLOADS) || 'downloads';
}

// HostUrl è chi ha servito i byte (dopo i rimandi), ReferrerUrl la pagina da cui è partito lo scaricamento.
function marcaDi(rec) {
  if (!rec || !rec.savePath) return Promise.resolve(false);
  return marcaOrigine(rec.savePath, { hostUrl: rec._servito || rec.url, referrerUrl: rec._pagina, incognito: !!scopeOf(rec) });
}

function paginaDi(webContents) {
  try { return webContents && !webContents.isDestroyed?.() ? String(webContents.getURL() || '') : ''; } catch (_) { return ''; }
}

// Il paese da cui esce la sessione che scarica, o quello della voce rifatta: va su disco, e dopo un riavvio è l'unica
// cosa che fa uscire «Riprova» di nuovo da lì (#2301.1).
const paeseValido = (p) => require('./proxyTab').paeseDi(p);
function paeseDaRicordare(ses, origine = null) {
  const p = require('./proxyTab').paeseDellaSessione(ses) || paeseValido(origine && origine.paese);
  return p ? { paese: p } : {};
}

// La pagina il cui link o window.open ha aperto la scheda che scarica: un estratto conto servito da un altro dominio in
// una scheda nuova viene dalla banca (#1823). Si legge prima che la scheda-ponte si chiuda.
function apertaDa(webContents) {
  try {
    if (!webContents || webContents.isDestroyed?.()) return '';
    const sua = schedaDellaPagina.trova(webContents, electron().BrowserWindow.getAllWindows());
    if (!sua) return '';
    const o = sua.tab._sbOrigine;
    return o && o.tipo === 'link' && typeof o.da === 'string' ? o.da : String(sua.tab._sbApertaDa || '');
  } catch (_) {}
  return '';
}

// Cartella Download di sistema (ripiego: home). Nei test un hook d'ambiente la porta sotto
// lo userData isolato, così uno spec fa un download vero senza il dialogo nativo.
function downloadsDir() {
  const test = require('../variabiliDiProva').variabileDiProva('FILO_DOWNLOAD_DIR');
  if (test) { try { fs.mkdirSync(test, { recursive: true }); } catch (_) {} return test; }
  try { return electron().app.getPath('downloads'); } catch (_) {}
  try { return electron().app.getPath('home'); } catch (_) { return process.cwd(); }
}

// Il percorso di uno scaricamento ancora vivo è preso anche se sul disco non c'è ancora: tre copie dello stesso file
// avviate insieme si scrivevano una sull'altra e ne restava una (#440).
// Si chiede al DownloadItem e non alla voce: quella di un incognito chiuso sparisce mentre il file scende ancora.
function percorsoPreso(p) {
  for (const item of liveItems.values()) {
    let preso = '';
    try { preso = item.getSavePath(); } catch (_) {}
    if (preso && stessoPercorso(preso, p)) return true;
  }
  return false;
}

// Non si sovrascrive in silenzio uno scaricamento omonimo: «file.pdf» → «file (2).pdf».
function uniquePath(dir, filename) {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  let candidate = path.join(dir, filename);
  let n = 2;
  while (fs.existsSync(candidate) || percorsoPreso(candidate)) {
    candidate = path.join(dir, `${base} (${n})${ext}`);
    n++;
  }
  return candidate;
}

// Cartella di quarantena: dentro i dati dell'app, MAI dentro Download. Un
// programma in attesa di risposta sta qui, dove nessun gestore file lo mostra e
// nessun doppio clic lo trova.
function percorsoQuarantena() {
  let base = '';
  try { base = electron().app.getPath('userData'); } catch (_) { base = downloadsDir(); }
  return path.join(base, 'quarantena');
}
function quarantineDir() {
  const dir = percorsoQuarantena();
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  return dir;
}

// Sposta il file approvato dalla quarantena alla cartella Download. La rinomina
// fallisce fra volumi diversi (userData e Download possono stare su dischi
// diversi): in quel caso si copia e si cancella. Ritorna false se non ce l'ha
// fatta — chi chiama lo DICE, non finge che il file sia arrivato.
function spostaFile(src, dst) {
  try { fs.renameSync(src, dst); return true; } catch (_) {}
  try { fs.copyFileSync(src, dst); } catch (_) { return false; }
  try { fs.unlinkSync(src); } catch (_) { /* copiato: il doppione in quarantena non è un guasto */ }
  return true;
}

// Il file in quarantena non serve più (rifiutato, rimosso, o app riavviata).
// Solo dentro la quarantena: un percorso letto dal disco può venire da un backup, e non si cancella niente fuori.
function rimuoviQuarantena(rec) {
  const p = rec && rec._quarantena && rec.savePath;
  if (!p) return;
  if (require('./dentroCartella').dentro(percorsoQuarantena(), p, { stretto: true })) { try { fs.unlinkSync(p); } catch (_) {} }
  forgetExists(p);
  rec._quarantena = false;
}

// La sola forma che esce verso la shell e lo storage (niente riferimenti nativi).
function publicRecord(r) {
  return {
    id: r.id,
    filename: r.filename,
    url: r.url,
    mime: r.mime || '',
    totalBytes: r.totalBytes || 0,
    receivedBytes: r.receivedBytes || 0,
    state: r.state,
    // Finché il file è in quarantena il percorso NON esce: è una cartella
    // interna di Filo, e mostrarla (o lasciarla copiare) inviterebbe ad andarci.
    savePath: r.state === 'pending' ? '' : (r.savePath || ''),
    startedAt: r.startedAt || null,
    endedAt: r.endedAt || null,
    paused: !!r.paused,
    canResume: !!r.canResume,
    // Gli scaricamenti a mano non si mettono in pausa: la richiesta http resterebbe appesa e
    // il server la chiuderebbe. Il pannello nasconde il pulsante invece di offrirlo inerte.
    canPause: r.canPause !== false,
    // Il file non è più al suo posto: le superfici lo attenuano e tolgono «Apri file».
    missing: isMissing(r),
    // #588 — è un file che il sistema ESEGUE: le superfici lo marcano a vista e
    // "Apri file" chiede conferma. `site` è il sito da cui arriva, che è la
    // cosa da guardare prima di decidere.
    exe: !!r.exe,
    site: r.site || '',
    siteUncertain: !!r.siteUncertain,
    servedBy: r.servedBy || '',
    rev: r._rev || 0,
    // #950 — il nome con cui il file era arrivato, finché Filo l'ha cambiato: le superfici offrono di rimetterlo.
    nomeOriginale: r.nomeOriginale || '',
    // #1488 — `via` dice chi rifà lo scaricamento, `nota` cosa sta facendo o perché non è riuscito.
    via: r.via || '',
    nota: r.nota || '',
    ...(r.paese ? { paese: r.paese } : {}),
    ...(r.clip ? { clip: r.clip } : {}),
    // #2294 — aspetta perché il sito scarica più file senza un clic; `fermati`: quelli oltre il tetto, non scesi.
    ...(r._piuFile && r.state === 'pending' ? { chiede: 'piuFile', fermati: r._fermati || 0 } : {}),
    // #1287 — byte al secondo e secondi che restano, solo mentre scende (0 e null altrimenti).
    ...velocitaDi(r),
  };
}

function AV() { return globalThis.SN_SCARICAMENTI_AVANZAMENTO; }
function velocitaDi(r) {
  if (!r || r.state !== 'progressing' || !AV()) return { velocita: 0, restano: null };
  const v = AV().velocita(r._campioni, Date.now());
  return { velocita: Math.round(v), restano: AV().restano(r.receivedBytes, r.totalBytes, v) };
}
function campiona(r) {
  if (!r || !AV()) return;
  r._campioni = AV().campiona(r._campioni, Date.now(), r.receivedBytes);
}

// Ordina per inizio decrescente (più recente prima) — così la shell e la
// cronologia mostrano subito l'ultimo scaricamento.
function listRecords(scope = '') {
  return Array.from(records.values())
    .filter((r) => scopeOf(r) === String(scope || ''))
    .map(publicRecord)
    .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
}

// ─── persistenza ─────────────────────────────────────────────────────────
// Una voce letta dal disco, che può venire anche da un backup importato: niente di vivo sopravvive al riavvio.
function daDisco(raw) {
  const rec = { ...raw };
  // I campi col trattino basso sono stato vivo di questa sessione: dal disco non arrivano, da un backup non si prendono.
  for (const k of Object.keys(rec)) if (k.startsWith('_')) delete rec[k];
  const paese = paeseValido(rec.paese);
  if (paese) rec.paese = paese; else delete rec.paese;
  // Una conferma non sopravvive al riavvio: chi l'avrebbe data non è più
  // davanti a quell'avviso. Il programma resta fuori dalla cartella e la
  // voce dice che non è stato scaricato (#588).
  // La marca si ricalcola a ogni lettura perché l'elenco dei tipi cresce:
  // un .iso scaricato prima che ci entrasse si aprirebbe senza conferma
  // (#588.1). Solo in aggiunta: una marca già data non si toglie. Conta anche il
  // file su disco, che in una voce di un backup può chiamarsi altrimenti.
  if (rec.exe !== true) {
    try { rec.exe = ESE().eEseguibile(rec.filename) || (!!rec.savePath && ESE().eEseguibile(path.basename(String(rec.savePath)))); } catch (_) { rec.exe = false; }
    if (!rec.site) { try { rec.site = ESE().sito(rec.url); } catch (_) {} }
  }
  if (rec.state === 'pending') {
    rec._quarantena = true;
    rimuoviQuarantena(rec);
    rec.state = 'cancelled'; rec.savePath = ''; rec.paused = false; rec.canResume = false;
  } else if (nonFinito(rec)) {
    // Un download che risultava "in corso" alla chiusura non può più
    // proseguire: il suo DownloadItem è morto. Lo marchiamo interrotto.
    rec.state = 'interrupted'; rec.paused = false; rec.canResume = false; rec.nota = '';
  }
  return rec;
}

async function loadHistory() {
  if (loaded) return;
  loaded = true;
  try {
    const res = await chrome.storage.local.get(storageKey());
    const arr = res[storageKey()];
    for (const raw of Array.isArray(arr) ? arr : []) if (raw && raw.id) records.set(raw.id, daDisco(raw));
  } catch (_) { /* best-effort: senza cronologia si riparte da zero */ }
}

// L'elenco unito dall'importazione (#1256) entra da qui, non dal disco: questa mappa è la fonte di verità, e un
// salvataggio da qui avrebbe cancellato le voci del backup. Quelle di qui restano com'erano; oltre il tetto escono le
// più vecchie, come la conferma ha già detto.
function importa(lista) {
  if (!Array.isArray(lista)) return 0;
  let nuove = 0;
  for (const raw of lista) {
    if (!raw || !raw.id || records.has(raw.id)) continue;
    records.set(raw.id, daDisco(raw));
    nuove++;
  }
  const oltre = listRecords('').filter((r) => !nonFinito(r)).slice(HISTORY_LIMIT);
  for (const r of oltre) records.delete(r.id);
  if (nuove || oltre.length) { revisione++; persist(); notifyTabs(); }
  return nuove;
}

function persist() {
  try {
    // Le voci incognito non toccano mai il disco.
    const arr = listRecords('').slice(0, HISTORY_LIMIT).map(({ velocita, restano, rev, ...r }) => r);
    chrome.storage.local.set({ [storageKey()]: arr });
  } catch (_) { /* best-effort */ }
}

// ─── avanzamento sull'icona di Filo nella barra delle applicazioni ─────────
// Nella fila di tab non c'è un tasto dei download (#941): fuori dalla home l'avanzamento lo dice l'icona, come
// nei browser. Un programma in attesa di risposta non sta scaricando (#588); solo pause = barra ferma.
function avanzamentoBarra(voci) {
  let inCorso = 0; let inPausa = 0; let ricevuti = 0; let totali = 0;
  for (const r of voci) {
    if (!r || (r.state !== 'progressing' && r.state !== 'paused')) continue;
    if (r.state === 'progressing') inCorso++; else inPausa++;
    if (r.totalBytes > 0) { ricevuti += Math.min(r.receivedBytes || 0, r.totalBytes); totali += r.totalBytes; }
  }
  if (!inCorso && !inPausa) return { value: -1, mode: 'none' };
  const frazione = totali > 0 ? ricevuti / totali : null;
  if (!inCorso) return { value: frazione ?? 0, mode: 'paused' };
  if (frazione === null) return { value: 2, mode: 'indeterminate' };
  return { value: frazione, mode: 'normal' };
}

function aggiornaBarra(scope = '') {
  try {
    const voci = [];
    for (const r of records.values()) if (scopeOf(r) === scope) voci.push(r);
    const { value, mode } = avanzamentoBarra(voci);
    const firma = `${mode}:${value.toFixed(3)}`;
    for (const win of windowsOf(scope)) {
      if (!win._filoTabs || win._filoBarraDownload === firma) continue;
      try { win.setProgressBar(value, { mode }); win._filoBarraDownload = firma; } catch (_) {}
    }
  } catch (_) {}
}

// L'inizio e ogni esito diverso dal precedente (interrotto, poi ripreso e finito) entrano nel filo una volta (#1561).
function nelFilo(kind, rec, scope) {
  if (!rec) return;
  let quale = null;
  if (kind === 'start' && !rec._filoInizio) { rec._filoInizio = true; quale = rec; }
  else if ((kind === 'done' || kind === 'error') && rec._filoEsito !== rec.state) { rec._filoEsito = rec.state; quale = rec; }
  // Un nome nuovo a uno già entrato si riscrive col suo esito: nel filo vale l'ultima voce di ogni scaricamento (#1561.4).
  else if (kind === 'renamed') quale = rec;
  if (!quale) return;
  try { require('./accaduti').download(quale, { incognito: !!scope }); } catch (_) {}
}

// ─── broadcast verso la shell ───────────────────────────────────────────
function broadcast(kind, rec) {
  // Una voce tolta dall'elenco non torna nella barra con l'esito tardivo del
  // suo annullamento.
  if (kind !== 'removed' && rec && !records.has(rec.id)) { notifyTabs(); aggiornaBarra(scopeOf(rec)); return; }
  if (rec) rec._rev = ++revisione;
  const scope = scopeOf(rec);
  aggiornaBarra(scope);
  nelFilo(kind, rec, scope);
  try {
    const payload = { kind, item: publicRecord(rec) };
    // Solo le finestre di Filo: un popup di accesso è la pagina di un sito, e il
    // record porta il percorso su disco.
    for (const win of windowsOf(scope)) {
      if (!win._filoTabs) continue;
      try { win.webContents.send('shell:download', payload); } catch (_) {}
    }
  } catch (_) {}
  notifyTabs(scope);
}

// Segnale senza contenuto alla pagina filo://downloads, che rilegge la lista dal
// canale DOWNLOADS_LIST. Ai siti non arriva: passa dalla lista delle spinte.
function notifyTabs(scope = '') {
  try {
    const type = (globalThis.SN_MSG && globalThis.SN_MSG.MSG.DOWNLOADS_UPDATED) || 'downloads_updated';
    const msg = { type };
    for (const win of windowsOf(scope)) {
      for (const { wc, inVista } of vistePerAnnunci(win._filoTabs)) spingiAllaScheda(wc, msg, { inVista });
    }
  } catch (_) {}
}

// Lo scaricamento non riuscito è un errore visto (#1461): si conta il tipo, mai il nome del file.
function contaNonRiuscito(rec) {
  try { globalThis.SN_CONTATORI_MAIN && globalThis.SN_CONTATORI_MAIN.erroreVisto('avviso:download_failed', { incognito: !!scopeOf(rec) }); } catch (_) {}
}

// I contatori (#1469): come è finito, quanto pesava e quanto è durato, in fasce; dei programmi solo la classe.
// Mai il nome, l'estensione o il sito.
function contaNav(rec, scegli) {
  try {
    const N = globalThis.SN_CONTATORI && globalThis.SN_CONTATORI.NAV;
    const M = globalThis.SN_CONTATORI_MAIN;
    if (N && M) M.navigazione(scegli(N), { incognito: !!scopeOf(rec) });
  } catch (_) {}
}
function contaFine(rec) {
  const ms = Date.parse(rec.endedAt || '') - Date.parse(rec.startedAt || '');
  const byte = Math.max(Number(rec.totalBytes) || 0, Number(rec.receivedBytes) || 0);
  contaNav(rec, (N) => N.scaricamento(rec.state, byte, ms));
}
function contaProgramma(rec, evento) {
  let classe = 'programma';
  try { if (ESE().eImmagineDisco(rec.filename)) classe = 'immagine_disco'; } catch (_) {}
  contaNav(rec, (N) => N.programma(classe, evento));
}

// Un fallimento si dice con la strada per rimediare (#1287): «Riprova» rifà lo stesso indirizzo nella stessa voce.
function avvisaNonRiuscito(rec) {
  const riprova = /^https?:/i.test(String(rec.url || '')) ? [{ label: 'Riprova', riprovaDownloadId: rec.id }] : [];
  shellToast(`Scaricamento non riuscito: ${shortName(rec.filename)}${rec.nota ? `. ${rec.nota}` : ''}`, {
    ...chiaveAvviso(rec), ...cartaDi(rec), durationSec: 8, tipo: 'download_failed', indirizzo: rec.url, ...(riprova.length ? { actions: riprova } : {}),
  }, scopeOf(rec));
}

// #2390 — la carta della home che racconta lo stesso scaricamento: lì la home fa notare lei invece dell'avviso.
function cartaDi(rec) {
  if (!rec || !rec.id) return {};
  if (!globalThis.SN_CARTE_HOME) require('../../shared/carteHome.js');
  return { carta: globalThis.SN_CARTE_HOME.chiaveDownload(rec.id) };
}

function shellToast(text, opts, scope = '') {
  try {
    for (const win of windowsOf(scope)) {
      if (!win._filoTabs) continue;
      try { require('./avvisoFinestra').allaCornice(win.webContents, { text, opts }); } catch (_) {}
    }
  } catch (_) {}
}

// #412 — dopo aver preso in carico un download, avvisa il gestore schede della
// finestra che possiede la webContents che l'ha originato. Serve a chiudere una
// scheda rimasta VUOTA quando un link "Scarica" con target=_blank apre una nuova
// scheda che si trasforma subito in scaricamento (nessuna pagina si committa
// mai). Best-effort e non bloccante: se non c'è una scheda da chiudere è un no-op.
// `info` ({ url, chain, filename, exe }) serve al giudizio sul sito della scheda (tabs/tabSafebrowse.js).
function notifyDownloadStarted(webContents, info = null) {
  if (!webContents) return;
  try {
    const { BrowserWindow } = electron();
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win || win.isDestroyed?.()) continue;
      const tm = win._filoTabs;
      if (tm && typeof tm.handleDownloadStarted === 'function') {
        try { tm.handleDownloadStarted(webContents, info); } catch (_) {}
      }
    }
  } catch (_) {}
}

// #588 — la domanda «scaricarlo?» è la riga in attesa del pannello scaricamenti,
// che la barra apre sopra la pagina: un avviso della barra nell'area pagina
// resterebbe sotto la vista nativa, invisibile. Solo la finestra da cui parte.
function chiediNellaFinestra(webContents, rec) {
  contaProgramma(rec, 'domanda');
  try {
    const win = finestraDi(webContents, rec);
    if (win) win.webContents.send('shell:download', { kind: 'ask', item: publicRecord(rec) });
  } catch (_) {}
}

// #2294 — la domanda sul sito che scarica da solo sta nella sua cornice e vale per tutti i file in attesa del sito, anche
// quelli dei suoi altri sottodomini, e per quelli della stessa scheda, anche presi su altri siti prima di saltare qui;
// ritirata senza risposta, la riga resta da decidere nel pannello. Un no li toglie: non li aveva chiesti l'utente. Il
// tetto conta tutti i file in attesa, di qualunque sito: una pagina che salta fra mille siti non lo moltiplica.
const PIU_FILE_IN_ATTESA = 100;
function chiediPiuFile(webContents, rec, per = null) {
  const scope = scopeOf(rec);
  try {
    require('./permessiPagine').chiediScaricamenti(webContents, (si, _fonte, decisa) => {
      if (!decisa) return;
      for (const r of inAttesaPiuFile(scope, rec._piuFile, rec._piuFileScheda)) {
        if (si) confirmDownload(r.id, true, scope);
        else remove(r.id, scope);
      }
    }, per);
  } catch (_) {}
}
function inAttesaPiuFile(scope, origine, scheda) {
  const sito = (o) => { try { return require('./permessiPagine').sitoDegliScaricamenti(o); } catch (_) { return o; } };
  const suo = origine ? sito(origine) : null;
  return Array.from(records.values()).filter((r) => r.state === 'pending' && r._piuFile && scopeOf(r) === scope
    && (!origine || sito(r._piuFile) === suo || (scheda != null && r._piuFileScheda === scheda)));
}
// La scheda di Filo, non la vista: in Privacy un sito nuovo fa rinascere la vista, e i file presi prima restano suoi.
function schedaDiPagina(webContents) {
  try {
    if (!webContents || webContents.isDestroyed()) return null;
  } catch (_) { return null; }
  try {
    const sua = schedaDellaPagina.trova(webContents, electron().BrowserWindow.getAllWindows());
    if (sua) return `${sua.win.id}:${sua.tab.id}`;
  } catch (_) {}
  return webContents.id;
}
// Oltre il tetto il file non scende, e la riga più nuova lo dice: chi risponde sa quanti ne mancano.
function postoPerPiuFile(scope) {
  const attese = inAttesaPiuFile(scope);
  if (attese.length < PIU_FILE_IN_ATTESA) return true;
  const ultima = attese.reduce((a, b) => (String(b.startedAt) > String(a.startedAt) ? b : a));
  ultima._fermati = (ultima._fermati || 0) + 1;
  broadcast('progress', ultima);
  return false;
}
function gestoDi(item, webContents) {
  try { if (item.hasUserGesture() === true) return true; } catch (_) {}
  try { return require('./permessiPagine').gestoDellUtente(webContents); } catch (_) { return false; }
}

function finestraDi(webContents, rec) {
  const finestre = windowsOf(scopeOf(rec)).filter((w) => w._filoTabs);
  const tiene = (w) => (w._filoTabs.tabs || []).some((t) => {
    try { return t.view.webContents === webContents; } catch (_) { return false; }
  });
  const win = finestre.find(tiene) || finestre.find((w) => w.isFocused?.()) || finestre[0];
  return win && !win.isDestroyed?.() ? win : null;
}

// Gli avvisi di uno stesso scaricamento hanno una chiave sola: quello di fine prende il posto di quello di via.
const chiaveAvviso = (rec) => ({ key: `download:${rec.id}` });

// #941.1 — Il via si annuncia solo fuori dalla home e dall'elenco scaricamenti, dove l'avanzamento si vede già.
// Il ritardo lascia muto chi finisce subito (basta l'avviso di fine) e chi viene fermato appena preso; anche chi ha già
// tutti i byte e aspetta solo la consegna (`_trasferito`, #941.2). `_viaDetto`: la fine va detta nello stesso avviso.
const ANNUNCIO_MS = 600;
const PAGINE_CHE_LO_MOSTRANO = /^filo:\/\/(newtab|downloads)\//i;
function finestraDaAvvisare(rec, webContents) {
  if (!records.has(rec.id) || rec._final || rec._trasferito || rec.state !== 'progressing') return null;
  const win = finestraDi(webContents, rec);
  const tm = win && win._filoTabs;
  const attiva = tm && (tm.tabs || []).find((x) => x.id === tm.activeId);
  let url = '';
  try { url = (attiva && (attiva.view.webContents.getURL() || attiva.url)) || ''; } catch (_) { url = (attiva && attiva.url) || ''; }
  return win && !PAGINE_CHE_LO_MOSTRANO.test(url) ? win : null;
}
function avvisaVia(win, rec, testo) {
  require('./avvisoFinestra').allaCornice(win.webContents, {
    text: `${testo}: ${shortName(rec.filename)}`,
    opts: { ...chiaveAvviso(rec), ...cartaDi(rec), durationSec: 5, tipo: 'download_avviato', indirizzo: rec.url, actions: [{ label: 'Vedi nella home', apriHome: true }] },
  });
}
function annunciaPartenza(rec, webContents) {
  const t = setTimeout(() => {
    try {
      const win = finestraDaAvvisare(rec, webContents);
      if (!win) return;
      rec._viaDetto = true;
      avvisaVia(win, rec, 'Scaricamento avviato');
    } catch (_) {}
  }, ANNUNCIO_MS);
  t.unref?.();
}
// #2971 — L'attesa prima dei primi byte (un video in streaming) si dice con la chiave del via: via, fine o errore
// prendono il suo posto invece di affiancarla in un altro angolo. `rec._attesa` spento: la domanda su dove salvare è aperta.
function annunciaAttesa(rec, webContents) {
  const t = setTimeout(() => {
    try {
      const win = rec._attesa && !rec._viaDetto && finestraDaAvvisare(rec, webContents);
      if (!win) return;
      rec._attesaDetta = true;
      avvisaVia(win, rec, rec._attesa);
    } catch (_) {}
  }, ANNUNCIO_MS);
  t.unref?.();
}

// #1654 — Filo scrive da sé di un download solo se l'utente non lo sa già: finito mentre non guardava Filo, e lungo o
// partito senza di lui. Un file nato nella pagina (uno screenshot è un `data:`) l'ha appena fatto lui: mai.
const DOWNLOAD_LUNGO_MS = 60_000;
const ASSENTE_DOPO_S = 120;
function utenteDavanti() {
  try {
    const { BrowserWindow, powerMonitor } = electron();
    if (!BrowserWindow.getFocusedWindow()) return false;
    return !(powerMonitor.getSystemIdleTime() >= ASSENTE_DOPO_S);
  } catch (_) { return true; }
}
function daRaccontare(rec, davanti, adesso = Date.now()) {
  if (!rec || davanti || !/^https?:/i.test(String(rec.url || ''))) return false;
  if (rec._partitoDavanti === false) return true;
  const inizio = Date.parse(rec.startedAt || '');
  return Number.isFinite(inizio) && adesso - inizio >= DOWNLOAD_LUNGO_MS;
}

// Chiude uno scaricamento arrivato in fondo: se veniva dalla quarantena (#588)
// il file entra ORA nella cartella Download, e solo se ci entra davvero la voce
// dice "completato".
function completa(rec) {
  if (rec._quarantena) {
    const intatto = rec._nomeChiesto && rec.filename === path.basename(String(rec.savePath || ''));
    const dest = uniquePath(downloadsDir(), intatto ? rec._nomeChiesto : rec.filename);
    if (spostaFile(rec.savePath, dest)) {
      forgetExists(rec.savePath);
      rec.savePath = dest;
      rec.filename = path.basename(dest);
      rec._quarantena = false;
    } else {
      // Il file non è arrivato dove l'utente lo cercherà: dirlo è l'unica
      // risposta onesta (e la quarantena si svuota, così non resta un programma
      // in un posto che nessuno guarda).
      rimuoviQuarantena(rec);
      rec.state = 'interrupted';
      rec.savePath = '';
      persist();
      broadcast('error', rec);
      contaNonRiuscito(rec);
      contaFine(rec);
      avvisaNonRiuscito(rec);
      return;
    }
  }
  marcaDi(rec);
  rec.state = 'completed';
  if (!rec.endedAt) rec.endedAt = new Date().toISOString();
  persist();
  broadcast('done', rec);
  contaFine(rec);
  annunciaArrivato(rec);
}

function annunciaArrivato(rec) {
  if (!scopeOf(rec) && daRaccontare(rec, utenteDavanti())) { try { globalThis.SN_FILO_PARLA?.segnala({ tipo: 'download', testo: rec.filename }); } catch (_) {} }
  // Un documento chiesto da chi è ancora lì si apre in Filo, e la scheda fa da avviso (#3494).
  require('./documentiScaricati').arrivato(rec, scopeOf(rec)).catch(() => false).then((aperto) => {
    if (!aperto) avvisaArrivato(rec);
    if (rec._foglioDa) require('./fogli').apriArrivato(rec._foglioDa, rec.savePath).catch(() => {});
    if (nomeDaSolo) nominaDaSolo(rec);
  });
}

// Le azioni dichiarative le traduce la shell in api.downloads.openFile / openFolder (shell.js onToast).
function avvisaArrivato(rec) {
  // Una cattura dello schermo nasce nella pagina (data:) e si apre nel lettore delle foto: il tasto dice cosa ci si fa.
  const cattura = /^data:image\//i.test(String(rec.url || '')) && require('./fotoFile').adatta(rec.filename);
  shellToast(`Scaricato: ${shortName(rec.filename)}`, {
    ...chiaveAvviso(rec), ...cartaDi(rec), durationSec: 8, tipo: 'download_finito', indirizzo: rec.url,
    actions: [{ label: cattura ? 'Modifica' : 'Apri file', openDownloadId: rec.id },{ label: 'Apri cartella', revealDownloadId: rec.id }],
  }, scopeOf(rec));
}

// #950 — solo i nomi che non dicono niente («scan_00231.pdf»): un nome scelto da qualcuno resta. L'incognito
// no: lì il contenuto di un file non parte verso un modello senza che l'utente lo chieda.
// #1357.2 — un nome che non arriva si dice sempre, con la strada per darlo a mano: il silenzio sembra la funzione spenta.
// Un file appena sceso può essere tenuto un attimo dall'antivirus: «occupato» si ritenta prima di arrendersi.
const RITENTA_OCCUPATO_MS = [1500, 3000];
async function nominaDaSolo(rec) {
  const NF = globalThis.SN_NOMI_FILE;
  if (!NF || scopeOf(rec) || rec.exe || !rec.savePath) return;
  if (!NF.tipoDi(rec.filename) || !NF.nomeSenzaSenso(rec.filename)) return;
  const letto = rec.savePath;
  // Una scelta, non un guasto: il file tiene il suo nome, senza avviso.
  if (await restaFuoriDalModello(rec, letto, NF.tipoDi(rec.filename))) return;
  const Nomi = require('./nomiFile');
  // Un nome dato dall'utente mentre il modello leggeva vince sempre su quello automatico.
  const superata = () => !records.has(rec.id) || rec.state !== 'completed' || rec.savePath !== letto;
  const p = await Nomi.proponi(letto);
  if (superata()) return;
  if (!p.ok) { senzaNome(rec, p); return; }
  // Il modello ha risposto: il prossimo «senza modello» torna a dirsi.
  avvisatoSenzaNome = false;
  const { ext } = NF.scomponi(path.basename(letto));
  if (!p.soloData && NF.nomeSenzaSenso(`${p.proposta}${ext}`)) { senzaNome(rec, { errore: 'nessun_nome', frase: 'Dal contenuto non si capisce cosa sia: scrivi tu il nome' }); return; }
  await daiIlNome(rec, p.proposta, superata);
}

// Il nome letto resta col file finché il disco non lo accetta: «Riprova» (#1266) non richiama il modello.
async function daiIlNome(rec, proposta, superata) {
  const Nomi = require('./nomiFile');
  const letto = rec.savePath;
  let r = await Nomi.rinomina(letto, proposta, { daSola: 'automazione' });
  for (const attesa of RITENTA_OCCUPATO_MS) {
    if (r.ok || r.errore !== 'in_uso') break;
    await new Promise((ok) => setTimeout(ok, attesa));
    if (superata()) return r;
    r = await Nomi.rinomina(letto, proposta, { daSola: 'automazione' });
  }
  if (!r.ok) {
    if (!superata()) {
      if (RIFIUTI_DEL_DISCO.has(r.errore)) rec._nomePronto = { proposta, percorso: letto };
      senzaNome(rec, r);
    }
    return r;
  }
  delete rec._nomePronto;
  if (r.invariato) return r;
  require('./contatoriFinestra').misura('rinominato');
  shellToast(`Nome dato: ${shortName(r.nome)}`, {
    durationSec: 10,
    tipo: 'download_nome_dato',
    indirizzo: rec.url,
    actions: [
      { label: 'Annulla', verbo: 'undo', rimettiNomeDownloadId: rec.id },
      { label: 'Apri file', openDownloadId: rec.id },
    ],
  }, '');
}

// #1274.1 — un file nato su una pagina delicata o della rete di casa non va al modello dei nomi senza una richiesta per
// lui: conta la pagina della scheda, quella che l'ha aperta e il primo indirizzo, non solo quello del file; un'immagine anche dalla sua impronta,
// che uno screenshot fatto lì si porta dietro (immaginiDelicate.js). Nel dubbio resta fuori.
async function restaFuoriDalModello(rec, percorso, tipo) {
  const D = globalThis.SN_DELICATE;
  if (!D) return true;
  try {
    if (await D.versoIlModello([rec._pagina, rec._apertaDa, rec._primo, rec.url])) return true;
    if (tipo !== 'immagine') return false;
    return await require('./immaginiDelicate').perFilo().restaFuori(await fs.promises.readFile(percorso), await D.filtroSicuro());
  } catch (_) { return true; }
}

// Senza modello l'avviso arriva una volta per serie di fallimenti: ogni scaricamento ripeterebbe la stessa frase.
function senzaNome(rec, esito) {
  if (esito.errore === 'modello') {
    if (avvisatoSenzaNome) return;
    avvisatoSenzaNome = true;
  }
  // Una frase che nomina Crediti o Opzioni porta il tasto per andarci, in evidenza (#1344.2).
  let pagina = null;
  try { pagina = esito.rimedio ? globalThis.SN_CHAT_ERRORS.rimedioPagina(esito.rimedio) : null; } catch (_) {}
  // Il disco che rifiuta (il file aperto in un lettore) si risolve quando l'utente torna: l'avviso lo aspetta.
  const riprova = !!rec._nomePronto && RIFIUTI_DEL_DISCO.has(esito.errore);
  shellToast(`Nessun nome dato a ${shortName(rec.filename)}. ${esito.frase || 'Rinomina non riuscita'}`, {
    durationSec: riprova ? 0 : (pagina ? 15 : 10),
    tipo: 'download_senza_nome',
    indirizzo: rec.url,
    actions: [
      ...(pagina ? [{ label: pagina.label, apriFilo: pagina.url }] : []),
      ...(riprova ? [{ label: 'Riprova', verbo: 'reload', riprovaNomeDownloadId: rec.id }] : []),
      { label: 'Dai un nome', rinominaDownloadId: rec.id },
    ],
  }, '');
}

const RIFIUTI_DEL_DISCO = new Set(['in_uso', 'permesso', 'non_riuscito']);

// «Riprova» dell'avviso: col nome già letto se c'è, se no rilegge il file. L'esito lo dice l'avviso che ne nasce.
async function riprovaNome(id, scope = '') {
  const rec = recordIn(id, scope);
  if (!rec || rec.state !== 'completed' || !rec.savePath) return { ok: false, frase: 'Questo scaricamento non è più nell’elenco' };
  const pronto = rec._nomePronto;
  // Un nome dato a mano dopo l'avviso vince: «Riprova» non lo sovrascrive.
  if (pronto && pronto.percorso !== rec.savePath) {
    shellToast(`${shortName(rec.filename)} ha già un nome nuovo`, { durationSec: 6, tipo: 'download_senza_nome', indirizzo: rec.url }, '');
    return { ok: false };
  }
  if (!pronto) { await nominaDaSolo(rec); return { ok: true }; }
  const letto = rec.savePath;
  const superata = () => !records.has(rec.id) || rec.state !== 'completed' || rec.savePath !== letto;
  const r = await daiIlNome(rec, pronto.proposta, superata);
  return { ok: !!(r && r.ok) };
}

// #950 — un file dell'elenco cambiato di nome da Filo (da qualunque strada): la voce lo segue, invece di
// dichiararlo sparito, e ricorda il nome di arrivo per poterlo rimettere.
function rinominato(da, a) {
  let toccati = 0;
  for (const rec of records.values()) {
    if (!rec.savePath || !stessoPercorso(rec.savePath, da)) continue;
    if (!rec.nomeOriginale) rec.nomeOriginale = rec.filename;
    forgetExists(rec.savePath);
    rec.savePath = a;
    rec.filename = path.basename(a);
    if (rec.filename === rec.nomeOriginale) rec.nomeOriginale = '';
    forgetExists(a);
    toccati += 1;
    broadcast('renamed', rec);
    nelFilo('renamed', rec, scopeOf(rec));
  }
  if (toccati) persist();
  return toccati;
}

function percorsoDi(id, scope = '') {
  const rec = recordIn(id, scope);
  return rec && rec.state === 'completed' ? (rec.savePath || '') : '';
}

// Lo scaricamento di un file, per id o per percorso: `{ url }` col sito da cui è arrivato ('' se non è una pagina: un
// blob), null se non è uno scaricamento. Le azioni sul file se ne vanno con le pagine di quel sito (#1561).
function scaricamentoDi({ id, percorso } = {}) {
  let rec = id != null ? records.get(String(id)) : null;
  if (!rec && typeof percorso === 'string' && percorso) {
    const p = path.resolve(percorso);
    for (const r of records.values()) if (r.savePath && stessoPercorso(r.savePath, p)) { rec = r; break; }
  }
  return rec ? { url: /^https?:\/\//i.test(String(rec.url || '')) ? rec.url : '' } : null;
}

async function rimettiNome(id, scope = '') {
  const rec = recordIn(id, scope);
  if (!rec) return { ok: false, frase: 'Questo scaricamento non è più nell’elenco' };
  if (!rec.nomeOriginale) return { ok: false, frase: 'Ha già il nome con cui era arrivato' };
  const r = await require('./nomiFile').rinomina(rec.savePath, rec.nomeOriginale, { esatto: true });
  if (!r.ok) return { ok: false, frase: r.frase };
  // `indirizzo`: l'avviso che ne nasce nella cornice se ne va con le pagine del sito, come «Nome dato» (#1561.6).
  return { ok: true, nome: r.nome, cambiato: !!r.cambiato, indirizzo: rec.url || '' };
}

// ─── intercettazione ────────────────────────────────────────────────────
// `piuFile`: l'origine della pagina che scarica più file senza un clic, quando il file aspetta la sua risposta (#2294).
// `trattenuto`: il file già fermo in quarantena mentre la sua scheda era in giudizio (scaricoTrattenuto.js).
// `chiediSu`: la pagina su cui fare le domande quando quella del file non c'è più.
function onWillDownload(item, webContents, scope = '', ses = null, piuFile = '', trattenuto = null, chiediSu = null) {
  const url = item.getURL();
  // La fiducia si lega al PRIMO indirizzo della catena di rimandi, quello
  // cliccato; chi ha servito il file davvero va comunque nominato (#588.3).
  const chain = rimandiDi(item);
  const primo = chain[0];
  const chiesto = chiestoPer(item, webContents);
  const no = chiesto && daFermare(chiesto, item);
  if (no) {
    try { item.cancel(); } catch (_) {}
    chiesto.voce.risolvi(no);
    return;
  }
  // «Riprova» riempie la stessa voce: avvisi, righe e carte che la nominano seguono il nuovo tentativo.
  // Una copia di «Ri-scarica» nasce nuova, ma prende pagina e paese dalla voce da cui è rifatta.
  const rifatto = prendiRiprova(scope, primo);
  const ripresa = rifatto && rifatto.vecchia;
  const origine = rifatto && rifatto.origine;
  const dalMenu = (origine && origine._dalMenu) || null;
  if (dalMenu) origine._presentata = PrimoClic.daPresentare(chain.concat(url), dalMenu.referer);
  const eraPagina = origine && !dalMenu ? require('./riprovaConPagina').eraPagina(origine) : null;
  const paginaInvece = !!origine && require('./riprovaConPagina').paginaAlPosto({
    tipo: item.getMimeType(), disposizione: item.getContentDisposition(), eraPagina, puoPresentarla: PrimoClic.qualcosaDaPresentare(origine._presentata),
  });
  const arrivato = item.getFilename() || nomeNellIndirizzo(url);
  const filename = safeName((paginaInvece && nomeChiesto(origine))
    || PrimoClic.nomeDelRifatto(nomeChiesto(origine), arrivato, { dalSito: PrimoClic.nomeDettoDalSito(item.getContentDisposition()) }) || 'download');
  const id = ripresa ? ripresa.id : uuid();
  const { sito, incerto } = sitoDi(primo, webContents);
  let servito = '';
  try { servito = ESE().servitoDa(sito, url); } catch (_) {}
  let exe = false;
  try { exe = ESE().eEseguibile(filename); } catch (_) {}
  // Un programma si ferma PRIMA della cartella Download: i byte scendono in
  // quarantena e ci restano finché l'utente non risponde (#588). Il resto dei
  // file non cambia di una virgola: l'attrito va solo dove serve.
  // Gli indirizzi interi: su una piattaforma il percorso dice di quale utente è il file (#1427).
  const attesaExe = exe && !paginaInvece && chiedeConferma(cliccatoDi({ site: sito, siteUncertain: incerto, _primo: primo }), incerto, url);
  // Un programma ha già la sua domanda, più precisa: quella sul sito che scarica da solo non si aggiunge.
  const perPiuFile = !attesaExe && piuFile ? piuFile : '';
  const attesa = attesaExe || !!perPiuFile;

  // Salvataggio diretto nella cartella Download (niente dialogo "Salva come":
  // vedi nota di filosofia in testa al file). setSavePath disattiva il dialogo
  // nativo — indispensabile anche per i test headless.
  let savePath = trattenuto ? trattenuto.percorso : '';
  if (!trattenuto) try {
    savePath = uniquePath(attesa ? quarantineDir() : downloadsDir(), filename);
    item.setSavePath(savePath);
  } catch (_) { /* se fallisce, Electron mostrerà comunque il suo dialogo */ }

  const rec = {
    id,
    filename: path.basename(savePath || filename),
    // Di una pagina arrivata al posto del file la riga non tiene niente: dopo un riavvio «Riprova» chiede ancora il file.
    url: (paginaInvece && origine.url) || url,
    mime: (paginaInvece ? origine.mime : item.getMimeType()) || '',
    totalBytes: item.getTotalBytes() || 0,
    receivedBytes: item.getReceivedBytes() || 0,
    state: attesa ? 'pending' : 'progressing',
    savePath,
    startedAt: new Date().toISOString(),
    endedAt: null,
    paused: false,
    canResume: false,
    exe,
    site: sito,
    siteUncertain: incerto,
    servedBy: servito,
    _pagina: paginaDi(webContents) || (origine ? origine._pagina || '' : ''),
    _apertaDa: apertaDa(webContents) || (origine ? origine._apertaDa || '' : ''),
    // Il nuovo tentativo di un «Riprova» o «Ri-scarica»: se il sito lo rifiuta, si rifà presentando la pagina.
    ...(rifatto ? { _rifatto: true, _eraPagina: eraPagina } : {}),
    ...(dalMenu ? { _nomeDelLink: safeName(nomeChiesto(origine) || nomeNellIndirizzo(primo)) } : {}),
    // Da dove il primo clic ha detto di arrivare: un nuovo tentativo non dice di più (primoClicDelFile.js).
    _presentata: rifatto ? origine._presentata || null : PrimoClic.presentata(ses, chain.concat(url)),
    _nome: filename,
    ...paeseDaRicordare(ses, origine),
    _partitoDavanti: utenteDavanti(),
    _gesto: gestoDi(item, webContents),
    _davanti: require('./documentiScaricati').davanti(scope),
    // L'indirizzo cliccato, prima dei rimandi: «Riprova» riparte da qui, perché quello finale può essere firmato e scaduto.
    _primo: primo,
    _quarantena: attesa || !!trattenuto,
    // Il «(2)» della quarantena non è del file: uscendo, il nome si sceglie di nuovo fra quelli della cartella Download.
    ...(attesa || trattenuto ? { _nomeChiesto: filename } : {}),
    _piuFile: perPiuFile,
    ...(perPiuFile ? { _piuFileScheda: schedaDiPagina(webContents) } : {}),
    // #3495 — un foglio di calcolo cliccato su un sito si apre nel suo lettore appena è sceso.
    _foglioDa: rifatto || attesa ? null : require('./fogli').chiestoCol(filename, [url, primo], { gesto: gestoDi(item, webContents), ambito: scope || '' }),
    _scope: scope || '',
    _sessione: ses || (webContents && !webContents.isDestroyed?.() ? webContents.session : null),
  };
  campiona(rec);
  records.set(id, rec);
  liveItems.set(id, item);
  persist();
  broadcast('start', rec);
  if (chiesto) {
    const dati = { id, nome: rec.filename };
    if (attesaExe || perPiuFile) chiesto.voce.risolvi({ avviato: true, ...dati, domanda: attesaExe ? 'programma' : 'piu_file' });
    else rispondiAllaChat(chiesto.voce, item, dati);
  }
  if (attesaExe) chiediNellaFinestra(webContents || chiediSu, rec);
  else if (perPiuFile) chiediPiuFile(webContents || chiediSu, rec, webContents ? null : perPiuFile);
  // #412 — chiudi la scheda "vuota" aperta apposta da un link Scarica
  // target=_blank. Deferito così il ciclo di vita del download (già preso in
  // carico qui sopra) è completamente cablato prima di toccare l'albero delle view.
  setImmediate(() => notifyDownloadStarted(webContents, { url, chain, filename, exe }));
  if (!attesa && !paginaInvece) annunciaPartenza(rec, webContents);

  // Il segnale non è il TEMPO senza byte (un server lento veniva ucciso con un errore falso)
  // ma la caduta dichiarata da Chromium: grazia alla ripresa, poi fallisce se non avanza.
  const STALL_MS = 3 * 60 * 1000;
  const INTERRUPT_GRACE_MS = 20_000;
  // Il rifiuto del sito (primoClicDelFile.js) può arrivare qualche millisecondo dopo la caduta che ha causato.
  const ESITO_DEL_SITO_MS = 200;
  let maxRecv = 0;
  // '' se il sito non ha rifiutato: allora è la rete, che può tornare.
  const rifiuto = () => PrimoClic.percheRifiutato(PrimoClic.statoDi(ses, url));

  function armWatchdog() {
    if (rec._stallTimer) clearTimeout(rec._stallTimer);
    rec._stallTimer = setTimeout(() => {
      rec._stallTimer = null;
      if (rec._final || rec.paused) return;
      // Rete di sicurezza: si mette in PAUSA invece di annullare, perché pause() lascia su disco
      // il pezzo già scaricato mentre cancel() lo butta. E un avviso arriva comunque.
      finalize('interrupted');
      try { if (!item.isPaused()) item.pause(); } catch (_) {}
    }, STALL_MS);
  }

  // Chromium ha segnalato una caduta: si aspetta che si riprenda da solo.
  function armInterruptGrace() {
    if (rec._resumeTimer) return;   // finestra già aperta: non riavviarla
    rec._resumeTimer = setTimeout(() => {
      rec._resumeTimer = null;
      if (rec._final || rec.paused) return;
      // Passata la grazia è un guasto, non lentezza: annullare ferma il ciclo di ritentativi.
      // finalize PRIMA di cancel(): 'done' arriva sincrono e l'esito diventerebbe «annullato».
      finalize('interrupted');
      try { item.cancel(); } catch (_) {}
    }, INTERRUPT_GRACE_MS);
  }

  function clearInterruptGrace() {
    if (rec._resumeTimer) { clearTimeout(rec._resumeTimer); rec._resumeTimer = null; }
  }

  // Chiude UNA volta sola il ciclo di vita del download, successo o fallimento.
  function finalize(state) {
    if (rec._final) return;
    rec._final = true;
    if (rec._stallTimer) { clearTimeout(rec._stallTimer); rec._stallTimer = null; }
    clearInterruptGrace();
    liveItems.delete(id);
    rec.endedAt = new Date().toISOString();
    rec.paused = false;
    rec.canResume = false;
    try { rec.savePath = item.getSavePath() || rec.savePath; } catch (_) {}
    rec.filename = rec.savePath ? path.basename(rec.savePath) : rec.filename;

    if (state === 'completed') {
      // I byte sono arrivati ma il programma aspetta ancora una risposta: resta
      // in quarantena, e nessun avviso dice "scaricato" per un file che non è
      // nella cartella Download (#588). Ci pensa confirm(), quando l'utente
      // risponde.
      if (rec.state === 'pending') { rec._arrivato = true; persist(); broadcast('progress', rec); return; }
      completa(rec);
    } else {
      // Rifiutato, caduto o annullato: il pezzo in quarantena non deve restare.
      rimuoviQuarantena(rec);
      // 'cancelled' (annullato dall'utente) o 'interrupted' (rete caduta, 4xx/5xx,
      // spazio finito): niente silenzio.
      rec.state = state === 'cancelled' ? 'cancelled' : 'interrupted';
      // Rifiutato, il nome arrivato è della pagina d'errore («listino.txt»): vale quello del collegamento.
      if (rec._nomeDelLink && rifiuto()) { rec._nome = rec._nomeDelLink; rec.filename = rec._nomeDelLink; }
      if (rec.state === 'interrupted' && ripiegaSullaPagina(rec)) return;
      if (rec.state === 'interrupted' && !rec.receivedBytes) rec.nota = rifiuto();
      persist();
      broadcast('error', rec);
      contaFine(rec);
      if (rec.state !== 'cancelled') {
        contaNonRiuscito(rec);
        avvisaNonRiuscito(rec);
      }
    }
  }

  armWatchdog();
  item.on('updated', (_e, state) => {
    if (rec._final) return;
    const recv = item.getReceivedBytes() || 0;
    rec.receivedBytes = recv;
    if (!rec.totalBytes) rec.totalBytes = item.getTotalBytes() || 0;
    rec.paused = item.isPaused();
    rec.canResume = item.canResume();

    // Terreno guadagnato: una ripresa produttiva perdona le cadute precedenti (rete ballerina),
    // quindi si ricarica il cronometro e si chiude la finestra di grazia.
    if (recv > maxRecv) { maxRecv = recv; clearInterruptGrace(); armWatchdog(); }

    // In attesa di risposta (#588): i byte scendono in quarantena, ma la voce
    // NON diventa "in corso" — non lo è, finché non c'è un sì. Gli argini
    // contro il silenzio restano attivi: un trasferimento morto va dichiarato
    // anche mentre l'avviso è a schermo.
    const inAttesa = rec.state === 'pending';

    if (rec.paused && !inAttesa) {
      // Pausa volontaria dell'utente: non è un guasto, sospendi ogni timer.
      rec.state = 'paused';
      // Alla ripresa la velocità riparte da lì, non dalla media col tempo fermo.
      rec._campioni = [];
      clearInterruptGrace();
      if (rec._stallTimer) { clearTimeout(rec._stallTimer); rec._stallTimer = null; }
    } else if (state === 'interrupted') {
      // Chromium dichiara caduto il trasferimento: gli concediamo la finestra di
      // grazia per riprendersi da solo. Per l'utente resta "in corso" — se
      // riparte davvero non deve vedere allarmi inutili.
      if (!inAttesa) rec.state = 'progressing';
      // Il sito ha rifiutato, o un «Riprova» non ha preso un byte: niente da aspettare, si dice subito.
      const chiudi = () => { finalize('interrupted'); try { item.cancel(); } catch (_) {} };
      if (!recv && rifiuto()) { chiudi(); return; }
      if (!recv && !rec._resumeTimer) setTimeout(() => { if (!rec._final && rec._resumeTimer && (rec._rifatto || rifiuto())) chiudi(); }, ESITO_DEL_SITO_MS);
      armInterruptGrace();
    } else {
      if (!inAttesa) rec.state = 'progressing';
      if (!rec._stallTimer) armWatchdog();   // ripreso dopo una pausa
    }
    if (!rec.paused) campiona(rec);
    broadcast('progress', rec);
  });

  item.once('done', (_e, state) => {
    rec.receivedBytes = item.getReceivedBytes() || rec.receivedBytes;
    if (!rec.totalBytes) rec.totalBytes = item.getTotalBytes() || rec.receivedBytes;
    if (state !== 'interrupted' || rec.receivedBytes || rifiuto()) finalize(state);
    else setTimeout(() => finalize(state), ESITO_DEL_SITO_MS);
  });
  if (paginaInvece) {
    rec.receivedBytes = 0;
    finalize('interrupted');
    setImmediate(() => { try { item.cancel(); } catch (_) {} });
  }
}

// Scaricamenti a mano (#436): «Salva immagine come…» muove i byte da sé, unico modo di
// presentare il Referer; senza questo registro quel cammino resterebbe muto per l'utente.
// Risolve quando la marca d'origine è sul file finale (o non si è potuta scrivere).
function finalizeManual(rec, state, savePath) {
  if (rec._final) return Promise.resolve(false);
  rec._final = true;
  liveManual.delete(rec.id);
  // Una voce chiusa non aspetta più risposte: chi attendeva la domanda prosegue con un no.
  if (rec._sblocca) rec._sblocca(false);
  rec.endedAt = new Date().toISOString();
  rec.paused = false;
  rec.canResume = false;
  if (savePath) {
    rec.savePath = savePath;
    rec.filename = path.basename(savePath);
    // Il nome definitivo lo sceglie l'utente nel dialogo di salvataggio: la
    // marca "è un programma" si rifà su QUELLO, non sul nome proposto.
    try { rec.exe = ESE().eEseguibile(rec.filename); } catch (_) {}
  }
  const marca = state === 'completed' ? marcaDi(rec) : Promise.resolve(false);
  rec.state = state;
  persist();
  broadcast(state === 'completed' ? 'done' : 'error', rec);
  contaFine(rec);
  // Chi salva dal menu ha la conferma nella pagina, a meno che la finestra non gli abbia già detto il via: allora la
  // fine prende il posto di quell'avviso (#941.4), e la pagina tace (`annunciato()`). Un video in streaming la dice
  // sempre nella finestra (#1488): ci mette minuti, e l'utente può essere dovunque.
  if (rec.via === 'streaming') annunciaStreaming(rec, state);
  else if (rec._annuncia && state === 'completed') annunciaArrivato(rec);
  else if (rec._annuncia && state === 'interrupted') { contaNonRiuscito(rec); avvisaNonRiuscito(rec); }
  else if (rec._viaDetto && state === 'completed') avvisaArrivato(rec);
  else if (rec._viaDetto && state === 'interrupted') avvisaNonRiuscito(rec);
  return marca;
}

function annunciaStreaming(rec, state) {
  if (state === 'completed') {
    avvisaArrivato(rec);
  } else if (state === 'interrupted') {
    // «Riprova» solo dove riprovare può servire: un limite d'età non cambia ripetendo.
    shellToast(rec.nota || `Video non salvato: ${shortName(rec.filename)}`, {
      ...chiaveAvviso(rec), ...cartaDi(rec), durationSec: 12, tipo: 'download_failed', indirizzo: rec.url,
      ...(rec._riprovabile ? { actions: [{ label: 'Riprova', riprovaDownloadId: rec.id }] } : {}),
    }, scopeOf(rec));
  } else if (state === 'cancelled' && rec._attesaDetta) {
    // Un no al dialogo, o «Annulla»: l'attesa annunciata non c'è più.
    require('./avvisoFinestra').ritiraAvviso(chiaveAvviso(rec).key);
  }
}

// `webContents`: la scheda da cui parte, per aprire la domanda nella sua finestra.
// `via: 'streaming'` (#1488): la voce la riempie salvaVideoStreaming.js, e «Riprova» passa da lui. `riusa`: l'id della
// voce chiusa da riempire di nuovo, quella su cui l'utente ha premuto «Riprova». `pagina` e `sessione` valgono senza
// scheda (il «Riprova» di riprovaConPagina.js); `annuncia`: via, arrivo e fallimento si dicono come per un link.
// `via: 'clip'` (#3076): una clip tagliata da un video, con `clip` = { da, a, formato, titolo }; «Riprova» la ritaglia.
// `paese`: quello del lavoro rifatto, se la sessione non ne dice uno. `perConto`: il contesto della pagina con cui un
// «Salva immagine/video come…» ha chiesto i byte (perContoDellaScheda.contestoDi, senza sessione), per rifarli uguali.
function beginManual({ url, filename, totalBytes, scope, servedFrom, webContents, via = '', riusa = '', pagina = '', sessione = null, annuncia = false, clip = null, paese = null, perConto = null, presentata = null } = {}) {
  const vecchia = riusa ? records.get(riusa) : null;
  const id = vecchia && !nonFinito(vecchia) && !liveManual.has(riusa) && !liveItems.has(riusa) ? vecchia.id : uuid();
  const nome = safeName(filename || 'download');
  const indirizzo = String(url || '');
  const marca = (fn, ripiego) => { try { return fn(); } catch (_) { return ripiego; } };
  const rec = {
    id,
    filename: nome,
    url: indirizzo,
    // Anche "Salva immagine/video come…" può depositare un programma: la voce
    // lo dichiara e "Apri file" chiede conferma come per ogni altro (#588).
    exe: marca(() => ESE().eEseguibile(nome), false),
    site: marca(() => ESE().sito(indirizzo), ''),
    servedBy: marca(() => ESE().servitoDa(indirizzo, servedFrom), ''),
    _servito: String(servedFrom || indirizzo),
    _pagina: paginaDi(webContents) || String(pagina || ''),
    _annuncia: !!annuncia,
    mime: '',
    totalBytes: Number(totalBytes) > 0 ? Number(totalBytes) : 0,
    receivedBytes: 0,
    state: 'progressing',
    savePath: '',
    startedAt: new Date().toISOString(),
    endedAt: null,
    paused: false,
    canResume: false,
    canPause: false,
    _scope: scope || '',
    _sessione: webContents && !webContents.isDestroyed?.() ? webContents.session : sessione,
    ...paeseDaRicordare(webContents && !webContents.isDestroyed?.() ? webContents.session : sessione, { paese }),
    ...(perConto ? { _perConto: perConto } : {}),
    ...(presentata ? { _presentata: presentata } : {}),
    _nome: nome,
    via: via === 'streaming' || via === 'clip' ? via : '',
    ...(via === 'clip' && clip ? {
      clip: { da: Number(clip.da) || 0, a: Number(clip.a) || 0, formato: String(clip.formato || ''), titolo: String(clip.titolo || '').slice(0, 120),
        ...(clip.intero ? { intero: true } : {}), ...(clip.modifiche ? { modifiche: require('./videoModifiche').pulisci(clip.modifiche) } : {}) },
    } : {}),
    nota: '',
  };
  campiona(rec);
  records.set(id, rec);
  const attese = [];
  rec._sblocca = (si) => { for (const r of attese.splice(0)) r(si); };
  const requestCancel = () => { rec._cancelled = true; if (!rec._final) rec.nota = ''; finalizeManual(rec, 'cancelled'); };
  // La risposta alla domanda «scaricarlo?», da confirmDownload: un no chiude la voce come «Annulla».
  const rispondi = (si) => {
    if (!si) { requestCancel(); return; }
    rec._consenso = true;
    rec.state = 'progressing';
    persist();
    broadcast('progress', rec);
    rec._sblocca(true);
  };
  liveManual.set(id, { cancel: requestCancel, rispondi });
  persist();
  broadcast('start', rec);
  if (rec._annuncia) annunciaPartenza(rec, webContents);

  // #1311 — un programma non arriva dove l'ha scelto l'utente senza la domanda dei download da link: la regola è
  // quella di chiedeConferma, sul nome FINALE; un sì vale per la voce intera, anche se nel dialogo il nome cambia.
  const permesso = (nome) => {
    if (rec._final) return Promise.resolve(false);
    const n = safeName(nome || rec.filename);
    const exe = marca(() => ESE().eEseguibile(n), true);
    if (!exe || rec._consenso || !chiedeConferma(indirizzo || rec.site, false, servedFrom)) return Promise.resolve(true);
    return new Promise((resolve) => {
      attese.push(resolve);
      if (rec.state === 'pending') return;
      rec.filename = n;
      rec.exe = true;
      rec.state = 'pending';
      persist();
      broadcast('progress', rec);
      chiediNellaFinestra(webContents, rec);
    });
  };

  // Su rete veloce l'evento 'data' arriva migliaia di volte al secondo e ogni
  // broadcast attraversa l'IPC verso ogni finestra: senza freno l'avanzamento
  // costerebbe più del download. ~8 aggiornamenti al secondo bastano all'occhio.
  const MIN_PUSH_MS = 120;
  let lastPush = 0;

  return {
    id,
    cancelled: () => !!rec._cancelled,
    permesso,
    // #941.2 — Chi salva dal menu sceglie la cartella dopo la partenza: il via si dice a scelta fatta, se i byte
    // scendono ancora. `d` è la risposta del dialogo, come la dà scegliDestinazione.
    cartellaScelta(d) {
      if (d && d.filePath && !d.cancelled && !d.error && !rec._final && !rec._trasferito) annunciaPartenza(rec, webContents);
    },
    // `testo` ('' spegne): la frase dell'attesa prima dei primi byte, se tarda (annunciaAttesa).
    attesa(testo) {
      rec._attesa = String(testo || '');
      if (rec._attesa) annunciaAttesa(rec, webContents);
    },
    // I byte sono tutti arrivati: resta la consegna, che non è più un file in viaggio.
    trasferito() { rec._trasferito = true; },
    // La finestra ha detto il via, e quindi dirà anche la fine: la pagina non la ripete.
    annunciato: () => !!rec._viaDetto,
    // Dove far crescere il file parziale: in quarantena finché il programma aspetta la risposta (#588).
    cartella: () => (rec.state === 'pending' ? quarantineDir() : downloadsDir()),
    progress(received, total) {
      if (rec._final) return;
      rec.receivedBytes = Number(received) || 0;
      if (Number(total) > 0) rec.totalBytes = Number(total);
      const now = Date.now();
      if (now - lastPush < MIN_PUSH_MS) return;
      lastPush = now;
      campiona(rec);
      broadcast('progress', rec);
    },
    done(savePath) {
      // L'ultimo progress() può essere caduto nel freno: a file completo i byte ricevuti SONO
      // il totale, e la riga non deve restare ferma al 95% a scaricamento finito.
      if (rec.totalBytes > 0) rec.receivedBytes = rec.totalBytes;
      rec.nota = '';
      return finalizeManual(rec, 'completed', savePath);
    },
    // Cosa sta facendo, quando non sono byte del file («Preparo il programma…»); `azzera` riparte da zero byte.
    nota(testo, { azzera = false } = {}) {
      if (rec._final) return;
      rec.nota = String(testo || '');
      if (azzera) { rec.receivedBytes = 0; rec.totalBytes = 0; rec._campioni = []; lastPush = 0; }
      broadcast('progress', rec);
    },
    // Il nome vero arriva dopo la partenza (il titolo del video, #1488): la riga lo prende appena c'è.
    nomina(nome) {
      if (rec._final || !nome) return;
      const n = safeName(nome);
      rec._nome = n;
      if (n === rec.filename) return;
      rec.filename = n;
      rec.exe = marca(() => ESE().eEseguibile(n), rec.exe);
      broadcast('progress', rec);
    },
    // Chi ha servito i byte dopo i rimandi, saputo solo alla risposta (#588.3).
    servito(u) {
      if (rec._final || !u) return;
      rec._servito = String(u);
      rec.servedBy = marca(() => ESE().servitoDa(indirizzo, u), rec.servedBy);
    },
    // Il paese da cui il lavoro è uscito (#2301): «Riprova» esce di nuovo da lì, anche a scheda chiusa o dopo un riavvio.
    paese(p) {
      const valido = paeseValido(p);
      if (valido) rec.paese = valido;
      else delete rec.paese;
      persist();
    },
    // `perche`: la frase che resta sulla riga chiusa, per chi non ha visto l'avviso.
    fail(perche = '', { riprovabile = true } = {}) {
      rec.nota = String(perche || '');
      rec._riprovabile = riprovabile;
      finalizeManual(rec, 'interrupted');
    },
    cancel: requestCancel,
  };
}

// Aggancia will-download a una sessione (idempotente). `scope` è la partizione
// di una finestra incognito, '' per il resto (vedi scopeOfWindow).
function attachSession(ses, { scope = '' } = {}) {
  if (!ses || attached.has(ses)) return;
  attached.add(ses);
  // Falso se il file non deve scendere. `sospeso`: il file di una scheda nascosta, con ciò che della sua pagina si sapeva
  // all'arrivo. I controlli valgono anche se intanto la pagina si è richiusa: senza, basterebbe quello per saltarli.
  const decidi = (item, webContents, sospeso = null) => {
    const viva = webContents && !(sospeso && webContents.isDestroyed()) ? webContents : null;
    const altra = viva || !sospeso ? null : sospeso.altraPagina();
    const ferma = (causa) => { fermatoPrima(item, webContents, causa); return false; };
    // #965 — un file da avviso chiesto da una pagina (link con «download», nome dato dal sito) si ferma all'avviso
    // della sua scheda prima di scendere, come il clic sul link: confermato, riparte da capo.
    try { if (typeof globalThis.SN_SB_SCARICAMENTO === 'function' && globalThis.SN_SB_SCARICAMENTO(item, viva || altra) === true) return ferma('avviso'); } catch (_) {}
    if (sospeso && !viva && sospeso.daAvviso) {
      shellToast(`Non ho scaricato «${shortName(item.getFilename())}»: può essere pericoloso, e la pagina che lo chiedeva si è chiusa.`, { durationSec: 12, tipo: 'download_failed' }, scope);
      return false;
    }
    if (riprovaRitirata(scope, item)) return false;
    let piu = { esito: 'via', origine: null };
    try {
      piu = require('./permessiPagine').scaricamentoSenzaGesto(webContents, sospeso ? sospeso.gesto : gestoDi(item, webContents), undefined, sospeso && sospeso.chi);
    } catch (_) {}
    if (piu.esito === 'no') return ferma('negato');
    if (piu.esito === 'chiedi' && !postoPerPiuFile(scope)) return ferma('non_partito');
    onWillDownload(item, viva, scope, ses, piu.esito === 'chiedi' ? piu.origine : '', sospeso && sospeso.fermo, altra);
    return true;
  };
  const sospendi = (item, webContents) => {
    const { altraPagina } = webContents._filoInGiudizio;
    let daAvviso = false;
    try { daAvviso = globalThis.SN_SB_SCARICAMENTO.daAvviso(item, webContents) === true; } catch (_) {}
    return {
      fermo: require('./scaricoTrattenuto').trattieni(item, uniquePath(quarantineDir(), safeName(item.getFilename()))),
      chi: require('./permessiPagine').chiScarica(webContents),
      gesto: gestoDi(item, webContents),
      daAvviso,
      altraPagina,
    };
  };
  try {
    ses.on('will-download', (e, item, webContents) => {
      // #1986 — il link sotto il mouse era un file: scende solo col clic.
      if (require('../tabs/paginaPrecostruita').scartaDi(webContents, 'scaricamento')) { e.preventDefault(); return; }
      // Una scheda ancora nascosta (#3254) non scarica: il file si tiene fermo in quarantena finché non si sa se è voluta.
      if (webContents && webContents._filoInGiudizio) {
        const sospeso = sospendi(item, webContents);
        webContents._filoInGiudizio.aspetta(() => {
          if (decidi(item, webContents, sospeso)) sospeso.fermo.riprendi();
          else sospeso.fermo.butta();
        }, () => sospeso.fermo.butta(), { senzaPagina: true });
        return;
      }
      if (!decidi(item, webContents)) e.preventDefault();
    });
  } catch (_) {}
}

// Una finestra incognito si è chiusa: le sue voci spariscono con lei. Un
// programma ancora in attesa non ha più nessuno che risponda, e la quarantena
// si svuota; uno scaricamento in corso arriva in fondo senza più una riga.
function forgetScope(scope) {
  if (!scope) return;
  for (const [id, rec] of Array.from(records)) {
    if (scopeOf(rec) !== scope) continue;
    if (rec.state === 'pending') confirmDownload(id, false, scope);
    records.delete(id);
    liveManual.delete(id);
  }
}

// #1287 (decisione D51) — chiudere una finestra in incognito con scaricamenti in corso chiede cosa farne, nel pannello
// della finestra: «Lascia finire» chiude e il file arriva lo stesso, «Annulla» li ferma e chiude. Uscire da Filo no:
// lì ogni scaricamento si ferma comunque.
let uscendo = false;
const attiviIn = (scope) => Array.from(records.values())
  .filter((r) => scopeOf(r) === scope && (r.state === 'progressing' || r.state === 'paused'));

// Vero se la chiusura va fermata per chiedere; la domanda è già partita verso la barra della finestra.
function trattieniChiusura(win) {
  if (uscendo || !win || !win._filoIncognito || win._filoChiusuraDecisa) return false;
  const attivi = attiviIn(scopeOfWindow(win));
  if (!attivi.length) return false;
  // Senza una barra viva nessuno risponderebbe, e la finestra non si chiuderebbe più.
  try { if (win.webContents.isDestroyed() || win.webContents.isCrashed() || win.webContents.isLoading()) return false; } catch (_) { return false; }
  try { win.webContents.send('shell:download', { kind: 'chiusura', items: attivi.map(publicRecord) }); } catch (_) { return false; }
  return true;
}

function rispondiChiusura(win, scelta) {
  if (!win || win.isDestroyed?.() || !win._filoIncognito) return { ok: false, error: 'Questa finestra non sta chiudendo' };
  const scope = scopeOfWindow(win);
  for (const r of attiviIn(scope)) {
    if (scelta === 'annulla') cancel(r.id, scope);
    else if (r.state === 'paused') resume(r.id, scope);
  }
  win._filoChiusuraDecisa = true;
  setImmediate(() => { try { if (!win.isDestroyed()) win.close(); } catch (_) {} });
  return { ok: true };
}

// La sessione da cui riparte un «Riprova»: quella dello scaricamento, o dopo un riavvio quella del suo ambito.
function sessioneDi(rec) {
  if (rec._sessione) return rec._sessione;
  try {
    const { session } = electron();
    const scope = scopeOf(rec);
    return scope ? session.fromPartition(scope) : session.defaultSession;
  } catch (_) { return null; }
}

// Il nome con cui il file era arrivato la prima volta, senza il «(2)» e senza quello dato poi da Filo.
const nomeChiesto = (rec) => (rec && (rec._nome || rec.nomeOriginale || rec.filename)) || '';
const nomeNellIndirizzo = (u) => { try { return decodeURIComponent(new URL(u).pathname.split('/').pop() || ''); } catch (_) { return ''; } };

// Chiave ambito+indirizzo → voci che aspettano il loro will-download. Un tentativo che non parte entro il tempo torna
// «non riuscito», con «Riprova» di nuovo.
const riprove = new Map();
const RIPROVA_MS = 30_000;
const chiaveRiprova = (scope, url) => `${scope || ''}\n${url}`;

// Un «Riprova» annullato o tolto dall'elenco prima che il server rispondesse: quel will-download non scende.
function riprovaRitirata(scope, item) {
  let url = '';
  try { const c = item.getURLChain(); url = (Array.isArray(c) && c[0]) || item.getURL(); } catch (_) { return false; }
  const k = chiaveRiprova(scope, url);
  const coda = riprove.get(k);
  if (!coda || !coda.length) return false;
  if (!coda[0].id) return false;
  const rec = records.get(coda[0].id);
  if (rec && rec.state === 'progressing' && rec._riprovaTimer) return false;
  coda.shift();
  if (!coda.length) riprove.delete(k);
  return true;
}

// Una voce della coda è { id, origine }: `id` la riga che riparte («Riprova»), vuoto per una copia («Ri-scarica»), che
// nasce nuova ma prende pagina e paese da `origine`. Torna { vecchia, origine } o null.
function prendiRiprova(scope, url) {
  const k = chiaveRiprova(scope, url);
  const coda = riprove.get(k);
  if (!coda || !coda.length) return null;
  const { id, origine } = coda.shift();
  if (!coda.length) riprove.delete(k);
  if (!id) return { vecchia: null, origine };
  const vecchia = records.get(id);
  if (!vecchia) return null;
  if (vecchia._riprovaTimer) { clearTimeout(vecchia._riprovaTimer); vecchia._riprovaTimer = null; }
  return { vecchia, origine: vecchia };
}
const accoda = (scope, url, voce) => { const k = chiaveRiprova(scope, url); riprove.set(k, (riprove.get(k) || []).concat(voce)); return k; };

let rifaiStreaming = null;
function quandoRiprovaStreaming(fn) { rifaiStreaming = typeof fn === 'function' ? fn : null; }
let rifaiClip = null;
function quandoRiprovaClip(fn) { rifaiClip = typeof fn === 'function' ? fn : null; }

const PROXY_NON_DISPONIBILE_TEXT = 'Questo file arrivava da un altro paese, ma adesso quella connessione non è disponibile: per non mostrare al sito la tua, non l’ho riscaricato';

// L'indirizzo cliccato, prima dei rimandi: quello finale può essere firmato e scaduto (dopo un riavvio resta solo lui).
// '' se non è del web.
function indirizzoDaRifare(rec) {
  const u = /^https?:/i.test(String(rec._primo || '')) ? rec._primo : String(rec.url || '');
  return /^https?:/i.test(u) ? u : '';
}

// Un file si rifà come il clic che l'aveva fatto partire, per «Riprova» e «Ri-scarica»: dallo stesso indirizzo e paese
// (#2301.1). Lo scarica Chromium, che sa mettere in pausa e riprendere; il main prende i byte da sé solo dove serve la
// pagina (#1684.1): per un «Salva immagine come…», che li aveva presi così, o se il sito rifiuta il nuovo tentativo
// (ripiegaSullaPagina), perché a un download partito da qui Chromium toglie il Referer. `riusa`: la riga che riparte,
// vuoto per una copia nuova. Torna { ses, indirizzo } per lo scaricamento normale, { conPagina } o { errore }.
async function rifacimento(rec, riusa) {
  const indirizzo = indirizzoDaRifare(rec);
  if (!indirizzo) return { errore: 'Questo file non ha un indirizzo da cui riscaricarlo' };
  const scope = scopeOf(rec);
  const uscita = await require('./uscitaRifacimento').sessionePerRifare({ ses: sessioneDi(rec), url: indirizzo, paese: rec.paese || null, scope });
  if (uscita.rifiuto) return { errore: PROXY_NON_DISPONIBILE_TEXT };
  const ses = uscita.ses;
  if (!ses || typeof ses.downloadURL !== 'function') return { errore: 'Non sono riuscito a far ripartire lo scaricamento' };
  if (rec._perConto) {
    require('./riprovaConPagina').riprova({
      id: riusa, scope, ses, indirizzo, pagina: rec._pagina, nome: nomeChiesto(rec), paese: uscita.paese || rec.paese || null, perConto: rec._perConto,
      eraPagina: require('./riprovaConPagina').eraPagina(rec),
    });
    return { conPagina: true };
  }
  // Non rinominare `session`: la suite del server cerca questo nome (#3718).
  const session = ses;
  attachSession(session, { scope });
  return { ses, indirizzo };
}

// Il nuovo tentativo di Chromium è finito senza un byte, o con una pagina al posto del file: il sito l'ha rifiutato, e
// la stessa riga si rifà presentando la pagina da cui partiva il clic. Una volta: se fallisce anche così, la riga dice
// «non riuscito» con «Riprova».
function ripiegaSullaPagina(rec) {
  // Se il primo clic non diceva da dove arrivava, presentare la pagina direbbe al sito ciò che lei ha chiesto di tacere.
  if (!rec._rifatto || !PrimoClic.qualcosaDaPresentare(rec._presentata) || rec.receivedBytes > 0 || rec._cancelled) return false;
  const indirizzo = indirizzoDaRifare(rec);
  if (!indirizzo || !rec._sessione) return false;
  require('./riprovaConPagina').riprova({
    id: rec.id, scope: scopeOf(rec), ses: rec._sessione, indirizzo, pagina: rec._pagina, nome: nomeChiesto(rec), paese: rec.paese || null, eraPagina: rec._eraPagina,
    presentata: rec._presentata,
  });
  return true;
}

// Sincrona per video e clip, che ripartono subito; una promessa per un file, che prima sceglie da dove uscire.
function riprova(id, scope = '') {
  const rec = recordIn(id, scope);
  if (!rec) return { ok: false, error: 'Questo scaricamento non è più nell’elenco', ...elenco(scope) };
  // Un secondo clic mentre il primo sta già ripartendo non è un errore da dire.
  if (rec._rifacendo || rec._riprovaTimer || liveManual.has(rec.id) || (liveItems.has(rec.id) && rec.state === 'progressing')) return { ok: true, ...elenco(scope) };
  // Un video in streaming non ha un file da riscaricare: si rifà il salvataggio dalla pagina (#1488), anche da una
  // voce riuscita («Ri-scarica»), che resta com'è mentre ne nasce una nuova.
  // Una clip (#3076) si ritaglia dal video coi suoi tempi: riscaricare l'indirizzo darebbe la pagina del sito.
  if ((rec.via === 'streaming' || rec.via === 'clip') && !nonFinito(rec)) {
    const rifai = rec.via === 'clip' ? (rec.clip && rifaiClip) : rifaiStreaming;
    if (!rifai || !require('../../shared/azioniScaricamento').rifacibile(rec)) {
      return { ok: false, error: 'Questo video non ha un indirizzo da cui salvarlo di nuovo', ...elenco(scope) };
    }
    rifai({
      id: rec.state === 'completed' ? '' : rec.id, url: rec.url, filename: rec.filename, scope: rec._scope || scope || '',
      sessione: rec._sessione || null, paese: rec.paese || null, ...(rec.clip ? { clip: rec.clip } : {}), ...(rec._perConto ? { perConto: rec._perConto } : {}),
    });
    return { ok: true, ...elenco(scope) };
  }
  if (rec.state !== 'interrupted' && rec.state !== 'cancelled') {
    return { ok: false, error: 'Questo scaricamento non è fallito', ...elenco(scope) };
  }
  return riprovaFile(rec, scope);
}

async function riprovaFile(rec, scope) {
  rec._rifacendo = true;
  let fatto;
  try { fatto = await rifacimento(rec, rec.id); } finally { rec._rifacendo = false; }
  const { errore, ses, indirizzo, conPagina } = fatto;
  if (errore) return { ok: false, error: errore, ...elenco(scope) };
  if (conPagina) return { ok: true, ...elenco(scope) };
  // Tolta dall'elenco mentre si sceglieva da dove uscire: niente da far ripartire.
  if (records.get(rec.id) !== rec || (rec.state !== 'interrupted' && rec.state !== 'cancelled')) return { ok: true, ...elenco(scope) };
  const k = accoda(scope, indirizzo, { id: rec.id, origine: rec });
  // La riga riparte subito: il server può metterci un attimo a rispondere, e un clic senza effetto sembra rotto.
  Object.assign(rec, { state: 'progressing', receivedBytes: 0, totalBytes: 0, endedAt: null, paused: false, canResume: false, nota: '' });
  rec._campioni = [];
  rec._filoEsito = null;
  rec._riprovaTimer = setTimeout(() => {
    rec._riprovaTimer = null;
    const coda = riprove.get(k);
    if (coda) { const i = coda.findIndex((v) => v.id === rec.id); if (i >= 0) coda.splice(i, 1); if (!coda.length) riprove.delete(k); }
    if (!records.has(rec.id) || liveItems.has(rec.id) || rec.state !== 'progressing') return;
    rec.state = 'interrupted';
    rec.endedAt = new Date().toISOString();
    persist();
    broadcast('error', rec);
    avvisaNonRiuscito(rec);
  }, RIPROVA_MS);
  persist();
  broadcast('progress', rec);
  try {
    ses.downloadURL(indirizzo);
  } catch (_) {
    clearTimeout(rec._riprovaTimer); rec._riprovaTimer = null;
    prendiRiprova(scope, indirizzo);
    rec.state = 'interrupted';
    rec.endedAt = new Date().toISOString();
    persist();
    broadcast('error', rec);
    return { ok: false, error: 'Non sono riuscito a far ripartire lo scaricamento', ...elenco(scope) };
  }
  return { ok: true, ...elenco(scope) };
}

// «Ri-scarica»: una copia nuova, rifatta come «Riprova», nella sessione da cui era arrivato (un file dell'incognito resta
// lì), qualunque superficie lo chieda: la shell non ha la sessione della finestra (#2817.1).
function riscarica(id, scope = '') {
  const rec = recordIn(id, scope);
  if (!rec) return { ok: false, error: 'Questo scaricamento non è più nell’elenco', ...elenco(scope) };
  if (rec.via === 'streaming' || rec.via === 'clip') return riprova(id, scope);
  return riscaricaFile(rec, scope);
}

// Una copia che il server non fa mai partire non deve restare in coda a marcare il prossimo clic sullo stesso file.
// Torna come toglierla.
function accodaCopia(scope, indirizzo, origine) {
  const voce = { id: '', origine };
  const k = accoda(scope, indirizzo, voce);
  const togli = () => { const coda = riprove.get(k); const i = coda ? coda.indexOf(voce) : -1; if (i >= 0) coda.splice(i, 1); if (coda && !coda.length) riprove.delete(k); };
  setTimeout(togli, RIPROVA_MS).unref?.();
  return togli;
}

// «Salva file» (misc.js): come una copia di «Ri-scarica», col nome che la pagina dà al file; se il sito lo nega senza
// sapere da dove si arriva, si rifà dicendo quello che avrebbe detto il clic (`referer(verso)`).
function salvaDalMenu(wc, url, { scope = '', nome = '', referer }) {
  const togli = accodaCopia(scope, url, { url, _primo: url, _nome: nome, _dalMenu: { referer } });
  try { wc.downloadURL(url); } catch (e) { togli(); throw e; }
}

async function riscaricaFile(rec, scope) {
  const { errore, ses, indirizzo, conPagina } = await rifacimento(rec, '');
  if (errore) return { ok: false, error: errore, ...elenco(scope) };
  if (conPagina) return { ok: true, ...elenco(scope) };
  const togli = accodaCopia(scope, indirizzo, rec);
  try {
    ses.downloadURL(indirizzo);
  } catch (_) {
    togli();
    return { ok: false, error: 'Non sono riuscito a riscaricarlo', ...elenco(scope) };
  }
  return { ok: true, ...elenco(scope) };
}

// #588.8 — un file scaricato si trascina come da una cartella del sistema: su un campo per caricare file di un sito,
// nella chat di Filo, sul desktop. `wc` è la superficie da cui parte il trascinamento.
async function trascina(wc, id, scope = '') {
  const rec = recordIn(id, scope);
  const p = percorsoDi(id, scope);
  if (!rec || !p) return { ok: false, error: 'Questo file non è ancora sul computer' };
  forgetExists(p);
  if (!fileExists(p)) { broadcast('missing', rec); return { ok: false, missing: true, error: MISSING_TEXT }; }
  try {
    const icon = await require('./aiutoDocumenti').iconaDi(p);
    wc.startDrag({ file: p, icon });
    return { ok: true };
  } catch (_) {
    return { ok: false, error: 'Non sono riuscito a prendere il file: aprilo dalla sua cartella e trascinalo da lì' };
  }
}

async function init() {
  try { electron().app.on('before-quit', () => { uscendo = true; }); } catch (_) {}
  await loadHistory();
  // Nessuna attesa sopravvive a un riavvio (loadHistory le chiude): quello che
  // resta in quarantena è orfano, e un programma orfano non deve restare su
  // disco. Si svuota all'avvio, quando non può esserci niente di vivo dentro.
  try {
    const dir = quarantineDir();
    for (const nome of fs.readdirSync(dir)) {
      try { fs.rmSync(path.join(dir, nome), { recursive: true, force: true }); } catch (_) {}
    }
  } catch (_) {}
  try { attachSession(electron().session.defaultSession); } catch (_) {}
}

// ─── API per gli handler IPC (comandi dalla shell) ─────────────────────────
function list(scope = '') { return listRecords(scope); }

// Un file che sta scendendo adesso, in qualunque finestra: il precarico dei link a schermo gli lascia la rete (#1985).
function scaricaInCorso() {
  for (const r of records.values()) if (r && r.state === 'progressing') return true;
  return false;
}

function clearCompleted(scope = '') {
  for (const [id, rec] of records) {
    if (scopeOf(rec) === scope && !nonFinito(rec)) records.delete(id);
  }
  // Tolte senza evento: la lista che lo dice è più nuova di ogni altra già partita.
  revisione++;
  persist();
  return listRecords(scope);
}

const { tolto, rimetti } = require('./scaricamentoTolto')({ records, scopeOf, elenco, persist, broadcast, riprova, shellToast, shortName });

function remove(id, scope = '') {
  if (!recordIn(id, scope)) return listRecords(scope);
  const daRifare = nonFinito(records.get(id));
  // Un download in corso non si "rimuove" dalla lista: prima lo si annulla.
  // Vale per entrambi i cammini, nativo e "a mano".
  if (liveItems.has(id)) { try { liveItems.get(id).cancel(); } catch (_) {} }
  if (liveManual.has(id)) { try { liveManual.get(id).cancel(); } catch (_) {} }
  // Togliere dall'elenco una voce in attesa È una risposta: il programma in
  // quarantena se ne va con lei, invece di restare su disco senza più nessuno
  // che possa deciderne la sorte (#588).
  const rec = records.get(id);
  if (rec) rimuoviQuarantena(rec);
  records.delete(id);
  liveItems.delete(id);
  liveManual.delete(id);
  persist();
  // La barra in alto deve saperlo: una domanda «scaricarlo?» ancora a schermo
  // per questa voce si ritira (#588).
  if (rec) {
    broadcast('removed', rec);
    tolto(rec, daRifare, scope);
  }
  return listRecords(scope);
}

// Messaggio unico: barra in alto e pagina elenco devono dirlo con le stesse parole.
const MISSING_TEXT = 'Il file non c’è più: forse è stato spostato o cancellato';
const MISSING_FOLDER_TEXT = 'La cartella non c’è più: forse è stata spostata o cancellata';
const CERCATO_TROPPO_TEXT = 'Il file non è più dov’era, e non l’ho trovato nelle cartelle solite';

// #473 — un file spostato si cerca al clic, prima di dirlo sparito: trovato, la voce punta al posto nuovo e l'avviso
// dice dove. Risolve true se il file ora c'è, false se no, 'scaduto' se la ricerca ha passato il tetto.
function ritrova(rec) {
  if (!rec || rec.state !== 'completed' || !rec.savePath) return Promise.resolve(false);
  if (rec._cercando) return rec._cercando;
  const prima = rec.savePath;
  const R = require('./ritrovaFile');
  let app = null;
  try { app = electron().app; } catch (_) {}
  const solite = app ? R.radiciSolite(app) : [];
  const dov = path.dirname(prima);
  const nota = solite.find((r) => stessoPercorso(r.dir, dov));
  const radici = [{ dir: downloadsDir(), nome: 'Download' }, { dir: dov, nome: nota ? nota.nome : path.basename(dov) }, ...solite];
  rec._cercando = R.cerca(path.basename(prima), rec.totalBytes || rec.receivedBytes, radici).then((esito) => {
    rec._cercando = null;
    if (!esito.trovato) return esito.scaduto ? 'scaduto' : false;
    // Mentre si cercava la voce può essere stata tolta, o il file rimesso dov'era.
    if (!records.has(rec.id) || rec.savePath !== prima) return fileExists(rec.savePath);
    forgetExists(prima);
    rec.savePath = esito.trovato;
    rec.filename = path.basename(esito.trovato);
    forgetExists(esito.trovato);
    persist();
    broadcast('renamed', rec);
    shellToast(`Trovato in ${esito.dove}: ${shortName(rec.filename)}`, { durationSec: 8, tipo: 'file_ritrovato', indirizzo: rec.url }, scopeOf(rec));
    return true;
  }, () => { rec._cercando = null; return false; });
  return rec._cercando;
}

// #588 — risposta alla domanda "questo programma lo scarico?". `allow` viene da
// un clic dell'utente: un no cancella il file dalla quarantena, un sì lo fa
// proseguire (o lo sposta subito, se i byte sono già tutti arrivati).
function confirmDownload(id, allow, scope = '') {
  const rec = recordIn(id, scope);
  if (!rec || rec.state !== 'pending') {
    return { ok: false, error: 'Questo scaricamento non aspetta più una risposta', ...elenco(scope) };
  }
  if (!rec._piuFile) contaProgramma(rec, allow ? 'scaricato' : 'rifiutato');
  // «Salva immagine come»: i byte e il file li muove chi l'ha chiesto, che aspetta questa risposta (#1311).
  const manual = liveManual.get(id);
  if (manual && manual.rispondi) { manual.rispondi(!!allow); return { ok: true, ...elenco(scope) }; }
  if (!allow) {
    const item = liveItems.get(id);
    rec._final = true;   // il 'done' che segue cancel() non deve riscrivere l'esito
    if (rec._stallTimer) { clearTimeout(rec._stallTimer); rec._stallTimer = null; }
    if (rec._resumeTimer) { clearTimeout(rec._resumeTimer); rec._resumeTimer = null; }
    if (item) { try { item.cancel(); } catch (_) {} }
    liveItems.delete(id);
    rimuoviQuarantena(rec);
    rec.state = 'cancelled';
    rec.savePath = '';
    rec.paused = false;
    rec.canResume = false;
    rec.endedAt = new Date().toISOString();
    persist();
    broadcast('error', rec);
    contaFine(rec);
    return { ok: true, ...elenco(scope) };
  }
  if (rec._arrivato) { completa(rec); return { ok: true, ...elenco(scope) }; }
  // Ancora in corso: prosegue come un download qualsiasi, e il file esce dalla
  // quarantena quando arriva in fondo (completa()).
  rec.state = 'progressing';
  persist();
  broadcast('progress', rec);
  return { ok: true, ...elenco(scope) };
}

// Chi ha servito i byte: in un record nativo `url` è già l'ultimo indirizzo,
// in uno «a mano» è il primo e l'ultimo sta in `servedBy`.
// Dato l'indirizzo intero quando c'è: su una piattaforma il percorso dice di quale utente è il file (#1427).
function servitoDi(rec) {
  if (rec._servito) return rec._servito;
  try { if (rec.servedBy && ESE().sito(rec.url) !== rec.servedBy) return rec.servedBy; } catch (_) {}
  return String(rec.url || rec.servedBy || '');
}
// Il sito cliccato, con l'indirizzo intero quando ce n'è uno di quel sito (dopo un riavvio il primo non c'è più, l'ultimo
// sì). Un `data:` non porta il sito, che allora è quello della pagina.
function cliccatoDi(rec) {
  if (rec.siteUncertain) return rec.site;
  for (const u of [rec._primo, rec.url]) {
    try { if (u && ESE().sito(u) === rec.site) return u; } catch (_) {}
  }
  return rec.site;
}

// Da qualunque superficie (avviso, carta della home, pagina), l'apertura entra nel filo com'è andata (#1561).
function openFile(id, opts, scope = '') {
  const rec = recordIn(id, scope);
  const r = apriScaricato(rec, opts);
  if (!rec) return r;
  const segna = (x) => {
    try { require('./accaduti').fileAperto({ scaricamento: String(rec.id), file: String(rec.filename || '') }, x, { incognito: !!scope }); } catch (_) {}
    return x;
  };
  return r && typeof r.then === 'function' ? r.then(segna) : segna(r);
}
function apriScaricato(rec, opts) {
  if (!rec) return { ok: false, error: 'Questo scaricamento non è più nell’elenco' };
  if (rec.state === 'pending') {
    return { ok: false, error: `Questo ${rec._piuFile ? 'file' : 'programma'} non è ancora sul computer. Rispondi prima all’avviso` };
  }
  // Guarda il disco PRIMA di tentare (vedi nota su fileExists): l'esito
  // dell'apertura non è affidabile su tutte le piattaforme.
  forgetExists(rec.savePath);
  if (!rec.savePath || !fileExists(rec.savePath)) {
    const sparito = (scaduto) => {
      // La voce è appena diventata «sparita»: le superfici aperte la attenuano senza ricaricare.
      broadcast('missing', rec);
      return { ok: false, missing: true, error: scaduto ? CERCATO_TROPPO_TEXT : MISSING_TEXT };
    };
    if (rec.state !== 'completed' || !rec.savePath) return sparito(false);
    return ritrova(rec).then((c) => (c === true ? apriScaricato(rec, opts) : sparito(c === 'scaduto')));
  }
  // Un testo o uno script si legge nel lettore (#3493): lì aprirlo non lo esegue, e la domanda non serve.
  if (!(opts && (opts.confirmed || opts.fuori))) {
    return nelLettore(rec, { prova: false }).then((si) => (si ? { ok: true, lettore: true } : apriScaricato(rec, { ...opts, fuori: true })));
  }
  // #588 — l'UNICA porta verso shell.openPath: aprire un programma è eseguirlo,
  // e qui non si passa senza una seconda risposta. Il gate sta nel main perché
  // le superfici che offrono "Apri file" sono tre (avviso, barra, pagina) e una
  // regola per porta sarebbe una porta dimenticata.
  if (rec.exe && !(opts && opts.confirmed) && chiedeConferma(cliccatoDi(rec), rec.siteUncertain, servitoDi(rec))) {
    let text = `«${rec.filename}» è un programma: aprirlo vuol dire eseguirlo.`;
    let title = 'Aprire un programma?';
    let parti = null;
    try {
      text = ESE().testoApri(rec.filename, rec.site, rec.siteUncertain, rec.servedBy);
      parti = ESE().partiApri(rec.filename, rec.site, rec.siteUncertain, rec.servedBy);
      title = ESE().titoloApri(rec.filename);
    } catch (_) {}
    contaProgramma(rec, 'conferma');
    return { ok: false, needsConfirm: true, exe: true, title, text, parti };
  }
  // Aperto col sì alla domanda di prima: un «no» non arriva fin qui (si chiude, o si apre la cartella).
  if (rec.exe && opts && opts.confirmed && chiedeConferma(cliccatoDi(rec), rec.siteUncertain, servitoDi(rec))) contaProgramma(rec, 'aperto');
  if (globalThis.SN_FOGLIO_LETTURA?.eFoglio(rec.savePath)) {
    return require('./fogli').apriDaiDownload(rec.savePath, scopeOf(rec)).then((si) => (si ? { ok: true } : fuoriDaiFogli(rec, opts)), () => fuoriDaiFogli(rec, opts));
  }
  if (!(opts && opts.colProgramma) && require('./documentiAperti').eDocumento(rec.savePath)) {
    return require('./documentiScaricati').apri(rec, scopeOf(rec)).then((r) => (r.ok ? r : { ok: false, error: r.frase }));
  }
  // Un video si apre nel lettore di Filo (#3491), nella sua finestra; se lì non si può, col programma del computer.
  if (!rec.exe && globalThis.SN_LETTORE_VIDEO?.eVideo(rec.savePath)) {
    return require('./lettoreVideo').apriScaricato(rec.savePath, scopeOf(rec)).catch(() => false).then((si) => (si ? { ok: true } : fuoriDaiFogli(rec, { win: opts && opts.win })));
  }
  return fuoriDaiFogli(rec, opts);
}

function fuoriDaiFogli(rec, opts) {
  // Un audio si apre nel lettore di Filo (#3492), anche la registrazione col solo microfono; una foto nel suo (#3489).
  const inScheda = (p) => {
    try { if (require('./lettoreAudio').apriFile(p, { incognito: !!scopeOf(rec) })) return true; } catch (_) {}
    return !!(opts && opts.inScheda && opts.inScheda(p));
  };
  const r = require('./archivi/daScaricamento').apriVoce(rec, { ...opts, inScheda }, provenienza(rec), (p) => electron().shell.openPath(p));
  // Se nessun programma lo apre e dentro è testo, si legge nel lettore.
  return r && typeof r.then === 'function' ? r.then(async (x) => (x.ok || !(await nelLettore(rec)) ? x : { ok: true, lettore: true })) : r;
}

// Da dove è arrivato un file, per la domanda sui programmi che contiene: come per un programma scaricato da solo.
const provenienza = (rec) => ({ id: String(rec.id), sito: cliccatoDi(rec), incerto: !!rec.siteUncertain, servito: servitoDi(rec) });

// Cancellato un file, un altro può prenderne il nome da un altro sito: vale l'ultimo arrivato.
function provenienzaDi(percorso, scope = '') {
  let ultimo = null;
  for (const rec of records.values()) {
    if (scopeOf(rec) !== scope || !rec.savePath || !stessoPercorso(rec.savePath, percorso)) continue;
    if (!ultimo || String(rec.startedAt || '') > String(ultimo.startedAt || '')) ultimo = rec;
  }
  return ultimo && provenienza(ultimo);
}

function openFolder(id, scope = '', opts = {}) {
  const rec = recordIn(id, scope);
  if (!rec) return { ok: false, error: 'Questo scaricamento non è più nell’elenco' };
  if (!rec.savePath) return { ok: false, missing: true, error: MISSING_TEXT };
  forgetExists(rec.savePath);
  const here = fileExists(rec.savePath);
  if (!here && rec.state === 'completed' && !opts.cercato) {
    return ritrova(rec).then((c) => openFolder(id, scope, { cercato: true, scaduto: c === 'scaduto' }));
  }
  if (!here) broadcast('missing', rec);
  try {
    if (here) { electron().shell.showItemInFolder(rec.savePath); return { ok: true }; }
    // Il file non c'è più ma la cartella spesso sì: aprirla è comunque il passo avanti che
    // l'utente cercava. Solo se manca anche quella non resta niente da aprire.
    const dir = path.dirname(rec.savePath);
    let dirThere = false;
    try { dirThere = fs.existsSync(dir); } catch (_) {}
    if (!dirThere) return { ok: false, missing: true, missingFolder: true, error: opts.scaduto ? CERCATO_TROPPO_TEXT : MISSING_FOLDER_TEXT };
    const r = electron().shell.openPath(dir);
    // ok:true + missing:true = «cartella aperta, ma il file dentro non c'è più»; `avviso` lo dice alle superfici.
    // Se la cartella c'è e il sistema non l'ha aperta è un'altra storia, e va detta com'è.
    const aperta = { ok: true, missing: true, avviso: `${opts.scaduto ? CERCATO_TROPPO_TEXT : 'Il file non c’è più'}: ho aperto la cartella dov’era` };
    const done = (msg) => (msg
      ? { ok: false, missing: true, error: 'Non è stato possibile aprire la cartella' }
      : aperta);
    if (r && typeof r.then === 'function') return r.then(done);
    return aperta;
  } catch (e) { return { ok: false, error: e?.message || 'apertura cartella fallita' }; }
}

function cancel(id, scope = '') {
  const rec = recordIn(id, scope);
  if (!rec) return { ok: true };
  // «Annulla» mentre un «Riprova» aspetta ancora la risposta del server: il tentativo non parte (riprovaRitirata).
  if (rec._riprovaTimer) {
    clearTimeout(rec._riprovaTimer); rec._riprovaTimer = null;
    rec.state = 'cancelled';
    rec.endedAt = new Date().toISOString();
    persist();
    broadcast('error', rec);
    return { ok: true };
  }
  const item = liveItems.get(id);
  if (item) { try { item.cancel(); } catch (_) {} }
  const manual = liveManual.get(id);
  if (manual) { try { manual.cancel(); } catch (_) {} }
  return { ok: true };
}
function pause(id, scope = '') {
  if (!recordIn(id, scope)) return { ok: true };
  const item = liveItems.get(id);
  if (item && !item.isPaused()) { try { item.pause(); } catch (_) {} }
  return { ok: true };
}
function resume(id, scope = '') {
  if (!recordIn(id, scope)) return { ok: true };
  const item = liveItems.get(id);
  if (item && item.canResume()) { try { item.resume(); } catch (_) {} }
  return { ok: true };
}

module.exports = {
  init,
  importa,
  HISTORY_LIMIT,
  rinominato,
  percorsoDi,
  provenienzaDi,
  chiedeConferma,
  scaricamentoDi,
  rimettiNome,
  riprovaNome,
  attachSession,
  forgetScope,
  scopeOfWindow,
  beginManual,
  // Per chi scarica i byte da sé: il file parziale va nella stessa cartella del download
  // nativo, così la rinomina finale è istantanea invece di una copia fra volumi.
  downloadsDir,
  uniquePath,
  safeName,
  marcaOrigine,
  list,
  scaricaInCorso,
  elenco,
  clearCompleted,
  remove,
  rimetti,
  confirmDownload,
  configureFromSettings,
  openFile,
  openFolder,
  cancel,
  pause,
  resume,
  riprova,
  riscarica,
  salvaDalMenu,
  quandoRiprovaStreaming,
  quandoRiprovaClip,
  trascina,
  trattieniChiusura,
  rispondiChiusura,
  // per i test
  _records: records,
  _isMissing: isMissing,
  _avanzamentoBarra: avanzamentoBarra,
  _forgetExists: forgetExists,
  MISSING_TEXT,
  _shortName: shortName,
  _publicRecord: publicRecord,
  _testoZoneIdentifier: testoZoneIdentifier,
  _valoreQuarantena: valoreQuarantena,
  _daRaccontare: daRaccontare,
  _nominaDaSolo: nominaDaSolo,
  DOWNLOAD_LUNGO_MS,
  PIU_FILE_IN_ATTESA,
};
