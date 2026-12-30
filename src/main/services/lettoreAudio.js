// Il registro del lettore audio (#3492): per ogni audio aperto il punto, i segni, il testo e le scelte, legati al contenuto
// del file, così reggono un nome nuovo o uno spostamento. Serve i byte alla pagina da filo://audio-file/<id>.
// L'originale non si scrive mai. Prove: tests/unit/lettoreAudioMain.test.mjs, tests/lettore-audio.spec.mjs.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
require('../../shared/lettoreAudio.js');
const Atomica = require('./scritturaAtomica');
const FileDelComputer = require('./fileDelComputer');

const L = globalThis.SN_LETTORE_AUDIO;
const PAGINA = 'filo://audio/audio.html';
const ID = /^[0-9a-f]{32}$/;
const ASSAGGIO = 64 * 1024;
// Gli audio presi da una pagina (un vocale) non hanno un file loro: Filo ne tiene la copia, e oltre il tetto escono i
// meno aperti. Il testo e i segni restano, e la pagina dice che l'audio non c'è più.
const COPIE_MAX = 2 * 1024 * 1024 * 1024;
const SEGNI_MAX = 2000;

let cartellaDiProva = null;
const cartella = () => cartellaDiProva || path.join(require('electron').app.getPath('userData'), 'lettore-audio');
const fileIndice = () => path.join(cartella(), 'indice.json');
const fileStato = (id) => path.join(cartella(), `${id}.json`);
const fileCopia = (v) => path.join(cartella(), 'copie', `${v.id}.${v.ext || 'bin'}`);

let indice = null;
// Le voci di una finestra in incognito stanno solo qui, coi loro byte: chiuso Filo non ne resta niente.
const effimere = new Map();
const stati = new Map();

function leggiJson(file) {
  try {
    const b = Atomica.leggiSync(file);
    return b ? JSON.parse(Atomica.togliBom(b.toString('utf8'))) : null;
  } catch (e) {
    console.warn('[Filo] lettore audio, file non letto:', e?.message || e);
    try { Atomica.mettiDaParteSync(file); } catch (_) {}
    return null;
  }
}

function leggiIndice() {
  if (!indice) {
    const v = leggiJson(fileIndice());
    indice = { voci: (v && v.voci) || {}, cartelle: (v && v.cartelle) || {}, ascolto: (v && v.ascolto) || null };
  }
  return indice;
}

const code = new Map();
function scrivi(file, dati) {
  const giro = (code.get(file) || Promise.resolve())
    .then(() => Atomica.scrivi(file, JSON.stringify(typeof dati === 'function' ? dati() : dati)))
    .catch((e) => console.warn('[Filo] lettore audio, non salvato:', e?.message || e));
  code.set(file, giro);
  return giro;
}
const salvaIndice = () => scrivi(fileIndice(), () => leggiIndice());

function voce(id) {
  if (!ID.test(String(id || ''))) return null;
  return effimere.get(id) || leggiIndice().voci[id] || null;
}

const eEffimera = (id) => effimere.has(id);

function stato(id) {
  if (!stati.has(id)) stati.set(id, (!eEffimera(id) && leggiJson(fileStato(id))) || {});
  return stati.get(id);
}

function salvaStato(id) {
  return eEffimera(id) ? Promise.resolve() : scrivi(fileStato(id), () => stati.get(id) || {});
}

// L'inizio, il mezzo e la fine: un disco intero di musica si riconosce senza leggerla tutta.
function impronta(leggiPezzo, dimensione) {
  const h = crypto.createHash('sha256').update(String(dimensione));
  for (const da of [0, Math.floor(dimensione / 2), Math.max(0, dimensione - ASSAGGIO)]) h.update(leggiPezzo(da, ASSAGGIO));
  return h.digest('hex');
}
function improntaDelFile(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const { size } = fs.fstatSync(fd);
    return impronta((da, n) => { const b = Buffer.alloc(n); return b.subarray(0, fs.readSync(fd, b, 0, n, da)); }, size);
  } finally { fs.closeSync(fd); }
}
const improntaDeiByte = (byte) => impronta((da, n) => byte.subarray(da, da + n), byte.length);

