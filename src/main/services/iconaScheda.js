// Icona di una scheda: la scarica il main con la sessione della scheda e la consegna come data: URL. La barra non carica
// mai un indirizzo dichiarato da una pagina: girerebbe con i cookie, il proxy e la cache di un'altra sessione (#1083).
// Rete di casa e cookie: perContoDellaScheda.js. Prove: tests/unit/iconaScheda.test.mjs, tests/icona-scheda-sessione.spec.mjs.

'use strict';

const { perConto } = require('./perContoDellaScheda');
const { stessoSito } = require('../../shared/stessoSito');

// Una favicon vera sta sotto i 400 KB (un .ico col 256 px non compresso): oltre, la scheda resta senza icona.
const TETTO_BYTE = 1024 * 1024;
const ATTESA_MS = 15000;
// Le icone dichiarate oltre le prime dieci non servono mai: una pagina che ne elenca mille non fa mille richieste.
const MAX_CANDIDATI = 10;

const FIRME = [
  [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'image/png'],
  [[0xff, 0xd8, 0xff], 'image/jpeg'],
  [[0x47, 0x49, 0x46, 0x38], 'image/gif'],
  [[0x00, 0x00, 0x01, 0x00], 'image/x-icon'],
  [[0x00, 0x00, 0x02, 0x00], 'image/x-icon'],
  [[0x42, 0x4d], 'image/bmp'],
];

// Radice <svg> dopo dichiarazione, commenti e doctype: una pagina 404 con dentro un'icona svg non è un'icona.
const RADICE_SVG = /^\uFEFF?\s*(<\?xml[^>]*\?>\s*)?((<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>)\s*)*<svg[\s>]/i;

// Il tipo lo dicono i byte, non l'intestazione del server né il data: URL della pagina.
function tipoImmagine(buf) {
  if (!buf || !buf.length) return '';
  for (const [firma, tipo] of FIRME) {
    if (buf.length >= firma.length && firma.every((b, i) => buf[i] === b)) return tipo;
  }
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 12 && buf.toString('latin1', 4, 8) === 'ftyp' && /^avi[fs]$/.test(buf.toString('latin1', 8, 12))) return 'image/avif';
  if (RADICE_SVG.test(buf.toString('utf8', 0, Math.min(buf.length, 8192)))) return 'image/svg+xml';
  return '';
}
// Tutti i tipi che tipoImmagine può dare: chi accetta le icone delle schede (il gettone, #2085) si confronta con questi.
const TIPI = [...new Set([...FIRME.map(([, t]) => t), 'image/webp', 'image/avif', 'image/svg+xml'])];

function bytesDaDataUrl(url) {
  const m = /^data:([^,]*),([\s\S]*)$/i.exec(String(url || ''));
  if (!m) return null;
  const grezzo = m[2].replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return /;\s*base64\s*$/i.test(m[1]) ? Buffer.from(grezzo, 'base64') : Buffer.from(grezzo, 'latin1');
}

// Solo una risposta del sito dice che l'icona non c'è; rete, tempo scaduto, troppe richieste o un server in difficoltà sono
// guasti passeggeri (`passeggero`), che chi chiede una volta sola riprova (iconeVecchie.js, #1273.2).
// Una risposta che può essere del portale d'accesso di un Wi-Fi è passeggera anche lei (#1273.11).
const STATI_PASSEGGERI = new Set([408, 425, 429]);
// Le icone una pagina le dichiara in testa: della home basta l'inizio.
const TETTO_PAGINA = 512 * 1024;

