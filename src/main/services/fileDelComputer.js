// I file del computer che si aprono in una scheda (#1905): locali, esistenti, di un tipo che la scheda mostra.
// Vivono in una sessione loro, dove una pagina locale legge solo la cartella del file aperto e non legge altri file.
// Chi può chiederli lo decide chi chiama. Regole: patterns/un-file-del-computer-in-una-scheda-vive-in-una-sessione-sua.md.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('../../shared/foglioLettura.js');
require('../../shared/lettoreAudio.js');

const AUDIO = globalThis.SN_LETTORE_AUDIO.ESTENSIONI;
const PARTIZIONE = 'file-del-computer';

// I video si aprono nel lettore di Filo, che di un formato sconosciuto a Chromium prepara una copia (#3491).
require('../../shared/lettoreVideo.js');
const { ESTENSIONI: VIDEO, eVideo } = globalThis.SN_LETTORE_VIDEO;

// Quello che Chromium mostra da sé; il resto (Word, archivi, programmi) in una scheda diventerebbe uno scaricamento.
const VISIBILI = new Set([
  'html', 'htm', 'xhtml', 'svg', 'pdf', 'txt', 'log', 'json', 'xml',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif', 'apng',
  ...AUDIO, ...VIDEO,
]);
// Fra questi, quelli che hanno il loro posto nel lettore (#3493): la scheda li mostra solo se il lettore non li regge.
const TESTI_IN_SCHEDA = new Set(['txt', 'log', 'json', 'xml']);
// Archivi e documenti firmati: la loro pagina è quella del contenuto (#3496).
const CONTENITORI = Object.freeze(['zip', '7z', 'rar', 'p7m']);
// I tipi per cui Filo si offre al sistema come programma che li apre (#2871): in una scheda, audio, video, fogli e
// documenti nel loro lettore, i contenitori nella pagina del contenuto.
const OFFERTI_AL_SISTEMA = Object.freeze(['html', 'htm', 'xhtml', 'pdf', 'svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'docx', 'odt',
  ...AUDIO, ...VIDEO, ...globalThis.SN_FOGLIO_LETTURA.ESTENSIONI, ...CONTENITORI]);

// Una pagina del computer si mostra senza rete: carica solo file della sua concessione (servi), così quello che riesce
// a leggere non ha dove andare. Niente richieste di dati, worker né moduli inviati. I riquadri solo dalla concessione
// (#1905.13): la pagina non ne legge il contenuto, come i file accanto.
const LOCALI = 'file: data: blob:';
const CSP_DOCUMENTO = [
  "default-src 'none'",
  'frame-src file:',
  `script-src ${LOCALI} 'unsafe-inline' 'unsafe-eval'`,
  `style-src ${LOCALI} 'unsafe-inline'`,
  `img-src ${LOCALI}`,
  `media-src ${LOCALI}`,
  `font-src ${LOCALI}`,
  'connect-src data: blob:',
  "form-action 'none'",
].join('; ');
// Il lettore video prende i suoi byte da filo://video-aperto (#3491): solo il documento di un video, che non ha script suoi.
const CSP_VIDEO = CSP_DOCUMENTO.replace(`media-src ${LOCALI}`, `media-src ${LOCALI} filo://video-aperto`);
// Il contenuto dei file accanto resta chiuso come in un browser (tela sporca, regole CSS chiuse, errori senza testo)
// col fusibile dei privilegi file:// spento (scripts/lib/fusibili-electron.js), non con `sandbox`, che in Chromium non
// mostra più le immagini file:. `nosniff`: un .txt o un .json non gira come script né si applica come stile.
const RETE = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'];

const fileDi = (input) => globalThis.SN_URL_NAV.fileDiQuestoComputer(input);