// Due file uguali che esistono tutti e due sono due voci: con una sola, rinominare l'uno rinominerebbe l'altro.
function voceNuova(dati, incognito) {
  const tutte = incognito ? [...effimere.values()] : Object.values(leggiIndice().voci);
  const uguali = tutte.filter((v) => (dati.impronta ? v.impronta === dati.impronta : v.url && v.url === dati.url));
  const gia = dati.percorso ? uguali.find((v) => v.percorso === dati.percorso) || uguali.find((v) => !v.percorso || !fs.existsSync(v.percorso)) : uguali[0];
  const v = Object.assign(gia || { id: crypto.randomBytes(16).toString('hex') }, dati, { quando: Date.now() });
  if (incognito) effimere.set(v.id, v);
  else { leggiIndice().voci[v.id] = v; salvaIndice(); }
  if (!gia && uguali.length) eredita(v, uguali[0]);
  return v;
}

// La copia di un file già aperto nasce con ciò che viene dal suono e ciò che ci si è scritto sopra, divieto compreso.
const DAL_CONTENUTO = ['onda', 'durata', 'tipo', 'tipoScelto', 'testo', 'segni', 'nonMandare'];
function eredita(v, da) {
  const s = stato(da.id);
  stati.set(v.id, structuredClone(Object.fromEntries(DAL_CONTENUTO.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]))));
  for (const k of ['tipo', 'nonMandare']) if (da[k] !== undefined) v[k] = da[k];
  salvaStato(v.id);
}

/** Un file del computer, già giudicato apribile da chi chiama. → la voce, o null se non si legge. */
function daPercorso(percorso, { incognito = false } = {}) {
  try {
    return voceNuova({ impronta: improntaDelFile(percorso), percorso, nome: path.basename(percorso), ext: L.estensione(percorso) }, incognito);
  } catch (_) { return null; }
}

