// Il lettore video di Filo, la parte del main (#3491): cosa si ricorda di ogni video, la copia di lavoro dei formati che
// la scheda non mostra, i byte puliti per figurine e fotogrammi, ciò che esce. Il lettore è la scheda stessa del video,
// vestita da src/content/lettoreVideo.js. Regole: patterns/il-lettore-video-e-la-scheda-del-video-vestita.md

'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const Atomica = require('./scritturaAtomica');

const L = () => globalThis.SN_LETTORE_VIDEO;
const FD = () => require('./fileDelComputer');
const T = (s) => L().tempo(s);
const Clip = () => require('./clipVideo');
const Modifiche = () => require('./videoModifiche');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 40);

// ── Le impostazioni ──────────────────────────────────────────────────────────

async function impostazioni() {
  let s = null;
  try { s = (await globalThis.SN_STORAGE.getSettings()).lettoreVideo; } catch (_) {}
  const c = s || {};
  return {
    attivo: c.attivo !== false, riprendi: c.riprendi !== false, figurine: c.figurine !== false,
    nonProporre: L().PROPOSTE.filter((id) => (c.proposte || {})[id] === false),
  };
}
const imposta = (parte) => globalThis.SN_STORAGE.updateSettings({ lettoreVideo: parte });

// ── La memoria: un video si riconosce dal contenuto, così regge a un nome o una cartella nuovi. `dove` è l'impronta
// dell'indirizzo: se il file è cambiato, di lui resta il punto. `siti`: le impronte del suo sito, per cancellarlo con lui.
// Mai il nome né l'indirizzo in chiaro. ──────────────

const VOCI_MAX = 2000;
let memoria = null;
let daScrivere = null;
const fileMemoria = () => path.join(require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA')
  || require('electron').app.getPath('userData'), 'video-visti.json');

function carica() {
  if (memoria) return memoria;
  memoria = new Map();
  try {
    const j = JSON.parse(fs.readFileSync(fileMemoria(), 'utf8'));
    for (const v of Array.isArray(j.video) ? j.video : []) {
      if (!v || typeof v.id !== 'string') continue;
      const siti = (Array.isArray(v.siti) ? v.siti : []).filter((x) => typeof x === 'string');
      memoria.set(v.id, { dove: String(v.dove || ''), quando: Number(v.quando) || 0, ...(siti.length ? { siti } : {}), stato: L().daRicordare(v.stato) });
    }
  } catch (_) {}
  return memoria;
}
function scrivi() {
  if (daScrivere) { clearTimeout(daScrivere); daScrivere = null; }
  if (!memoria) return;
  while (memoria.size > VOCI_MAX) memoria.delete(memoria.keys().next().value);
  try { Atomica.scriviSync(fileMemoria(), JSON.stringify({ v: 1, video: [...memoria].map(([id, v]) => ({ id, ...v })) })); } catch (e) { console.warn('[Filo video] punto non salvato:', e?.message || e); }
}
function scriviFraPoco() { if (!daScrivere) daScrivere = setTimeout(scrivi, 1500); }
try { require('electron').app.on('will-quit', () => { if (daScrivere) scrivi(); }); } catch (_) {}