const MAX_RIMANDI = 20; // quanti ne segue una pagina
const originePagina = (u) => { try { const x = new URL(String(u || '')); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch (_) { return ''; } };

// La richiesta di un'icona, o della home che la dichiara, per conto di `pagina`: { res, primo }, dove `primo` è il primo
// rimando, da cui si riconosce un portale. `{ diCasa: true }` se porta nella rete di casa e la pagina non ci sta: quel no
// non cambia riprovando.
async function chiediPer(ses, url, { pagina, cookie, signal }) {
  let primo = '';
  try {
    const res = await perConto({ ses, pagina, origine: originePagina(pagina) }, url, {
      credenziali: cookie ? 'include' : 'omit', cookieStessoSito: true, lanSeLaPaginaCiSta: true, accetta: '*/*',
      maxRedirect: MAX_RIMANDI, signal, redirectAmmesso: (_da, verso) => { primo = primo || verso.href; return true; },
    });
    return { res, primo };
  } catch (e) {
    if (!e || e.message !== 'blocked-private-address') throw e;
    return { diCasa: true, primo };
  }
}

// Il passaggio da http a https, o alla home, dentro lo stesso sito non è un portale.
const altroSito = (url, dove) => !!dove && !stessoSito(url, dove);

// Un rifiuto è del sito, salvo quello di un portale che ci è arrivato con un rimando a un altro sito (spesso un indirizzo di casa).
function rifiutoPasseggero(url, { res, primo }, sonda = true) {
  if (res && (res.status >= 500 || STATI_PASSEGGERI.has(res.status))) return true;
  return sonda && altroSito(url, primo);
}

// I byte di una risposta 2xx fino a `tetto`; oltre, `troppo` (o il solo inizio, con `tronca`).
async function leggi(res, tetto, tronca = false) {
  if (!tronca && Number(res.headers.get('content-length')) > tetto) return { troppo: true };
  const lettore = res.body.getReader();
  const pezzi = [];
  let tot = 0;
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    tot += value.length;
    if (tot > tetto && !tronca) return { troppo: true };
    pezzi.push(Buffer.from(value));
    if (tronca && tot >= tetto) break;
  }
  const buf = Buffer.concat(pezzi);
  return { buf: tronca ? buf.subarray(0, tetto) : buf };
}

async function conAttesa(fn) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ATTESA_MS);
  try {
    return await fn(ctrl.signal);
  } catch (_) {
    return { passeggero: true };
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
}

// `sonda`: chi riprova solo i guasti passeggeri chiede dove porta il rimando; la barra non ne ha bisogno.
function scarica(ses, url, { cookie, sonda, pagina }) {
  return conAttesa(async (signal) => {
    const r = await chiediPer(ses, url, { pagina, cookie, signal });
    if (r.diCasa || !r.res.ok || !r.res.body) return { passeggero: rifiutoPasseggero(url, r, sonda) };
    const { buf, troppo } = await leggi(r.res, TETTO_BYTE);
    if (troppo) return {};
    if (tipoImmagine(buf) || !sonda) return { buf };
    // Una pagina al posto dell'icona è la risposta del sito solo se un suo rimando ce l'ha portata: senza rimando può essere
    // il portale che intercetta la richiesta, con un rimando a un altro sito lo è.
    return { buf, passeggero: !r.primo || altroSito(url, r.primo) };
  });
}

// Le pagine di Filo prendono la loro icona dal protocollo interno, che di rete non ne fa.
function daFilo(ses, url) {
  return conAttesa(async (signal) => {
    const res = await ses.fetch(url, { signal });
    return res.ok && res.body ? { buf: (await leggi(res, TETTO_BYTE)).buf } : {};
  });
}