/** Un collegamento diretto a un audio: i byte passano dalla sessione della scheda che l'ha aperto. */
function daUrl(url, { nome = '', tipo = '', sessione = null, scope = '', incognito = false } = {}) {
  let ultimo = '';
  try { ultimo = decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch (_) {}
  const n = String(nome || ultimo || new URL(url).hostname).slice(0, 300);
  const v = voceNuova({ url, nome: n, ext: L.estensione(n) || L.estensioneDelTipo(tipo) || 'mp3' }, incognito);
  if (sessione) passaDa(v, sessione, scope);
  return v;
}

// ── Da dove passa un audio del web ───────────────────────────────────────────

const sessioni = new Map(); // id → { ses, scope }
// Il paese resta scritto: riaperto Filo la sessione della scheda non c'è più, e il sito non deve vedere la connessione vera.
function passaDa(v, ses, scope = '') {
  sessioni.set(v.id, { ses, scope });
  v.paese = require('./proxyTab').paeseDellaSessione(ses);
  if (!eEffimera(v.id)) salvaIndice();
}

/** La scheda di un audio è passata a un altro paese (`ses`), o è tornata alla connessione normale (null). */
function cambiaUscita(url, ses, scope = '') {
  const v = voce(idDi(url));
  if (!v || !v.url) return;
  if (ses) { passaDa(v, ses, scope); return; }
  sessioni.delete(v.id);
  v.paese = null;
  if (!eEffimera(v.id)) salvaIndice();
}

const ALTRO_PAESE = 'Questo audio arrivava da un altro paese, ma adesso quella connessione non è disponibile: per non mostrare al sito la tua, non l\'ho chiesto.';
const uscite = new Map();
/** La sessione da cui chiedere l'audio: quella della sua scheda, o una che esce dallo stesso paese. Mai la vera al suo posto. */
function sessioneDi(v) {
  if (!uscite.has(v.id)) uscite.set(v.id, trovaSessione(v).finally(() => uscite.delete(v.id)));
  return uscite.get(v.id);
}
async function trovaSessione(v) {
  const P = require('./proxyTab');
  const nota = sessioni.get(v.id);
  if (nota && (!v.paese || P.stessoPaese(P.paeseDellaSessione(nota.ses), v.paese))) return nota.ses;
  const scope = nota ? nota.scope : '';
  const u = await require('./uscitaRifacimento').sessionePerRifare({
    ses: nota ? nota.ses : require('./cookies').sessioneDelleSchede(v.url), url: v.url, paese: v.paese || null, scope,
  });
  if (u.rifiuto) throw Object.assign(new Error(ALTRO_PAESE), { code: 'MEDIA_ILLEGGIBILE', altroPaese: true });
  sessioni.set(v.id, { ses: u.ses, scope });
  return u.ses;
}

/** Un audio che vive solo in una pagina (il blob di un vocale): Filo ne tiene i byte. */
function daByte(byte, { nome = '', tipo = '', incognito = false } = {}) {
  const ext = L.estensione(nome) || L.estensioneDelTipo(tipo) || tipoDaiByte(byte);
  const v = voceNuova({ impronta: improntaDeiByte(byte), ext, copia: true, ...(nome ? { nome } : {}) }, incognito);
  if (!v.nome) v.nome = `Audio del ${new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}.${ext}`;
  // Lo stesso audio può già stare in un file del computer: vale quello.
  if (v.percorso && fs.existsSync(v.percorso)) return v;
  if (incognito) { v.byte = byte; return v; }
  fs.mkdirSync(path.dirname(fileCopia(v)), { recursive: true });
  Atomica.scriviSync(fileCopia(v), byte);
  salvaIndice();
  sfoltisciCopie(v.id).catch(() => {});
  return v;
}

function tipoDaiByte(b) {
  const t = b.toString('latin1', 0, 12);
  if (t.startsWith('OggS')) return 'ogg';
  if (t.startsWith('RIFF')) return 'wav';
  if (t.startsWith('fLaC')) return 'flac';
  if (t.slice(4, 8) === 'ftyp') return 'm4a';
  if (b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3) return 'weba';
  return b[0] === 0xff && (b[1] & 0xf6) === 0xf0 ? 'aac' : 'mp3';
}

async function sfoltisciCopie(tranne) {
  const con = [];
  for (const v of Object.values(leggiIndice().voci)) {
    if (!v.copia) continue;
    try { con.push({ v, size: (await fs.promises.stat(fileCopia(v))).size }); } catch (_) {}
  }
  let tot = con.reduce((t, x) => t + x.size, 0);
  for (const { v, size } of con.sort((a, b) => (a.v.quando || 0) - (b.v.quando || 0))) {
    if (tot <= COPIE_MAX) break;
    if (v.id === tranne) continue;
    await fs.promises.rm(fileCopia(v), { force: true });
    tot -= size;
  }
}

/** Il file sul disco di una voce, o null (è in rete, in memoria, o non c'è più). */
function fileDi(v) {
  if (v.percorso && fs.existsSync(v.percorso)) return v.percorso;
  if (v.copia && !v.byte && fs.existsSync(fileCopia(v))) return fileCopia(v);
  return null;
}
const manca = (v) => !v.byte && !v.url && !fileDi(v);

/** I byte interi, per la trascrizione. */
async function byteDi(v) {
  if (v.byte) return v.byte;
  const f = fileDi(v);
  const illeggibile = (frase) => Object.assign(new Error(frase), { code: 'MEDIA_ILLEGGIBILE' });
  if (f) {
    try { return await fs.promises.readFile(f); } catch (_) { throw illeggibile('Il file non si riesce a leggere: forse lo sta usando un altro programma.'); }
  }
  if (!v.url) throw illeggibile('L\'audio non è più dove stava: rimettilo al suo posto e riprova.');
  try {
    const r = await scaricaDallaRete(v, null);
    if (r.ok) return Buffer.from(await L.byteDi(r, DIRETTA_MS));
  } catch (e) {
    if (e && e.altroPaese) throw e;
    throw illeggibile(e && e.diretta ? 'Questo audio è una diretta: non ha una fine, e non si può leggere tutto.' : 'L\'audio non si scarica: controlla la connessione e riprova.');
  }
  throw illeggibile('L\'audio non si scarica: il sito non lo dà più.');
}
// Qui si aspetta di più che per disegnare l'onda: l'ha chiesto l'utente, e un file lento prima o poi finisce.
const DIRETTA_MS = 20000;

async function scaricaDallaRete(v, range) {
  const ses = await sessioneDi(v);
  const ferma = new AbortController();
  const r = await ses.fetch(v.url, { credentials: 'include', headers: range ? { Range: range } : {}, bypassCustomProtocolHandlers: true, signal: ferma.signal });
  if (!r.body) return r;
  // Chi smette di leggere non basta a Electron per chiudere la connessione: una diretta continuerebbe a scendere.
  const fonte = r.body.getReader();
  const corpo = new ReadableStream({
    async pull(c) { const { done, value } = await fonte.read(); if (done) c.close(); else c.enqueue(value); },
    cancel() { ferma.abort(); },
  });
  return new Response(corpo, { status: r.status, headers: r.headers });
}

// Una richiesta a filo:// non dice in modo sicuro da quale pagina parte: la riconosce questa chiave, nuova a ogni avvio,
// che il main dà solo alla pagina del lettore.
const chiave = crypto.randomBytes(16).toString('hex');
async function risposta(request, rel) {
  if (new URL(request.url).searchParams.get('k') !== chiave) return new Response('', { status: 403 });
  const v = voce(String(rel || '').replace(/\/+$/, ''));
  if (!v) return new Response('', { status: 404 });
  const A_Pezzi = require('./rispostaAPezzi');
  const conPorta = (r) => {
    const h = new Headers(r.headers);
    h.set('Access-Control-Allow-Origin', 'filo://audio');
    h.set('Cache-Control', 'no-store');
    h.set('X-Content-Type-Options', 'nosniff');
    return new Response(r.body, { status: r.status, headers: h });
  };
  const f = fileDi(v);
  if (f) return conPorta(await A_Pezzi.risposta(request, f) || new Response('', { status: 415 }));
  const range = request.headers.get('range');
  if (v.byte) {
    const tipo = L.TIPI[v.ext] || 'audio/mpeg';
    const p = range ? A_Pezzi.intervallo(range, v.byte.length) : null;
    if (p === false) return new Response(null, { status: 416 });
    const base = { 'Content-Type': tipo, 'Accept-Ranges': 'bytes' };
    if (!p) return conPorta(new Response(v.byte, { headers: { ...base, 'Content-Length': String(v.byte.length) } }));
    return conPorta(new Response(v.byte.subarray(p.inizio, p.fine + 1), { status: 206, headers: { ...base, 'Content-Range': `bytes ${p.inizio}-${p.fine}/${v.byte.length}`, 'Content-Length': String(p.fine - p.inizio + 1) } }));
  }
  if (v.url) {
    try {
      const r = await scaricaDallaRete(v, range);
      const h = {};
      for (const k of ['content-length', 'content-range', 'accept-ranges']) { const x = r.headers.get(k); if (x) h[k] = x; }
      // Sotto un indirizzo di Filo il sito non sceglie il tipo: una pagina dichiarata tale qui resta un audio.
      const tipo = r.headers.get('content-type') || '';
      h['content-type'] = /^audio\/[\w.+-]+\s*(;|$)/i.test(tipo) ? tipo : L.TIPI[v.ext] || 'audio/mpeg';
      return conPorta(new Response(r.body, { status: r.status, headers: h }));
    } catch (e) { return conPorta(new Response('', { status: e && e.altroPaese ? 451 : 502 })); }
  }
  return new Response('', { status: 404 });
}

const indirizzo = (v) => `${PAGINA}#${v.id}`;
const ePagina = (url) => String(url || '').startsWith(PAGINA);
const idDi = (url) => { const m = /^filo:\/\/audio\/audio\.html#([0-9a-f]{32})$/.exec(String(url || '')); return m ? m[1] : null; };

// ── L'interruttore, letto anche da chi non può aspettare (openTab) ───────────

let scelte = null;
function impostazioni() { return L.opzioni(scelte); }
// Le salvate da sole non bastano: dove l'utente non ha scelto vale la partenza dell'owner, che arriva dopo l'avvio e cambia.
async function avvia() {
  const leggi = async () => { try { scelte = (await globalThis.SN_STORAGE.getSettings()).lettoreAudio || null; } catch (_) {} };
  require('../shim/storage').onChanged((c) => { if (c && c[globalThis.SN_CONST.STORAGE_KEYS.SETTINGS]) leggi(); });
  require('./defaultsStore').onChanged(leggi);
  await leggi();
}

// Chi ha appena aperto il file vuole sentirlo; una scheda rimessa alla riapertura di Filo o aperta dietro no.
const daPartire = new Map();

/** L'indirizzo del lettore per un file: audio, o null se il lettore è spento o il file non è suo. */
function indirizzoPer(url, { incognito = false, parti = true } = {}) {
  if (!impostazioni().attivo) return null;
  const p = FileDelComputer.percorsoDi(url);
  if (!p || !L.eAudio(p) || require('./documentRead').percorsoDiRete(p)) return null;
  const v = daPercorso(p, { incognito });
  if (!v) return null;
  if (parti) daPartire.set(v.id, 'file');
  return indirizzo(v);
}

function apri(win, v, { attiva = true, dopoDi = null, parti = true } = {}) {
  if (parti) daPartire.set(v.id, 'file');
  return win._filoTabs.openTab(indirizzo(v), { activate: attiva, ...(dopoDi ? { dopoDi } : {}) });
}

/** Un file del computer da un bottone (Download, chat, carte): vero se si è aperto nel lettore, falso se non è suo. */
function apriFile(percorso, { win = null, incognito = !!win?._filoTabs?.incognito, attiva = true } = {}) {
  if (!impostazioni().attivo || !L.eAudio(percorso)) return false;
  const buona = (w) => w && !w.isDestroyed() && w._filoTabs && !!w._filoTabs.incognito === incognito;
  const { BrowserWindow } = require('electron');
  const w = [win, BrowserWindow.getFocusedWindow(), ...BrowserWindow.getAllWindows()].find(buona);
  if (!w) return false;
  const url = indirizzoPer(FileDelComputer.indirizzoDi(percorso), { incognito, parti: attiva });
  return !!url && !!w._filoTabs.openTab(url, { activate: attiva });
}

/** Una scheda arrivata su un audio del web passa al lettore. La voce in cronologia è la stessa: Indietro non rimbalza. */
function daScheda(tm, tab, tipo) {
  const wc = tab.view.webContents;
  const url = wc.getURL();
  if (!impostazioni().attivo || !/^https?:/i.test(url)) return false;
  const v = daUrl(url, { tipo: String(tipo || ''), sessione: wc.session, scope: tm.incognito ? tm.partition : '', incognito: !!tm.incognito });
  if (tab.id === tm.activeId) daPartire.set(v.id, 'file');
  tm._recreateView(tab, indirizzo(v));
  return true;
}

// ── Leggere e salvare ────────────────────────────────────────────────────────

function perLaPagina(id) {
  const v = voce(id);
  if (!v) return null;
  const f = fileDi(v);
  let data = null;
  let peso = v.byte ? v.byte.length : null;
  try { if (f) { const st = fs.statSync(f); data = v.percorso ? st.mtimeMs : v.quando; peso = st.size; } } catch (_) {}
  const parti = daPartire.get(id) || '';
  daPartire.delete(id);
  if (v.nonMandare) riconosci(v);
  if (!eEffimera(id)) { v.quando = Date.now(); salvaIndice(); }
  return {
    id, nome: v.nome, percorso: v.percorso && f === v.percorso ? v.percorso : null, url: v.url || null, ext: v.ext,
    data, peso, manca: manca(v), parti, chiave,
    etichette: f ? require('./etichetteAudio').leggi(f) : {},
    stato: stato(id),
  };
}

const numero = (x, max = 1e6) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(max, x)) : null);
const parole = (x, max) => String(x == null ? '' : x).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').slice(0, max);
const PULISCI = {
  punto: (x) => numero(x) ?? undefined,
  durata: (x) => numero(x) ?? undefined,
  velocita: (x) => (L.VELOCITA.includes(x) ? x : undefined),
  ultimaVelocita: (x) => (L.VELOCITA.includes(x) ? x : undefined),
  ripetiTutto: (x) => x === true,
  fermati: (x) => x === true,
  nonMandare: (x) => x === true,
  tipo: (x) => (['musica', 'parlato', 'incerto'].includes(x) ? x : undefined),
  tipoScelto: (x) => (x === null || ['musica', 'parlato'].includes(x) ? x : undefined),
  ripeti: (x) => {
    if (x === null) return null;
    const da = numero(x && x.da);
    const a = numero(x && x.a);
    return da !== null && a !== null && a > da ? { da, a } : undefined;
  },
  segni: (x) => {
    const lista = (y) => (Array.isArray(y) ? y : []).slice(0, SEGNI_MAX).map((s) => ({ t: numero(s && s.t) ?? 0, nome: parole(s && s.nome, 300) }));
    return x && typeof x === 'object' ? { togli: lista(x.togli), metti: lista(x.metti) } : undefined;
  },
  // La domanda scritta a metà nella casella.
  domanda: (x) => parole(x, 100000),
  onda: (x) => (x && typeof x.punti === 'string' && x.punti.length < 4e6 && numero(x.alSecondo, 1000) ? { punti: x.punti, alSecondo: x.alSecondo } : undefined),
  // Una correzione cambia una frase sola: intanto la trascrizione può averne aggiunte altre.
  frase: (x) => (x && numero(x.da) !== null ? { da: x.da, testo: parole(x.testo, 5000), corretta: x.corretta === true } : undefined),
};