// Il percorso sul disco di un indirizzo file: di questo computer, o null.
function percorsoDi(input) {
  const url = fileDi(input);
  if (!url) return null;
  let p;
  try { p = decodeURIComponent(new URL(url).pathname); } catch (_) { return null; }
  if (/^\/~(?:\/|$)/.test(p)) p = path.join(os.homedir(), p.slice(2));
  else if (/^\/[a-z]:(?:\/|$)/i.test(p)) p = p.slice(1);
  if (process.platform === 'win32') p = p.replace(/\//g, '\\');
  return path.isAbsolute(p) ? path.normalize(p) : null;
}

function indirizzoDi(percorso) {
  return require('node:url').pathToFileURL(percorso).href;
}

// Il titolo della scheda di un file (#1905.14): quello della pagina, o il nome del file quando la pagina non ne ha uno
// suo (un .txt, un HTML senza <title>), dove Chromium dà niente o l'indirizzo, anche codificato a metà («Fattura
// %2312.txt», #2886.2). Anche il titolo d'attesa di una scheda rimandata (tabs.js, titoloInAttesa) passa di qui.
function titoloDelFile(titolo, url) {
  const t = String(titolo || '').trim();
  const p = percorsoDi(url);
  const nome = p ? path.basename(p) : '';
  if (!nome) return t;
  const barre = (s) => s.replace(/\\/g, '/');
  const pieno = (s) => { try { return decodeURIComponent(s); } catch (_) { return s; } };
  let decodificato = String(url || '');
  try { decodificato = decodeURI(decodificato); } catch (_) {}
  // L'ultimo pezzo dell'indirizzo a ogni grado di decodifica: Chromium ne mostra uno qualunque.
  const coda = String(url || '').split('/').pop();
  const forme = [...new Set([nome, coda, pieno(coda), (() => { try { return decodeURI(coda); } catch (_) { return coda; } })()])].filter(Boolean);
  const indirizzo = !t || /^file:/i.test(t) || t === decodificato
    || [t, pieno(t)].some((x) => forme.includes(x) || (/[\\/]/.test(x) && forme.some((f) => barre(x).endsWith(`/${barre(f)}`))));
  return indirizzo ? nome : t;
}

// { ok: true, percorso, url, richiesto? } o { ok: false, motivo: 'rete'|'tipo'|'assente'|'cartella', percorso, ambigui? }.
// `richiesto`: il percorso scritto, quando non c'era e si è preso l'unico file dal nome quasi uguale.
async function giudica(input) {
  const scritto = percorsoDi(input);
  if (!scritto) return { ok: false, motivo: 'rete', percorso: String(input || '') };
  const DR = require('./documentRead');
  // Già lo stat contatterebbe l'altro computer (/net/<host> del Mac, unità di rete di Windows): la regola è quella di
  // comandi e documenti, non una copia.
  if (DR.percorsoDiRete(scritto)) return { ok: false, motivo: 'rete', percorso: scritto };
  let percorso = scritto;
  let st = null;
  try { st = await fs.promises.stat(percorso); } catch (_) {}
  if (!st) {
    // Un trattino diverso, un accento o una maiuscola: la stessa ricerca tollerante della lettura dei documenti.
    const alt = await DR.risolviTollerante(scritto);
    if (alt.path && !DR.percorsoDiRete(alt.path)) {
      try { st = await fs.promises.stat(alt.path); percorso = alt.path; } catch (_) {}
    }
    if (!st) return { ok: false, motivo: 'assente', percorso: scritto, ...(alt.ambigui.length > 1 ? { ambigui: alt.ambigui, tipoAmbigui: alt.tipo } : {}) };
  }
  const richiesto = percorso !== scritto ? { richiesto: scritto } : {};
  // #810.14 — un file interno di Filo (le chiavi) non si apre in una scheda che la chat poi leggerebbe.
  const DatiFilo = require('./datiFilo');
  if (DatiFilo.dentro(scritto) || DatiFilo.dentro(percorso)) return { ok: false, motivo: 'datiFilo', percorso, ...richiesto };
  if (st.isDirectory()) return { ok: false, motivo: 'cartella', percorso, ...richiesto };
  if (!VISIBILI.has(path.extname(percorso).slice(1).toLowerCase())) return { ok: false, motivo: 'tipo', percorso, ...richiesto };
  return { ok: true, percorso, url: indirizzoDi(percorso), ...richiesto };
}

// Il percorso compare in quello che l'utente ha scritto, con barre di qualunque verso, %20 o spazi, «~» per la casa.
function scrittoDallUtente(percorso, parole) {
  const norma = (s) => {
    let t = String(s || '');
    try { t = decodeURIComponent(t); } catch (_) { t = t.replace(/%20/gi, ' '); }
    return t.replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase();
  };
  const testo = norma(parole);
  const p = norma(percorso);
  if (!testo || !p) return false;
  const casa = norma(os.homedir());
  const forme = [p];
  if (casa && dentro(casa, p, { path: path.posix, stretto: true })) forme.push(`~/${path.posix.relative(casa, p)}`);
  return forme.some((f) => testo.includes(f));
}

// Una sessione per ogni cartella concessa, che resta sul disco: una pagina non legge le cartelle aperte da un'altra, e
// riaperta ritrova quello che aveva salvato per sé (#1905.5). `PARTIZIONE` da sola non concede niente.
const concessioni = new Map();
const { comeSulDisco: chiave } = require('./stessoPercorso');
const { dentro } = require('./dentroCartella');

// La cartella di casa (o una che la contiene) e la radice di un disco non si concedono intere: lì ci sono chiavi,
// profili e documenti che il file aperto non ha chiesto.
function cartellaTroppoLarga(cartella) {
  const c = chiave(cartella);
  if (path.parse(c).root === c) return true;
  const casa = chiave(path.normalize(os.homedir() || ''));
  return Boolean(casa) && dentro(c, casa);
}

// Quello che una pagina si porta dietro: immagini, stili, script, caratteri, media, altre pagine.
const RISORSE = new Set([...VISIBILI, 'css', 'js', 'mjs', 'wasm', 'webmanifest', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'map',
  'vtt', 'srt', 'jfif', 'tif', 'tiff']);
const NOMINA = /\b(?:src|href|data|poster|background|srcset|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))|url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)|@import\s+(?:"([^"]*)"|'([^']*)')/gi;
const LETTURA_MAX = 16 * 1024 * 1024;