const senzaPunto = (url) => String(url || '').replace(/#.*$/, '');
const doveDi = (url) => sha(senzaPunto(url));
// Tutti i nomi con cui la cronologia chiama il sito di un indirizzo (hostDelSito in filoEventi.js): il dominio, quelli
// sopra di lui, ogni parola sua («youtube»).
const improntaSito = (nome) => sha(nome).slice(0, 16);
function sitiDi(url) {
  let host = '';
  try { const u = new URL(url); if (/^https?:$/.test(u.protocol)) host = u.hostname.toLowerCase().replace(/^www\./, ''); } catch (_) {}
  if (!host) return [];
  const parti = host.split('.');
  return [...new Set([...parti.map((_, i) => parti.slice(i).join('.')), ...parti])].map(improntaSito);
}

const IMPRONTA_BYTE = 256 * 1024;
async function impronta(percorso) {
  const fh = await fsp.open(percorso, 'r');
  try {
    const { size } = await fh.stat();
    const h = crypto.createHash('sha256').update(String(size));
    for (const da of new Set([0, Math.max(0, Math.floor(size / 2)), Math.max(0, size - IMPRONTA_BYTE)])) {
      const b = Buffer.alloc(Math.min(IMPRONTA_BYTE, size));
      const { bytesRead } = await fh.read(b, 0, b.length, da);
      h.update(b.subarray(0, bytesRead));
    }
    return `f:${h.digest('hex').slice(0, 40)}`;
  } finally { await fh.close(); }
}

function ricordato(id, url) {
  const m = carica();
  if (m.has(id)) return m.get(id).stato;
  const dove = doveDi(url);
  for (const v of [...m.values()].reverse()) if (v.dove === dove) return { t: v.stato.t };
  return null;
}
function ricorda(id, url, stato) {
  const m = carica();
  m.delete(id);
  const siti = sitiDi(url);
  m.set(id, { dove: doveDi(url), quando: Date.now(), ...(siti.length ? { siti } : {}), stato: L().daRicordare(stato) });
  scriviFraPoco();
}
// Cancellata una visita, quelle di un periodo o di un sito (con `sito` solo le sue, nel periodo): con loro va via ciò che
// Filo ricordava dei video. Un lettore ancora aperto su uno di quelli non lo riscrive.
function dimentica({ indirizzi = [], t0 = null, t1 = null, sito = '' }) {
  const m = carica();
  const dove = new Set(indirizzi.map(doveDi));
  const suo = sito ? improntaSito(sito) : '';
  const via = (v) => dove.has(v.dove) || (t0 !== null && v.quando >= t0 && v.quando <= t1 && (!suo || (v.siti || []).includes(suo)));
  const prima = m.size;
  for (const [id, v] of [...m]) if (via(v)) m.delete(id);
  for (const a of aperti.values()) if (via({ dove: doveDi(a.url), quando: a.usato, siti: sitiDi(a.url) })) a.dimenticato = true;
  if (m.size !== prima) scrivi();
}

// ── I lettori aperti ─────────────────────────────────────────────────────────

const aperti = new Map(); // webContents → { wc, win, tab, url, percorso, id, incognito, gettone, copia, usato }

function chiudi(wc) {
  const a = aperti.get(wc);
  if (!a) return;
  aperti.delete(wc);
  if (a.copia) a.copia.via();
  if (a.girata) a.girata.via(UN_ORA_MS);
}

function aiLettori(messaggio) {
  for (const { wc } of aperti.values()) { try { if (!wc.isDestroyed()) wc.send('filo:broadcast', messaggio); } catch (_) {} }
}

// Il video della scheda che chiede: l'indirizzo lo dice il main, mai il messaggio.
function indirizzoDellaScheda(sender) {
  try {
    if (!sender || !sender.tab || !sender.wc || sender.wc.isDestroyed()) return '';
    if (sender.frame && sender.wc.mainFrame && sender.frame !== sender.wc.mainFrame) return '';
    const u = sender.wc.getURL();
    return /^(file|https?):/i.test(u) ? u : '';
  } catch (_) { return ''; }
}

// Il video del computer mostrato dalla scheda che chiede, '' se non ne mostra uno: è il solo file che «Salva video come…»
// e «Trascrivi» leggono dal disco. Il percorso lo dice la scheda, mai il messaggio, che arriva da una pagina.
function fileDellaScheda(sender) {
  const url = indirizzoDellaScheda(sender);
  if (!/^file:/i.test(url) || !FD().inSessioneDiFile(sender.wc)) return '';
  const percorso = FD().percorsoDi(url) || '';
  return L().eVideo(percorso) ? percorso : '';
}

// Il video di un sito che la scheda mostra da solo: lo si chiede al sito come lo chiede lei, coi suoi accessi.
const eIlVideoDellaScheda = (wc, url) => { const a = wc && aperti.get(wc); return !!a && !a.percorso && a.url === senzaPunto(url); };

// La scheda che mostra il video di quell'indirizzo, e quello che serve per chiederlo come lei: { wc, contesto } o null.
function schedaDelVideo(url, scope = '') {
  const a = [...aperti.values()].find((x) => !x.wc.isDestroyed() && scopeDi(x) === scope && eIlVideoDellaScheda(x.wc, url));
  if (!a) return null;
  return { wc: a.wc, contesto: require('./perContoDellaScheda').contestoDi({ wc: a.wc, url: a.wc.getURL(), frame: a.wc.mainFrame }) };
}

function nomeDi(url, percorso) {
  if (percorso) return path.basename(percorso);
  try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || '') || new URL(url).hostname; } catch (_) { return 'video'; }
}

async function spentoSulSito(url) {
  try { return require('./handlers/filoSpento').vociCheSpengono((await globalThis.SN_STORAGE.getSettings()).blocklist, [url]).length > 0; } catch (_) { return false; }
}

const taglia = () => require('./funzioniBuild').salvaVideoInStreaming;

// Il tipo che il sito ha dichiarato per la pagina della scheda, da homeNetwork.js: che sia un video lo dice la risposta,
// non solo il content script. Una risposta che non è passata di lì, o senza tipo, non si sa e non si rifiuta.
const tipi = new WeakMap();
function tipoInArrivo(d) {
  if (!d || d.resourceType !== 'mainFrame' || !d.webContents) return;
  const h = Object.entries(d.responseHeaders || {}).find(([n]) => n.toLowerCase() === 'content-type');
  tipi.set(d.webContents, { url: senzaPunto(d.url), tipo: String((h && h[1] && h[1][0]) || '').trim() });
}
function eUnVideo(wc, url) {
  if (/^file:/i.test(url)) return L().eVideo(FD().percorsoDi(url) || '');
  const x = tipi.get(wc);
  return !(x && x.url === senzaPunto(url) && x.tipo) || /^video\//i.test(x.tipo);
}