const ENTITA = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'" };
const attributo = (tag, nome) => {
  const m = new RegExp(`\\s${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '').trim().replace(/&(amp|quot|apos|lt|gt|#39);/gi, (_, e) => ENTITA[e.toLowerCase()]) : '';
};

// Le icone che un testo html dichiara, risolte su `pagina` (o sul suo <base>): prima `icon`, poi quelle per i telefoni.
function iconeDichiarate(html, pagina) {
  const testo = String(html || '');
  let base = pagina;
  const b = /<base\b[^>]*>/i.exec(testo);
  try { if (b && attributo(b[0], 'href')) base = new URL(attributo(b[0], 'href'), pagina).href; } catch (_) {}
  const icone = [];
  const telefoni = [];
  for (const [tag] of testo.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attributo(tag, 'rel').toLowerCase().split(/\s+/);
    const href = attributo(tag, 'href');
    let u = '';
    try { u = href ? new URL(href, base).href : ''; } catch (_) {}
    if (!/^(https?:|data:image\/)/i.test(u)) continue;
    if (rel.includes('icon')) icone.push(u);
    else if (rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed')) telefoni.push(u);
  }
  return [...new Set([...icone, ...telefoni])].slice(0, MAX_CANDIDATI);
}

// Dove la home di un sito dice di tenere la sua icona, per chi non l'ha trovata all'indirizzo solito (#1273.11): senza cookie,
// solo l'inizio della pagina. Rete, server in difficoltà o un rimando a un altro sito (un portale) sono `passeggero`.
function dichiarateDalSito(ses, pagina) {
  return conAttesa(async (signal) => {
    const res = await ses.fetch(pagina, { signal, credentials: 'omit', redirect: 'follow' });
    if (!res.ok || !res.body) return { candidati: [], passeggero: await rifiutoPasseggero(ses, pagina, res, false) };
    const { buf } = await leggi(res, TETTO_PAGINA, true);
    const dove = await primoRimando(ses, pagina, false);
    if (altroSito(pagina, dove)) return { candidati: [], passeggero: true };
    let base = pagina;
    try { if (dove) base = new URL(dove, pagina).href; } catch (_) {}
    return { candidati: iconeDichiarate(buf.toString('utf8'), base) };
  }).then((r) => ({ candidati: [], ...r }));
}

// L'icona dichiarata dalla home `pagina` (con la barra finale) per chi non l'ha trovata a /favicon.ico, che non si richiede:
// la regola sola per le voci salvate (iconeVecchie.js) e per i siti suggeriti (iconeSiti.js, #2950).
async function iconaDallaHome(ses, pagina, { dichiarate = dichiarateDalSito, chiedi = (lista) => iconaPer(ses, lista, { cookie: false }) } = {}) {
  const d = await dichiarate(ses, pagina);
  const nuove = (d.candidati || []).filter((u) => u !== `${pagina}favicon.ico`);
  const r = nuove.length ? await chiedi(nuove) : {};
  return { dato: r.dato || '', passeggero: !!d.passeggero || !!r.passeggero };
}

// Una pagina web può dichiarare come icona un indirizzo qualunque: file: e i protocolli interni non si seguono.
function bytesDi(ses, url, { interna, cookie, sonda }) {
  const schema = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase() || '';
  if (schema === 'data') return Promise.resolve({ buf: bytesDaDataUrl(url) });
  if (schema === 'http' || schema === 'https' || (schema === 'filo' && interna)) return scarica(ses, url, cookie, sonda);
  return Promise.resolve({});
}

// L'ultima volta che un sito ha dato un'icona vera dalla rete, da qualunque scheda o giro: dice a iconeVecchie.js che la
// connessione c'era. Un portale non dà immagini, quindi non la tiene viva.
let reteVista = 0;
const reteVistaAlle = () => reteVista;
// Chi ha avuto giri senza risposta si fa chiamare alla prima icona vera, per ripartire subito (#1273.12).
const allaRete = new Set();
function quandoRete(fn) {
  allaRete.add(fn);
  return () => allaRete.delete(fn);
}
function reteArrivata() {
  reteVista = Date.now();
  for (const fn of [...allaRete]) { try { fn(reteVista); } catch (_) {} }
}

// `candidati`: gli indirizzi di page-favicon-updated, nell'ordine della pagina. Torna il primo che è davvero un'immagine.
// `cookie: false` per chi chiede l'icona senza avere il sito aperto: a quel sito non si dice chi la vuole.
// I cookie vanno solo a un'icona del sito di `pagina`: a un altro la pagina darebbe i soli SameSite=None, inutili a un'icona.
// `sonda`: un portale d'accesso conta come guasto passeggero, al costo di una richiesta in più per ogni risposta senza icona.
async function iconaPer(ses, candidati, { interna = false, vivo = () => true, cookie = true, pagina = '', sonda = false } = {}) {
  const lista = (Array.isArray(candidati) ? candidati : []).filter((u) => typeof u === 'string' && u).slice(0, MAX_CANDIDATI);
  let passeggero = false;
  for (const url of lista) {
    if (!vivo()) break;
    const { buf, passeggero: guasto } = await bytesDi(ses, url, { interna, cookie: cookie && stessoSitoWeb(pagina, url), sonda });
    const tipo = buf && buf.length <= TETTO_BYTE ? tipoImmagine(buf) : '';
    if (tipo && /^https?:/i.test(url)) reteArrivata();
    if (tipo) return { url, dato: `data:${tipo};base64,${buf.toString('base64')}` };
    if (guasto) passeggero = true;
  }
  return passeggero ? { url: '', dato: '', passeggero: true } : { url: '', dato: '' };
}

module.exports = { iconaPer, dichiarateDalSito, iconaDallaHome, iconeDichiarate, tipoImmagine, bytesDaDataUrl, reteVistaAlle, quandoRete, TETTO_BYTE, TIPI };