/** Le sole voci che la pagina può cambiare. → { ok } */
function salva(id, cambi) {
  const v = voce(id);
  if (!v || !cambi || typeof cambi !== 'object') return { ok: false };
  const s = stato(id);
  for (const [k, x] of Object.entries(cambi)) {
    const f = Object.prototype.hasOwnProperty.call(PULISCI, k) ? PULISCI[k] : null;
    const y = f ? f(x) : undefined;
    if (y === undefined) continue;
    if (k === 'frase') {
      const f = s.testo && s.testo.frasi.find((q) => q.da === y.da);
      if (f) { f.testo = y.testo; f.corretta = y.corretta; }
    } else if (k === 'segni') s.segni = L.conSegni(s.segni, y);
    else s[k] = y;
  }
  const tipo = s.tipoScelto || s.tipo || null;
  if (v.tipo !== tipo) { v.tipo = tipo; if (!eEffimera(id)) salvaIndice(); }
  if (typeof cambi.nonMandare === 'boolean') vieta(v, cambi.nonMandare);
  salvaStato(id);
  return { ok: true };
}

// Il divieto è del contenuto: vale per ogni sua copia, e chi lo toglie lo toglie a tutte. Messo in incognito non segna
// le voci salvate, o di quella finestra resterebbe qualcosa.
function vieta(v, si) {
  const copie = [...effimere.values(), ...(si && eEffimera(v.id) ? [] : Object.values(leggiIndice().voci))]
    .filter((x) => x === v || (v.impronta && x.impronta === v.impronta));
  for (const x of copie) {
    x.nonMandare = si;
    stato(x.id).nonMandare = si;
    salvaStato(x.id);
  }
  if (copie.some((x) => !eEffimera(x.id))) salvaIndice();
  if (si) riconosci(v);
}