async function apri(sender) {
  const url = indirizzoDellaScheda(sender);
  if (!url || !eUnVideo(sender.wc, url)) return { ok: false };
  const imp = await impostazioni();
  if (!imp.attivo || await spentoSulSito(url)) return { ok: true, attivo: false };
  const { wc, win, tab } = sender;
  const percorso = /^file:/i.test(url) ? FD().percorsoDi(url) : null;
  if (percorso && !FD().inSessioneDiFile(wc)) return { ok: false };
  const incognito = !!(win && win._filoIncognito);
  let id = `w:${doveDi(url)}`;
  let peso = 0;
  if (percorso) {
    try { peso = (await fsp.stat(percorso)).size; id = await impronta(percorso); } catch (_) { return { ok: false }; }
  }
  chiudi(wc);
  const a = { wc, win, tab, url: senzaPunto(url), percorso, id, peso, incognito, gettone: crypto.randomBytes(16).toString('hex'), copia: null, usato: Date.now(), uscite: [] };
  aperti.set(wc, a);
  if (!wc._filoLettoreVideo) {
    wc._filoLettoreVideo = true;
    wc.once('destroyed', () => chiudi(wc));
    wc.on('did-start-navigation', (d) => { if (d && d.isMainFrame && !d.isSameDocument) chiudi(wc); });
  }
  // Aperto dietro resta fermo, anche quando poi lo si guarda. Conta la scheda scelta e non la finestra in vista: un video
  // aperto mentre Filo torna davanti è lo stesso un gesto dell'utente.
  let davanti = false;
  try { davanti = win._filoTabs.activeId === tab.id || !!(tab._giudizio && tab._giudizio.davanti); } catch (_) {}
  const minuto = /#t=([\d.:]+)/.exec(url);
  return {
    ok: true, attivo: true, nome: nomeDi(url, percorso), percorso: percorso || '', dalWeb: !percorso, peso,
    pulito: percorso ? `filo://video-aperto/${a.gettone}` : '',
    parte: davanti && !tab.suppressAutoplay, minuto: minuto ? L().secondi(minuto[1]) : null,
    stato: incognito || !imp.riprendi ? null : ricordato(id, url),
    taglia: taglia(),
    figurine: imp.figurine, nonProporre: imp.nonProporre, strumenti: await require('./pannelliApp').leggi('video'),
  };
}

function salva(a, stato) {
  a.durata = L().daRicordare(stato).durata || a.durata || 0;
  if (a.incognito || a.dimenticato) return { ok: true };
  ricorda(a.id, a.url, stato);
  return { ok: true };
}

// ── La copia di lavoro ───────────────────────────────────────────────────────

const cartellaLavoro = () => path.join(os.tmpdir(), 'filo-video');
// Una copia rimasta da una chiusura brusca non resta sul disco: la prima di questa volta svuota la cartella.
let ripulita = false;
async function nuovaCartella() {
  if (!ripulita) { ripulita = true; await fsp.rm(cartellaLavoro(), { recursive: true, force: true }).catch(() => {}); }
  await fsp.mkdir(cartellaLavoro(), { recursive: true, mode: 0o700 });
  return fsp.mkdtemp(path.join(cartellaLavoro(), 'v-'));
}

// `senzaImmagini`: la scheda ha letto il file e non ha immagini da mostrare. Un memo vocale va bene così; se no sono in un
// formato che lei non decodifica.
async function prepara(a, { senzaImmagini = false } = {}) {
  if (!a.percorso) return { ok: false, motivo: 'web' };
  if (senzaImmagini && await require('./tracceVideo').soloAudio(a.percorso)) return { ok: true, soloAudio: true };
  if (!taglia()) return { ok: false, motivo: 'build' };
  if (a.copia && !a.copia.errore) return stato(a);
  const c = { percento: 0, scarica: false, pronta: false, iniziata: false, errore: '', file: '', dir: '', ferma: false, via() { c.ferma = true; if (!c.lavora) pulisci(); } };
  const pulisci = () => { if (c.dir) fs.rm(c.dir, { recursive: true, force: true }, () => {}); };
  a.copia = c;
  c.lavora = true;
  (async () => {
    c.dir = await nuovaCartella();
    const ffmpeg = await Clip().trovaFfmpeg({ soloQuello: true, avanza: ({ ricevuti, totale }) => { c.scarica = true; c.percento = totale ? Math.floor((ricevuti / totale) * 100) : 0; } });
    c.scarica = false;
    c.percento = 0;
    if (!ffmpeg) { c.errore = 'programma'; return; }
    const rapporto = await Clip().rapportoDi(ffmpeg, a.percorso);
    c.durata = Clip().durataDa(rapporto);
    c.soloAudio = Modifiche().soloAudio(rapporto);
    c.file = path.join(c.dir, 'crescente.mp4');
    const e = await Clip().eseguiFfmpeg(ffmpeg, Modifiche().argomentiLavoro({ ingresso: a.percorso, uscita: c.file, rapporto }), {
      fermato: () => c.ferma,
      avanza: (s) => { c.iniziata = s > 1; c.percento = c.durata ? Math.min(99, Math.floor((s / c.durata) * 100)) : 0; },
    });
    if (c.ferma) return;
    if (e.codice !== 0) { c.errore = 'formato'; console.warn('[Filo video] copia di lavoro:', String(e.errore || e.avvio?.message || '').slice(-300)); return; }
    // Finita, la copia prende l'indice in testa: da qui il video si scorre tutto.
    const intera = path.join(c.dir, 'intera.mp4');
    const r = await Clip().eseguiFfmpeg(ffmpeg, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...Modifiche().SOLO_IL_FILE, '-i', c.file, '-c', 'copy', '-movflags', '+faststart', intera], { fermato: () => c.ferma });
    if (c.ferma) return;
    c.chiusa = true;
    if (r.codice === 0) c.file = intera;
    c.percento = 100;
    c.pronta = true;
  })().catch((e) => {
    c.errore = e && e.code === 'ENOSPC' ? 'spazio' : 'programma';
    console.warn('[Filo video] copia di lavoro:', e?.message || e);
  }).finally(() => { c.lavora = false; c.chiusa = true; if (c.ferma) pulisci(); });
  return stato(a);
}