// I file che una pagina in una cartella troppo larga nomina accanto a sé o sotto: solo questi, oltre a lei.
function nominati(percorso, cartella) {
  if (!/^(html?|xhtml|svg|xml)$/i.test(path.extname(percorso).slice(1))) return [];
  let testo = '';
  try {
    const fd = fs.openSync(percorso, 'r');
    try {
      const buf = Buffer.alloc(Math.min(fs.fstatSync(fd).size, LETTURA_MAX));
      testo = buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, 0));
    } finally { fs.closeSync(fd); }
  } catch (_) { return []; }
  const base = indirizzoDi(percorso);
  const cartelle = cartelleDi(cartella);
  const nellaCartella = (p) => cartelle.some((c) => dentro(c, p) && permessoNellaCartella(c, p));
  const fuori = [];
  for (const m of testo.matchAll(NOMINA)) {
    const valore = m.slice(1).find((v) => v != null) || '';
    for (const pezzo of /srcset/i.test(m[0]) ? valore.split(',') : [valore]) {
      const ref = pezzo.trim().split(/\s+/)[0].replace(/&amp;/g, '&');
      if (!ref || ref.startsWith('#')) continue;
      let p = null;
      try { p = percorsoDi(new URL(ref, base).href); } catch (_) {}
      if (!p) continue;
      const nome = chiave(p);
      const reale = chiave(vero(p));
      if (nellaCartella(nome) && nellaCartella(reale)) fuori.push(nome, reale);
    }
  }
  return fuori;
}

// Il percorso vero, coi collegamenti simbolici sciolti; quello dato se il file non c'è.
function vero(p) {
  try { return fs.realpathSync.native(p); } catch (_) { return p; }
}
const cartelleDi = (cartella) => [...new Set([chiave(cartella), chiave(vero(cartella))])];

// Sotto la cartella concessa: niente cartelle e file nascosti (.git, .ssh, .env), e solo tipi da pagina, così un file
// senza estensione con dentro HTML non si apre come pagina.
const nascosto = (cartella, p) => path.relative(cartella, p).split(/[\\/]/).some((s) => s.startsWith('.'));
function permessoNellaCartella(cartella, p) {
  return !nascosto(cartella, p) && RISORSE.has(path.extname(p).slice(1).toLowerCase());
}