// Di un audio aperto da un collegamento si sa solo l'indirizzo: vietato, si impara il suo suono, così lo stesso audio
// salvato o sotto un altro indirizzo resta vietato. Senza rete ci riprova alla riapertura.
const imparando = new Map();
function riconosci(v) {
  if (v.impronta || !v.url || imparando.has(v.id)) return imparando.get(v.id) || Promise.resolve();
  const giro = byteDi(v).then((b) => {
    v.impronta = improntaDeiByte(b);
    vieta(v, !!stato(v.id).nonMandare);
  }).catch(() => {}).finally(() => imparando.delete(v.id));
  imparando.set(v.id, giro);
  return giro;
}

/** «Dimentica testo e segni»: torna ciò che toglie, per «Annulla». Le scelte sul file (è musica, non mandare) restano. */
function dimentica(id) {
  if (!voce(id)) return { ok: false };
  const s = stato(id);
  const tolto = { testo: s.testo || null, segni: s.segni || [], ripeti: s.ripeti || null, punto: s.punto || 0 };
  for (const k of ['testo', 'segni', 'ripeti', 'punto']) delete s[k];
  salvaStato(id);
  return { ok: true, tolto };
}

const messiVia = new Map();
function dimenticaConAnnulla(id) {
  const r = dimentica(id);
  if (r.ok) messiVia.set(id, r.tolto);
  return { ok: r.ok };
}
function rimetti(id) {
  const t = messiVia.get(id);
  if (!t || !voce(id)) return { ok: false };
  messiVia.delete(id);
  Object.assign(stato(id), Object.fromEntries(Object.entries(t).filter(([, x]) => x)));
  salvaStato(id);
  return { ok: true, stato: stato(id) };
}