// Solo l'audio di un video, piccolo, per trascriverlo; null se qui ffmpeg non c'è o il file non si legge.
async function soloLaVoce(file, { signal = null, avanza = () => {} } = {}) {
  if (!taglia()) return null;
  const dir = await nuovaCartella();
  try {
    const ffmpeg = await Clip().trovaFfmpeg({ soloQuello: true, avanza: ({ ricevuti, totale }) => avanza({ fase: 'programma', ricevuti, totale }) });
    if (!ffmpeg) return null;
    const uscita = path.join(dir, 'voce.m4a');
    const e = await Clip().eseguiFfmpeg(ffmpeg, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...Modifiche().SOLO_IL_FILE, '-i', file,
      '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-c:a', 'aac', '-b:a', '48k', uscita], { fermato: () => !!(signal && signal.aborted) });
    return e.codice === 0 ? await fsp.readFile(uscita) : null;
  } catch (_) { return null; } finally { fs.rm(dir, { recursive: true, force: true }, () => {}); }
}

function stato(a) {
  const c = a.copia;
  if (!c) return { ok: false };
  return { ok: true, percento: c.percento, scarica: c.scarica, pronta: c.pronta, iniziata: c.iniziata, errore: c.errore, durata: c.durata || 0, soloAudio: !!c.soloAudio, indirizzo: `filo://video-aperto/${a.gettone}/${c.pronta ? 'intera' : 'crescente'}` };
}