// Il nome e il file vero devono stare tutti e due nella concessione: un «foto.png» che punta fuori non passa.
function permesso(c, percorso) {
  if (!c || !percorso) return false;
  const ok = (p) => c.file.has(p) || c.cartelle.some((d) => dentro(d, p) && permessoNellaCartella(d, p));
  return ok(chiave(percorso)) && ok(chiave(vero(percorso)));
}

// Cosa legge la pagina del file `percorso`: la sua cartella, o in una troppo larga solo lei e i file che nomina.
// Vale il percorso vero: la cartella col nome scritto e quella dove sta davvero (/var e /private/var del Mac).
function concessioneDi(percorso) {
  const cartella = path.dirname(percorso);
  const larga = cartellaTroppoLarga(cartella) || cartellaTroppoLarga(vero(cartella));
  return {
    cartelle: larga ? [] : cartelleDi(cartella),
    file: new Set([chiave(percorso), chiave(vero(percorso)), ...(larga ? nominati(percorso, cartella) : [])]),
    base: percorso,
    memoria: chiave(vero(larga ? percorso : cartella)),
  };
}

// La partizione dove le pagine di una concessione salvano le loro cose. In incognito vive nella finestra `finestra`, in
// memoria, e se ne va con lei.
function partizioneDi(c, finestra = '') {
  const nome = require('node:crypto').createHash('sha256').update(c.memoria).digest('hex').slice(0, 32);
  return finestra ? `${finestra}-${PARTIZIONE}-${nome}` : `persist:${PARTIZIONE}-${nome}`;
}

// La cartella si legge solo finché una sua pagina è aperta: chiusa l'ultima, la sessione non dà più niente.
const inUso = (s) => require('electron').webContents.getAllWebContents().some((wc) => !wc.isDestroyed() && wc.session === s);