const vociVietate = () => [...effimere.values(), ...Object.values(leggiIndice().voci)].filter((v) => v.nonMandare);
// La chiede il cancello dei modelli, che gira anche nelle prove senza Electron: lì un lettore non c'è.
const vietati = () => (cartellaDiProva || require('electron').app ? vociVietate().map((v) => v.id) : []);
/** «Non mandare ai modelli» vale per quel contenuto da ogni strada: lo chiede anche la trascrizione delle pagine. */
function vietato(byte, url = '', impronta = null) {
  const vietate = vociVietate();
  if (!vietate.length) return false;
  const i = byte ? improntaDeiByte(byte) : impronta;
  return vietate.some((v) => (i && v.impronta === i) || (url && v.url === url));
}

// ── La cartella ──────────────────────────────────────────────────────────────

function elencoCartella(id) {
  const v = voce(id);
  if (!v || !v.percorso) return { ok: true, brani: [], scelte: {} };
  const dir = path.dirname(v.percorso);
  let nomi = [];
  try { nomi = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && L.eAudio(e.name) && !e.name.startsWith('.')).map((e) => e.name); } catch (_) {}
  nomi.sort(L.perNome);
  const s = leggiIndice().cartelle[dir] || {};
  const ordine = (s.ordine || []).filter((n) => nomi.includes(n));
  const dopo = nomi.filter((n) => !ordine.includes(n));
  const tipi = {};
  const perPercorso = new Map(Object.values(leggiIndice().voci).filter((x) => x.percorso).map((x) => [x.percorso, x]));
  for (const n of nomi) { const x = perPercorso.get(path.join(dir, n)); if (x && x.tipo) tipi[n] = x.tipo; }
  return {
    ok: true, cartella: path.basename(dir), qui: path.basename(v.percorso), brani: ordine.length ? [...ordine, ...dopo] : nomi, tipi,
    scelte: { salta: (s.salta || []).filter((n) => nomi.includes(n)), registrazioni: s.registrazioni === true, ordinata: ordine.length > 0 },
  };
}