// filo://video-aperto/<gettone>: i byte del video aperto o della sua copia. Il gettone è a caso e vale finché il lettore
// è aperto; l'origine aperta serve al fotogramma pulito, che da un file: Chromium non lascia leggere.
async function risposta(request, rel) {
  const [gettone, quale = ''] = String(rel || '').split('/');
  const a = [...aperti.values()].find((x) => x.gettone === gettone);
  if (!a) return new Response('', { status: 404 });
  const c = a.copia;
  if (quale && !(c && c.file)) return new Response('', { status: 404 });
  const file = quale ? c.file : a.percorso;
  if (!file) return new Response('', { status: 404 });
  if (quale === 'crescente' && !c.pronta) {
    return new Response(cresce(c, file), { status: 200, headers: { 'Content-Type': 'video/mp4', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
  }
  const r = await require('./rispostaAPezzi').risposta(request, file, { tipo: 'video/mp4' });
  if (!r) return new Response('', { status: 404 });
  const h = new Headers(r.headers);
  h.set('Access-Control-Allow-Origin', '*');
  h.set('Cache-Control', 'no-store');
  return new Response(r.body, { status: r.status, headers: h });
}

// Il file mentre ffmpeg lo scrive: alla fine di ciò che c'è si aspetta il resto.
function cresce(c, file) {
  let pos = 0;
  let fh = null;
  let chiuso = false;
  return new ReadableStream({
    async pull(ctl) {
      while (!chiuso) {
        try { fh = fh || await fsp.open(file, 'r'); } catch (_) {}
        const finito = c.chiusa || c.ferma;
        const b = Buffer.alloc(256 * 1024);
        const { bytesRead } = fh ? await fh.read(b, 0, b.length, pos) : { bytesRead: 0 };
        if (bytesRead) { pos += bytesRead; ctl.enqueue(new Uint8Array(b.buffer, b.byteOffset, bytesRead)); return; }
        if (finito) { chiuso = true; await fh?.close().catch(() => {}); ctl.close(); return; }
        await new Promise((ok) => setTimeout(ok, 150));
      }
    },
    async cancel() { chiuso = true; await fh?.close().catch(() => {}); },
  });
}

// ── Cosa esce ────────────────────────────────────────────────────────────────

const senzaEstensione = (n) => String(n || 'video').replace(/\.[a-z0-9]{2,5}$/i, '');
const downloads = () => require('./downloads');
const scopeDi = (a) => downloads().scopeOfWindow(a.win);

function segnaUscita(a, id) { a.uscite.push(id); if (a.uscite.length > 50) a.uscite.shift(); }

// A che punto è il salvataggio partito da qui: la riga della home col video davanti non si vede, e lo scrive il lettore.
function avanzaUscita(a) {
  const r = a.inUscita ? downloads().list(scopeDi(a)).find((x) => x.id === a.inUscita) : null;
  if (!r || r.state !== 'progressing') return { ok: false };
  const quota = r.totalBytes > 0 && !/%/.test(r.nota) ? Math.min(99, Math.floor((r.receivedBytes / r.totalBytes) * 100)) : 0;
  return { ok: true, nota: `${r.nota || 'Salvo'}${quota ? ` · ${quota}%` : ''}` };
}

async function esce(a, { pezzo = null, formato = 'originale', modifiche = {}, intero = false }) {
  if (!taglia()) return { ok: false, frase: 'Questa versione di Filo non taglia i video.' };
  const base = senzaEstensione(nomeDi(a.url, a.percorso)).slice(0, 90);
  const titolo = intero ? `${base} (copia)` : `${base} ${T(pezzo.da).replace(/:/g, '.')}-${T(pezzo.a).replace(/:/g, '.')}`;
  let id = '';
  const r = await Clip().perLaChat({
    url: a.percorso ? FD().indirizzoDi(a.percorso) : a.url, pezzi: pezzo ? [{ ...pezzo, titolo }] : [], intero, titolo, formato, modifiche,
    webContents: a.wc, scope: scopeDi(a), durataMax: Infinity, suVoce: (v) => { id = v.id; a.inUscita = id; },
  });
  if (!r.executed) {
    // La frase può arrivare al modello (perLaChat): qui senza il nome del video, che è di chi l'ha fatto.
    const o = r.output || {};
    const perche = o.sulFile ? 'Il file del video non si apre più: forse è stato spostato o cancellato' : ((o.errori || [])[0] || {}).perche;
    return { ok: false, annullato: !!o.annullato, frase: perche ? `${perche}.` : o.frase || 'Non sono riuscito a salvare il pezzo.' };
  }
  if (id) segnaUscita(a, id);
  return { ok: true, id, file: r.output.clip[0].file };
}

// Il video com'è: una copia del file, subito. Dal web la fa «Salva video come…», nella pagina.
async function copiaUguale(a) {
  const D = downloads();
  const nome = path.basename(a.percorso);
  const v = D.beginManual({ url: FD().indirizzoDi(a.percorso), filename: nome, totalBytes: a.peso, scope: scopeDi(a), webContents: a.wc });
  a.inUscita = v.id;
  try {
    const finale = D.uniquePath(v.cartella(), nome);
    await fsp.copyFile(a.percorso, finale, fs.constants.COPYFILE_EXCL);
    v.done(finale);
    segnaUscita(a, v.id);
    return { ok: true, id: v.id, file: path.basename(finale) };
  } catch (e) {
    const frase = e && e.code === 'ENOSPC' ? 'Non c’è abbastanza spazio sul disco per la copia.' : 'Non sono riuscito a scrivere la copia nei Download.';
    v.fail(frase);
    return { ok: false, frase };
  }
}

// Ctrl+Z su un'uscita: il file va nel cestino del sistema, da dove si riprende.
async function annullaUscita(a, id) {
  if (!a.uscite.includes(id)) return { ok: false };
  const D = downloads();
  const p = D.percorsoDi(id, scopeDi(a));
  a.uscite = a.uscite.filter((x) => x !== id);
  try {
    if (p) await require('./cestino').cestina(p);
    D.remove(id, scopeDi(a));
    return { ok: true };
  } catch (_) { return { ok: false, frase: 'Il file non è andato nel cestino: toglilo dalla cartella Download.' }; }
}

const FOTO = /^data:image\/png;base64,[a-z0-9+/=]+$/i;
const FOTO_MAX = 200 * 1024 * 1024;
const eUnaFoto = (dataUrl) => typeof dataUrl === 'string' && dataUrl.length <= FOTO_MAX && FOTO.test(dataUrl);
async function salvaFoto(a, dataUrl, t) {
  if (!eUnaFoto(dataUrl)) return { ok: false };
  const D = downloads();
  const nome = `${senzaEstensione(nomeDi(a.url, a.percorso)).slice(0, 90)} ${T(t).replace(/:/g, '.')}.png`;
  const byte = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  const v = D.beginManual({ url: a.url, filename: nome, totalBytes: byte.length, scope: scopeDi(a), webContents: a.wc });
  try {
    const finale = D.uniquePath(v.cartella(), D.safeName(nome));
    await fsp.writeFile(finale, byte, { flag: 'wx' });
    v.done(finale);
    segnaUscita(a, v.id);
    return { ok: true, id: v.id, file: path.basename(finale) };
  } catch (_) { v.fail(); return { ok: false, frase: 'Non sono riuscito a salvare la foto nei Download.' }; }
}

// Un video girato si porta fuori girato: il giro si scrive in una copia appena lo si gira, perché al trascinamento il
// sistema vuole il file già pronto. Oltre questo peso la copia costerebbe disco a chi gira solo per guardare.
const UN_ORA_MS = 3600 * 1000;
const GIRATA_MAX = 500 * 1024 * 1024;
function gira(a, ruota) {
  if (a.girata && a.girata.ruota === ruota) return { ok: true };
  if (a.girata) a.girata.via();
  a.girata = null;
  if (!a.percorso || !taglia() || ![90, 180, 270].includes(ruota) || a.peso > GIRATA_MAX) return { ok: false };
  const g = { ruota, dir: '', file: '', ferma: false };
  // Chi ha appena ricevuto il file lo sta forse ancora leggendo: `dopo` gli lascia il tempo.
  g.via = (dopo = 0) => { g.ferma = true; if (g.dir) setTimeout(() => fs.rm(g.dir, { recursive: true, force: true }, () => {}), dopo).unref(); };
  a.girata = g;
  (async () => {
    g.dir = await nuovaCartella();
    const file = path.join(g.dir, downloads().safeName(`${senzaEstensione(path.basename(a.percorso)).slice(0, 90)} (girato).mp4`));
    const ffmpeg = await Clip().trovaFfmpeg({ soloQuello: true });
    const rapporto = ffmpeg && !g.ferma ? await Clip().rapportoDi(ffmpeg, a.percorso) : '';
    const argomenti = rapporto && Modifiche().argomentiSenzaRifare({ ingresso: a.percorso, uscita: file, modifiche: { ruota }, rapporto });
    if (argomenti && (await Clip().eseguiFfmpeg(ffmpeg, argomenti, { fermato: () => g.ferma })).codice === 0) g.file = file;
  })().catch(() => {}).finally(() => { if (g.ferma) g.via(); });
  return { ok: true };
}

// Il video, o il fotogramma copiato, trascinato fuori dalla scheda come da una cartella del sistema. `girato`: il video è
// uscito col suo giro.
async function trascina(a, { dataUrl = '', t = 0, ruota = 0 }) {
  const girato = !dataUrl && !!(ruota && a.girata && a.girata.ruota === ruota && a.girata.file);
  let file = girato ? a.girata.file : a.percorso;
  try {
    if (dataUrl) {
      if (!eUnaFoto(dataUrl)) return { ok: false };
      const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'filo-foto-'));
      file = path.join(dir, downloads().safeName(`${senzaEstensione(nomeDi(a.url, a.percorso)).slice(0, 90)} ${T(t).replace(/:/g, '.')}.png`));
      await fsp.writeFile(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
      // Chi riceve il file lo legge al rilascio: dopo un'ora non serve più a nessuno.
      setTimeout(() => fs.rm(dir, { recursive: true, force: true }, () => {}), UN_ORA_MS).unref();
    }
    if (!file) return { ok: false };
    a.wc.startDrag({ file, icon: await require('./aiutoDocumenti').iconaDi(file) });
    return { ok: true, girato };
  } catch (_) { return { ok: false, frase: 'Non sono riuscito a prendere il file: aprilo dalla sua cartella e trascinalo da lì.' }; }
}

// Condividi: un file del computer si manda lui, il suo indirizzo altrove non apre niente. Un link chiesto a parole si copia;
// dall'icona passa per la strada di tutte le pagine (SN_ACTIONS.shareMedia).
async function condividiVideo(a) {
  const C = require('./condividi');
  if (a.percorso) {
    const { esito: come } = C.condividiFile(a.percorso, { win: a.win, mostra: (p) => { require('./cartelle/apri').mostra(p, a.win).catch(() => {}); } });
    return { ok: true, uscita: come, frase: come === 'cartella' ?'Il video è un file: te l’ho mostrato nella sua cartella, da lì lo alleghi o lo trascini.' : '' };
  }
  const Copia = require('./copiaUnica');
  const voce = Copia.link(a.url, nomeDi(a.url, ''));
  const { esito: come } = await C.copia(a.url, { scrivi: () => Copia.scrivi(voce) });
  if (come !== 'appunti') return { ok: false, frase: 'Gli appunti non si sono lasciati scrivere: riprova.' };
  if (!a.incognito) await require('./cronologiaAppunti').aggiungi({ type: 'text', text: a.url, html: voce.html }).catch(() => {});
  return { ok: true, uscita: 'appunti', frase: 'L’indirizzo del video è negli appunti.' };
}

// ── Il link che non dà più il video ──────────────────────────────────────────

const copiaTenuta = (sender, url) => downloads().list(downloads().scopeOfWindow(sender.win))
  .find((r) => r.state === 'completed' && !r.missing && r.savePath && senzaPunto(r.url) === senzaPunto(url) && L().eVideo(r.savePath)) || null;

// L'indirizzo che la scheda non ha raggiunto (sito giù, niente rete), quando mostra la pagina d'errore di Filo.
function nonArrivato(sender) {
  try {
    if (sender.frame && sender.frame !== sender.wc.mainFrame) return '';
    const p = globalThis.SN_NET_ERROR.parse(sender.wc.getURL());
    return p && Number(p.code) < 0 && /^https?:/i.test(p.target || '') ? p.target : '';
  } catch (_) { return ''; }
}

// La pagina d'errore del sito al posto di un video. Vale per ciò che si è già visto qui, e per l'indirizzo di un file video
// che il sito dice di non avere più: un altro no può essere una pagina che serve (un accesso).
// `codice`: la risposta del sito, che la pagina conosce prima che qui arrivi l'evento della navigazione.
async function assente(sender, codice) {
  const giu = nonArrivato(sender);
  if (giu) return { ok: !!copiaTenuta(sender, giu) && (await impostazioni()).attivo && !(await spentoSulSito(giu)) };
  const url = indirizzoDellaScheda(sender);
  if (!/^https?:/i.test(url) || !(codice >= 400) || aperti.has(sender.wc)) return { ok: false };
  const visto = carica().has(`w:${doveDi(url)}`);
  const tolto = codice === 404 || codice === 410;
  if (!visto && !(tolto && L().eVideo(new URL(url).pathname))) return { ok: false };
  if (!(await impostazioni()).attivo || await spentoSulSito(url)) return { ok: false };
  const c = copiaTenuta(sender, url);
  return { ok: true, nome: nomeDi(url, ''), tolto, tenuta: !!c };
}
function apriTenuta(sender) {
  const c = copiaTenuta(sender, nonArrivato(sender) || indirizzoDellaScheda(sender));
  return c ? downloads().openFile(c.id, {}, downloads().scopeOfWindow(sender.win)) : { ok: false };
}

// «Apri nel lettore di Filo» chiede il video da solo, fuori dalla sua pagina: certi siti lì non lo danno. true, false, o
// null se non si è capito.
const ATTESA_PROVA_MS = 6000;
async function siApreDaSolo(sender, url) {
  const P = require('./perContoDellaScheda');
  const basta = new AbortController();
  const t = setTimeout(() => basta.abort(), ATTESA_PROVA_MS);
  try {
    const r = await P.perContoDellaScheda(sender, url, { ...P.opzioniPerByte({ kind: 'video' }), conReferer: false, signal: basta.signal });
    const h = (n) => String(r.headers.get(n) || '');
    const si = r.ok && /^video\//i.test(h('content-type')) && !/^\s*attachment/i.test(h('content-disposition'));
    r.body?.cancel().catch(() => {});
    return si;
  } catch (_) { return null; } finally { clearTimeout(t); }
}

// ── La chat ──────────────────────────────────────────────────────────────────

// Quello che la chat sa del video aperto: dov'è, a che punto, il pezzo segnato. Il resto lo chiede coi suoi strumenti.
const contesto = (a, s) => L().contesto({ nome: nomeDi(a.url, a.percorso), percorso: a.percorso, url: a.url }, s);

// Il video di un minuto cliccato in chat: il suo lettore, se è aperto in questa finestra, o una scheda nuova a quel punto.
async function vaiAlMinuto(win, dove, da) {
  const file = path.isAbsolute(dove);
  const a = [...aperti.values()].find((x) => x.win === win && !x.wc.isDestroyed() && (file ? x.percorso === dove : x.url === dove));
  if (a) {
    try { if (win._filoTabs.activeId !== a.tab.id) win._filoTabs.activate(a.tab.id); } catch (_) {}
    return comanda(a, { cosa: 'vai', da });
  }
  const ancora = `#t=${Math.floor(da)}`;
  if (file) return L().eVideo(dove) ? FD().apriDaUnClic(win, FD().indirizzoDi(dove), { ancora }) : { ok: false };
  if (!/^https?:\/\//i.test(dove)) return { ok: false };
  return { ok: !!win._filoTabs.openTab(senzaPunto(dove) + ancora, { daGesto: true }) };
}

// Un testo parte solo dal video del computer: il documento di un video del web lo legge e lo riscrive la pagina che l'ha
// aperto, se è dello stesso sito. Da lì si apre la chat, e l'utente scrive in lei.
function chiedi(a, domanda, s) {
  const chat = a.win && a.win._filoTabs && a.win._filoTabs.chatAccanto;
  const testo = String(domanda || '').trim();
  if (!chat || !testo === !!a.percorso) return { ok: false };
  return chat.apri({ riferimento: { titolo: nomeDi(a.url, a.percorso), testo: contesto(a, s), carta: `video:${a.id}` }, invia: testo });
}

// Il lettore su cui agisce la chat: la scheda davanti, o l'ultimo usato di quella finestra.
function delLaFinestra(win) {
  const suoi = [...aperti.values()].filter((a) => a.win === win && !a.wc.isDestroyed());
  const attiva = win && win._filoTabs ? win._filoTabs.activeId : null;
  return suoi.find((a) => a.tab.id === attiva) || suoi.sort((x, y) => y.usato - x.usato)[0] || null;
}

const inAttesa = new Map();
let progressivo = 0;
const ATTESA_COMANDO_MS = 15000;
// Un comando alla pagina del lettore → il suo esito { ok, frase?, stato? }.
function comanda(a, comando) {
  a.usato = Date.now();
  progressivo += 1;
  const id = progressivo;
  return new Promise((ok) => {
    const t = setTimeout(() => { inAttesa.delete(id); ok({ ok: false, frase: 'Il lettore non ha risposto.' }); }, ATTESA_COMANDO_MS);
    inAttesa.set(id, { wc: a.wc, cosa: comando && comando.cosa, fine: (r) => { clearTimeout(t); inAttesa.delete(id); ok(r); } });
    try { a.wc.send('filo:broadcast', { type: globalThis.SN_MSG.MSG.LETTORE_VIDEO_COMANDO, id, comando }); } catch (_) { inAttesa.get(id)?.fine({ ok: false, frase: 'La scheda del video è chiusa.' }); }
  });
}
// Ciò che il lettore chiede per conto di un comando della chat: il gesto è di là, e vale per quella cosa sola, una volta.
const COMANDO_DI = { foto: 'fotogramma', esce: 'salva_pezzo', copia: 'salva_copia', condividi: 'condividi' };
function chiestoInChat(wc, op) {
  const cosa = Object.hasOwn(COMANDO_DI, op) ? COMANDO_DI[op] : '';
  const x = cosa && [...inAttesa.values()].find((y) => y.wc === wc && y.cosa === cosa && !y.speso);
  if (!x) return false;
  x.speso = true;
  return true;
}
// «Salva una copia» di un video del web passa dagli scaricamenti della pagina: vale per l'indirizzo di quel video.
function copiaChiestaInChat(sender, indirizzo) {
  const a = sender && sender.wc ? aperti.get(sender.wc) : null;
  if (!a || (sender.frame && sender.wc.mainFrame && sender.frame !== sender.wc.mainFrame)) return false;
  return senzaPunto(indirizzo) === senzaPunto(a.url) && chiestoInChat(sender.wc, 'copia');
}
function esito(wc, msg) {
  const x = inAttesa.get(Number(msg.id));
  if (!x || x.wc !== wc) return { ok: false };
  const r = msg.esito && typeof msg.esito === 'object' ? msg.esito : {};
  x.fine({ ok: r.ok === true, frase: String(r.frase || '').slice(0, 300), stato: L().daRicordare(r.stato), fermo: r.fermo === true, muto: r.muto === true, uscita: L().USCITE.includes(r.uscita) ? r.uscita : '' });
  return { ok: true };
}

// L'esito di un comando dato in chat, e come lo legge il modello. Il nome del video lo sceglie il sito, e qui sembrerebbe
// parola di Filo: non ci entra, e nemmeno quello dei file che ne nascono.
function perLaChat(c, r) {
  const s = r.stato || {};
  return { cosa: c.cosa, punto: T(s.t), durata: s.durata ? T(s.durata) : '-', fermo: r.fermo === true, velocita: s.velocita || 1,
    ...(s.specchio ? { specchio: true } : {}), ...(s.ruota ? { ruota: s.ruota } : {}), ...(r.muto ? { muto: true } : {}), ...(r.uscita ? { uscita: r.uscita } : {}),
    ...(c.da != null ? { da: T(c.da) } : {}), ...(c.a != null ? { a: T(c.a) } : {}), ...(s.pezzo ? { pezzo: `da ${T(s.pezzo.da)} a ${T(s.pezzo.a)}` } : {}),
    ...(r.frase ? { frase: r.frase } : {}) };
}
function esitiPerModello(actions) {
  const E = globalThis.SN_ESTERNO;
  const pulito = (x) => (E && E.perCanaleSistema ? E.perCanaleSistema(String(x || '')) : String(x || ''));
  return (Array.isArray(actions) ? actions : []).filter((x) => x && String(x.type || '').toUpperCase() === 'COMANDA_VIDEO' && x._output).map(({ _output: o }) => {
    if (o.error) return `[Il video NON ha eseguito il comando: ${pulito(o.error)}. Non dire che è fatto.]`;
    const dove = o.punto && o.punto !== '-' ? ` Adesso è a ${o.punto} di ${o.durata}, ${o.fermo ? 'fermo' : 'in corso'}${o.velocita !== 1 ? `, a ${o.velocita}×` : ''}${L().vista(o) ? `, ${L().vista(o)}` : ''}${o.muto ? ', senza audio' : ''}${o.pezzo ? `, pezzo segnato ${o.pezzo}` : ''}.` : '';
    return `[Comando «${o.cosa}» eseguito sul video aperto.${dove}${o.frase ? ` ${pulito(o.frase)}` : ''} Un minuto scritto nella risposta (12:03) si clicca, e il video ci va.]`;
  }).join('\n\n');
}

// ── Le strade ────────────────────────────────────────────────────────────────

function finestraPer(scope = '') {
  const { BrowserWindow } = require('electron');
  const giuste = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w._filoTabs && downloads().scopeOfWindow(w) === String(scope || ''));
  return giuste.find((w) => w === BrowserWindow.getFocusedWindow()) || giuste[0] || null;
}

// Un video finito nei Download (o appena registrato) si apre qui; false: chi chiama lo apre col suo programma.
async function apriScaricato(percorso, scope = '') {
  if (!L().eVideo(percorso) || !(await impostazioni()).attivo) return false;
  const win = finestraPer(scope);
  if (!win) return false;
  const r = await FD().apriDaUnClic(win, FD().indirizzoDi(percorso));
  if (!r.ok) return false;
  try { if (win.isMinimized()) win.restore(); win.focus(); } catch (_) {}
  return true;
}

module.exports = {
  impostazioni, imposta, aiLettori, fileDellaScheda, eIlVideoDellaScheda, schedaDelVideo, soloLaVoce, apri, salva, prepara, stato, risposta, esce, avanzaUscita, copiaUguale, annullaUscita, eUnaFoto, salvaFoto, gira, trascina, condividiVideo, assente, apriTenuta, siApreDaSolo, chiedi, contesto, vaiAlMinuto, comanda, chiestoInChat, tipoInArrivo, copiaChiestaInChat, esito,
  perLaChat, esitiPerModello, delLaFinestra, apriScaricato, dimentica, impronta, aperto: (wc) => aperti.get(wc) || null, scrivi, nomeDi,
};