// Ogni risposta, di qualunque tipo: un XML o un file senza estensione che Chromium riconosce come HTML eseguono script.
async function servi(partizione, req) {
  const percorso = percorsoDi(req.url);
  if (!inUso(sessioni.get(partizione)) || !permesso(concessioni.get(partizione), percorso)) return new Response('', { status: 403 });
  let r = null;
  // Un file che non c'è fa fallire il caricamento, non una pagina bianca: la scheda mostra «File non trovato» (#1905.3).
  try {
    // Audio e video a pezzi: con la risposta intera Chromium non trova la sorgente e il lettore resta fermo a zero.
    // Un contenitore che Chromium non conosce va detto video lo stesso, o la scheda lo scarica invece di aprirlo.
    r = await require('./rispostaAPezzi').risposta(req, percorso, eVideo(percorso) && !/\.(webm|ogv)$/i.test(percorso) ? { tipo: 'video/mp4' } : {});
    if (!r) r = await require('electron').net.fetch(req, { bypassCustomProtocolHandlers: true });
  } catch (_) {
    return Response.error();
  }
  const h = new Headers(r.headers);
  h.set('Content-Security-Policy', eVideo(percorso) ? CSP_VIDEO : CSP_DOCUMENTO);
  h.set('X-Content-Type-Options', 'nosniff');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

const sessioni = new Map();
function preparaSessione(partizione = PARTIZIONE) {
  if (sessioni.has(partizione)) return sessioni.get(partizione);
  const { session } = require('electron');
  const s = session.fromPartition(partizione);
  s.protocol.handle('file', (req) => servi(partizione, req));
  // Le pagine d'errore di Filo, come nelle altre sessioni delle schede.
  try { require('../protocol').registerFiloProtocolForSession(s); } catch (_) {}
  // Sotto la CSP, la rete della sessione è chiusa da sé: le richieste web si annullano, e quello che la CSP non vede
  // (preconnessioni, WebRTC per TCP) trova un proxy che non risponde. Unico ascolto onBeforeRequest: nient'altro qui.
  s.webRequest.onBeforeRequest({ urls: RETE }, (_d, cb) => cb({ cancel: true }));
  s.setProxy({ proxyRules: 'http://127.0.0.1:9', proxyBypassRules: '<-loopback>' }).catch(() => {});
  sessioni.set(partizione, s);
  return s;
}

// La sessione di un file senza concessione: Filo la serve lo stesso, e ogni file risponde 403, mai il disco intero.
function senzaConcessione() {
  preparaSessione(PARTIZIONE);
  return PARTIZIONE;
}

// Vero per una pagina della sessione di un file: lei e quello che apre restano senza rete, WebRTC compreso, che
// esce per UDP senza passare né dalla CSP né dal proxy (_applySecurity in tabs.js lo manda solo al proxy).
function inSessioneDiFile(wc) {
  try { return Boolean(wc && [...sessioni.values()].includes(wc.session)); } catch (_) { return false; }
}

// Il file della pagina «File non trovato» mostrata in `wc`, o null: vale solo nella sessione di un file, perché la
// pagina d'errore si può aprire anche altrove con un indirizzo qualunque (#1905.3).
function fileDellErrore(raw, wc) {
  const NE = globalThis.SN_NET_ERROR;
  if (!NE || !NE.isErrorPageUrl(raw) || !inSessioneDiFile(wc)) return null;
  const p = NE.parse(raw);
  return (p && p.file) || null;
}

// «Riprova» della pagina «File non trovato»: Chromium non lascia andare da filo: a file:, quindi la pagina chiede sé
// stessa con `riprova=1` e il main carica il file (tabs.js, will-navigate). → il file da caricare, o null.
function riprovaDellErrore(corrente, url, wc) {
  const file = fileDellErrore(corrente, wc);
  if (!file || fileDellErrore(url, wc) !== file) return null;
  try { return new URL(url).searchParams.get('riprova') === '1' ? file : null; } catch (_) { return null; }
}

// Perché la scheda non ha caricato il suo file: 'assente' (spostato, cancellato) o 'illeggibile' (c'è, ma non si apre).
function motivoDelFileNonCaricato(url) {
  const p = percorsoDi(url);
  return p && fs.existsSync(p) ? 'illeggibile' : 'assente';
}

// Da chiamare prima di caricare il file, da ogni strada che lo apre: dà la partizione della scheda nuova, o null.
// `come`: la partizione della scheda da cui viene (collegamento, copia); se quella legge il file, la nuova legge lo stesso.
// `base`: il file da cui la scheda chiusa aveva la concessione (baseDi), che riaperta riprende se copre il file (#1905.11).
// `finestra`: la partizione della finestra incognito che lo apre, '' in una normale.
function concedi(input, { come = null, base = null, finestra = '' } = {}) {
  const percorso = percorsoDi(input);
  if (!percorso || require('./documentRead').percorsoDiRete(percorso)) return null;
  const c = concessionePer(percorso, { madre: come ? concessioni.get(come) : null, base });
  const partizione = partizioneDi(c, finestra);
  // Un'altra scheda può già usarla, arrivata per un altro nome della stessa cartella: tiene quello che leggeva.
  const prima = concessioni.get(partizione);
  concessioni.set(partizione, prima
    ? { ...c, cartelle: [...new Set([...c.cartelle, ...prima.cartelle])], file: new Set([...c.file, ...prima.file]) } : c);
  if (finestra) require('./cookies').nasceNellIncognito(partizione, finestra);
  preparaSessione(partizione);
  return partizione;
}

// Quella della madre se legge il file, quella della base se lo copre, altrimenti la sua: mai più larga di una delle tre.
function concessionePer(percorso, { madre = null, base = null } = {}) {
  if (madre && permesso(madre, percorso)) return madre;
  const pb = base ? percorsoDi(base) : null;
  if (pb && pb !== percorso && !require('./documentRead').percorsoDiRete(pb)) {
    const daBase = concessioneDi(pb);
    if (permesso(daBase, percorso)) return daBase;
  }
  return concessioneDi(percorso);
}

// Il file da cui viene la concessione, se non è `url` stesso: chiusa, la scheda lo ricorda (pila, archivio, sessione
// salvata) e riaperta vede ancora la cartella dell'indice, e Indietro ci torna.
function baseDella(c, url) {
  if (!c || !c.base) return null;
  const p = percorsoDi(url);
  return p && chiave(p) === chiave(c.base) ? null : indirizzoDi(c.base);
}
const baseDi = (partizione, url) => baseDella(partizione ? concessioni.get(partizione) : null, url);

// Un collegamento da un file aperto a un altro che la sua scheda può leggere si segue come sul web.
function concessoDaLink(partizione, input) {
  return permesso(concessioni.get(partizione), percorsoDi(input));
}

// Perché un collegamento da un file aperto non si segue, quando non è la sicurezza (#1905.15): sta nella cartella che
// la scheda legge, ma è una cartella, un tipo che la scheda non mostra, o non c'è. null: resta fermato per sicurezza.
const motivoDaLink = (partizione, input) => motivoNella(concessioni.get(partizione), input);
function motivoNella(c, input) {
  const p = percorsoDi(input);
  if (!c || !p) return null;
  const nella = (x) => c.cartelle.some((d) => dentro(d, x) && !nascosto(d, x));
  if (!nella(chiave(p)) || !nella(chiave(vero(p)))) return null;
  let st = null;
  try { st = fs.statSync(p); } catch (_) {}
  if (!st) return { motivo: 'assente', percorso: p };
  return { motivo: st.isDirectory() ? 'cartella' : 'tipo', percorso: p };
}

// L'avviso di un file che non si apre in una scheda, da ogni strada: un documento che la scheda non mostra porta
// «Apri col suo programma», che passa dalla porta del bottone in chat (handlers/file.js).
function avvisaNonAperto(win, g) {
  const a = require('./indirizzoFermato').avvisoFileNonAperto(g);
  const programma = g.motivo === 'tipo' && require('./documentiTesto').apribileColProgramma(g.percorso);
  const actions = programma ? [{ label: 'Apri col suo programma', apriFile: g.percorso }] : undefined;
  try { win.webContents.send('shell:toast', { text: a.testo, opts: { unica: a.chiave, tipo: 'indirizzo_fermato', actions } }); } catch (_) {}
}

/**
 * Il lettore di Filo per un file che la scheda non mostra da sé, che stia sul disco o dentro un archivio (#3496): una
 * funzione (percorso, win, { avvisa }) → { ok, motivo?, frase? }, o null se il file tocca al suo programma. Decide il
 * nome. Un lettore nuovo si aggiunge qui. `inFilo`: anche per chi ha spento l'apertura dei documenti in Filo.
 */
async function lettoreDi(percorso, { inFilo = false } = {}) {
  const Fogli = require('./fogli');
  const no = (e) => ({ ok: false, motivo: 'altro', frase: 'Filo non riesce ad aprire questo file. Riprova.', ...e });
  if (await Fogli.inFilo(percorso)) return async (p, win, { avvisa = false } = {}) => ((await Fogli.apriInSchede([p], win, { avvisa })) ? { ok: true } : no());
  const Documenti = require('./documentiAperti');
  if (!Documenti.eDocumento(percorso) || !(inFilo || await Documenti.siApronoQui())) return null;
  return async (p, win, { avvisa = false } = {}) => {
    const r = await Documenti.apriInSchede([p], win, { avvisa });
    return r.aperti.length ? { ok: true } : no(r.errori[0]);
  };
}

// Un file che una scheda non mostra: un foglio va dove dice fogli.js (#3495), un archivio o un file sconosciuto ha la sua
// pagina (#3496); per il resto l'avviso. Chi chiama ha già controllato che c'è il gesto dell'utente.
async function apriOAvvisa(win, g, opzioni = {}) {
  if (await diFoglio({ ok: false, ...g })) return { ok: (await require('./fogli').apriInSchede([g.percorso], win, { avvisa: true })) > 0 };
  if (g.motivo === 'tipo') {
    const r = await require('./archivi/contenuto').apri(g.percorso, win, opzioni);
    if (r.ok) return r;
    if (r.motivo !== 'programma') {
      try { win.webContents.send('shell:toast', { text: r.frase || 'Il file non si è aperto. Riprova.', opts: { unica: `file:${g.percorso}`, tipo: 'indirizzo_fermato' } }); } catch (_) {}
      return { ok: false, motivo: r.motivo };
    }
  }
  avvisaNonAperto(win, g);
  return { ok: false, motivo: g.motivo };
}

// Un file chiesto da un clic dell'utente su una pagina di Filo (il collegamento in chat, il filo della home): si apre,
// o un avviso dice perché no. Chi chiama ha già controllato pagina e gesto. `inFilo`: l'utente l'ha dato a Filo, e un
// documento resta qui anche con «Aprili in Filo» spento. `ancora`: il punto del file («#t=90»). { ok, motivo? }.
async function apriDaUnClic(win, url, { inFilo = false, attiva = true, ancora = '', nuova = false } = {}) {
  const g = await giudica(url);
  // `nuova`: la cartella in una scheda sua anche con la home davanti.
  if (g.motivo === 'cartella') return { ok: await require('./cartelle/apri').cartella(g.percorso, win, { nuova }) };
  const lettore = !g.ok && g.motivo === 'tipo' ? await lettoreDi(g.percorso, { inFilo }) : null;
  if (lettore) return lettore(g.percorso, win, { avvisa: true });
  if (diDocumento(g)) return require('./documentiAperti').apriDaCollegamento(g.percorso, win);
  if (await perIlLettore(g)) {
    const r = await require('./fileCodice').apriInSchede([g.percorso], win, { avvisa: !g.ok });
    if (r.aperti.length) return { ok: true };
    if (!g.ok) return { ok: false, motivo: (r.errori[0] || {}).motivo || 'tipo' };
  }
  if (!g.ok) return apriOAvvisa(win, g);
  // «fattura.pdf» vuota, o che è un'altra cosa: il lettore del nome mostrerebbe una pagina bianca.
  if (await require('./archivi/riconosci').nomeBugiardo(g.percorso)) return apriOAvvisa(win, { motivo: 'tipo', percorso: g.percorso }, { forza: true });
  return { ok: !!win._filoTabs.openTab(g.url + ancora, { activate: attiva, fileDelComputer: true, origine: { tipo: 'filo', gesto: true } }) };
}

const siMostra = (percorso) => VISIBILI.has(path.extname(String(percorso || '')).slice(1).toLowerCase());
function daSistemaInScheda(percorso) {
  const e = path.extname(String(percorso || '')).slice(1).toLowerCase();
  return (VISIBILI.has(e) && !TESTI_IN_SCHEDA.has(e)) || require('./documentiAperti').eDocumento(String(percorso || ''));
}

// I file dati a Filo dal sistema o lasciati sulla barra laterale, nell'ordine in cui arrivano: in una scheda con le
// regole della chat (#2871), o nel lettore. Chi chiama ha la finestra.
async function apriDalSistema(percorsi, win) {
  for (const p of Array.isArray(percorsi) ? percorsi : []) {
    try {
      // Un audio che Filo non sa suonare lo dice l'avviso, col suo programma: come testo sarebbe rumore.
      if (daSistemaInScheda(p) || globalThis.SN_FOGLIO_LETTURA.eFoglio(p) || globalThis.SN_LETTORE_AUDIO?.eAudioMuto(p)) { await apriDaUnClic(win, indirizzoDi(p), { inFilo: true }); continue; }
      if ((await giudica(indirizzoDi(p))).motivo === 'cartella') { await apriDaUnClic(win, indirizzoDi(p), { nuova: true }); continue; }
      const g = { motivo: 'tipo', percorso: String(p) };
      const r = await perIlLettore(g) ? await require('./fileCodice').apriInSchede([p], win, { avvisa: false }) : null;
      if (r && r.aperti.length) continue;
      // Il sistema l'ha già dato a Filo: il resto si riconosce dal contenuto, e va alla pagina che lo spiega invece che
      // a un rimando al suo programma. Un vecchio .doc ha già il suo avviso, che dice cosa apre Filo (#3494).
      if (siMostra(p)) await apriDaUnClic(win, indirizzoDi(p));
      else await apriOAvvisa(win, g, { forza: !require('./indirizzoFermato').fraseFormatoVecchio(p) });
    } catch (e) { console.warn('[Filo] file dal sistema non aperto:', e?.message || e); }
  }
}

const TESTA_PROVA = 64 * 1024;
async function sembraTesto(percorso) {
  let fh = null;
  try {
    fh = await fs.promises.open(percorso, 'r');
    const buf = Buffer.alloc(TESTA_PROVA);
    const { bytesRead } = await fh.read(buf, 0, TESTA_PROVA, 0);
    return bytesRead > 0 && require('./fileCodiceFormato').decodifica(buf.subarray(0, bytesRead)).ok;
  } catch (_) { return false; } finally { if (fh) await fh.close().catch(() => {}); }
}

// Un foglio di calcolo o un CSV che Filo apre, nel lettore o come testo (#3495, fogli.js).
async function diFoglio(g) {
  return !!(g && !g.ok && g.motivo === 'tipo' && g.percorso) && require('./fogli').inFilo(g.percorso);
}

// Il lettore dei file di testo e di codice (#3493), una regola per ogni strada: i tipi che conosce; un tipo ignoto se
// dentro è testo (`prova`), purché non abbia un programma suo. Una pagina HTML e un SVG restano pagina e immagine.
async function nelLettore(percorso, { prova = true } = {}) {
  const e = path.extname(String(percorso || '')).slice(1).toLowerCase();
  if (TESTI_IN_SCHEDA.has(e)) return true;
  // Un .p7m in base64 sembra testo: mostrerebbe la firma, non il documento.
  if (VISIBILI.has(e) || CONTENITORI.includes(e)) return false;
  const L = globalThis.SN_LINGUAGGI_CODICE;
  if (L.riconosci(percorso).codice || L.LINGUE.testo.ext.includes(e)) return true;
  if (require('./documentiTesto').apribileColProgramma(percorso)) return false;
  if ((!prova && e) || !(await sembraTesto(percorso))) return false;
  // Un PDF o un archivio senza estensione può cominciare con dei caratteri leggibili: lì vince ciò che è (#3496).
  const r = await require('./archivi/riconosci').riconosci(percorso).catch(() => null);
  return !r || ['testo', 'ignoto'].includes(r.tipo);
}
const perIlLettore = async (g) => !!(g && g.percorso && (g.ok || g.motivo === 'tipo')) && nelLettore(g.percorso);

// Da una porta che oggi dà il file al suo programma (Scaricamenti, i bottoni dei file trovati): vero se è finito nel
// lettore, falso se resta a lei (un foglio o un CSV, che apre fogli.js). Aprire qui non esegue niente, nemmeno uno
// script scaricato.
async function apriNelLettore(percorso, win, opz) {
  if (!win || win.isDestroyed?.() || !win._filoTabs || !percorso) return false;
  if (require('./documentRead').percorsoDiRete(percorso) || require('./datiFilo').dentro(percorso)) return false;
  if (await require('./fogli').inFilo(percorso) || !(await nelLettore(percorso, opz))) return false;
  return (await require('./fileCodice').apriInSchede([percorso], win, { avvisa: false })).aperti.length > 0;
}

// Un documento Word o LibreOffice: si legge nella sua pagina (#3494, documentiAperti.js).
const diDocumento = (g) => !!(g && !g.ok && g.motivo === 'tipo' && require('./documentiAperti').eDocumento(g.percorso));

module.exports = { lettoreDi, diDocumento, siMostra, PARTIZIONE, VISIBILI, OFFERTI_AL_SISTEMA, daSistemaInScheda, apriDalSistema, percorsoDi, indirizzoDi, titoloDelFile, giudica, diFoglio, nelLettore, perIlLettore, apriNelLettore, scrittoDallUtente, concedi, concessionePer, baseDi, baseDella, concessoDaLink, motivoDaLink, motivoNella, avvisaNonAperto, apriOAvvisa, preparaSessione, senzaConcessione,
  sembraTesto, concessioneDi, permesso, inSessioneDiFile, fileDellErrore, riprovaDellErrore, motivoDelFileNonCaricato, apriDaUnClic, chiave, CSP_DOCUMENTO };