function salvaCartella(id, { ordine, salta, registrazioni } = {}) {
  const v = voce(id);
  if (!v || !v.percorso || eEffimera(id)) return { ok: false };
  const dir = path.dirname(v.percorso);
  const s = leggiIndice().cartelle[dir] || (leggiIndice().cartelle[dir] = {});
  const nomi = (x) => x.filter((n) => typeof n === 'string' && n === path.basename(n)).slice(0, 20000);
  if (Array.isArray(ordine)) s.ordine = nomi(ordine);
  // Un nome per volta: l'elenco intero cancellerebbe quelli messi da un'altra scheda sulla stessa cartella.
  if (salta && typeof salta === 'object') {
    const [n] = nomi([salta.nome]);
    if (n) s.salta = [...(s.salta || []).filter((x) => x !== n), ...(salta.si === true ? [n] : [])];
  }
  if (typeof registrazioni === 'boolean') s.registrazioni = registrazioni;
  salvaIndice();
  return { ok: true };
}

/** Un altro brano della stessa cartella, per nome: mai un percorso scelto dalla pagina. */
function vicino(id, nome) {
  const v = voce(id);
  if (!v || !v.percorso || typeof nome !== 'string' || nome !== path.basename(nome) || !L.eAudio(nome)) return null;
  const p = path.join(path.dirname(v.percorso), nome);
  return fs.existsSync(p) ? daPercorso(p, { incognito: eEffimera(id) }) : null;
}

async function rinomina(id, nome, { esatto = false } = {}) {
  const v = voce(id);
  if (!v) return { ok: false };
  if (!v.percorso || !fs.existsSync(v.percorso)) {
    const n = parole(nome, 200).trim();
    if (!n) return { ok: false, frase: 'Scrivi un nome' };
    const prima = v.nome;
    v.nome = L.estensione(n) ? n : `${n}.${v.ext}`;
    if (!eEffimera(id)) salvaIndice();
    return { ok: true, nome: v.nome, prima };
  }
  const r = await require('./nomiFile').rinomina(v.percorso, nome, { esatto });
  if (!r.ok) return { ok: false, frase: r.frase };
  v.percorso = r.a;
  v.nome = r.nome;
  if (!eEffimera(id)) salvaIndice();
  return { ok: true, nome: r.nome, prima: r.prima, percorso: r.a };
}

module.exports = {
  PAGINA, avvia, impostazioni, voce, cambiaUscita, stato, salvaStato, eEffimera, daPercorso, daUrl, daByte, byteDi, fileDi, manca, risposta, indirizzo, indirizzoPer,
  ePagina, idDi, apri, apriFile, daScheda, perLaPagina, salva, dimenticaConAnnulla, rimetti, vietato, vietati, improntaDeiByte, improntaDelFile, elencoCartella, salvaCartella, vicino, rinomina,
  leggiIndice, salvaIndice, daPartire,
  _perProve: {
    chiave,
    usaCartella(c) { cartellaDiProva = c; indice = null; stati.clear(); effimere.clear(); sessioni.clear(); },
    finito: () => Promise.all([...code.values()]),
  },
};
