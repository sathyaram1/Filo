// Icona di una scheda: la scarica il main con la sessione della scheda e la consegna come data: URL.
// La barra non carica mai un indirizzo dichiarato da una pagina: girerebbe con i cookie, il proxy e la cache di un'altra sessione (#1083).
// Prove: tests/unit/iconaScheda.test.mjs, tests/icona-scheda-sessione.spec.mjs.

'use strict';

const { stessoSitoWeb } = require('./perContoDellaScheda');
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

// La fetch di Electron non dice dove l'ha portata un rimando (`redirected` e `url` restano quelli della richiesta): il primo
// salto si chiede a parte, solo per una risposta che non è un'immagine. Senza Electron (unit) non c'è salto da vedere.
function primoRimando(ses, url, cookie) {
  return new Promise((risolvi) => {
    let req;
    try {
      req = require('electron').net.request({ url, session: ses, redirect: 'manual', useSessionCookies: !!cookie });
    } catch (_) { risolvi(''); return; }
    let timer = null;
    const fine = (dove) => { clearTimeout(timer); try { req.abort(); } catch (_) {} risolvi(dove); };
    timer = setTimeout(() => fine(''), ATTESA_MS);
    req.on('redirect', (_stato, _metodo, dove) => fine(String(dove || '')));
    req.on('response', () => fine(''));
    req.on('error', () => fine(''));
    try { req.end(); } catch (_) { fine(''); }
  });
}

// Il passaggio da http a https, o alla home, dentro lo stesso sito non è un portale.
async function portataAltrove(ses, url, res, cookie) {
  const dove = res.redirected && res.url ? res.url : await primoRimando(ses, url, cookie);
  return !!dove && !stessoSito(url, dove);
}

async function scarica(ses, url, cookie) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ATTESA_MS);
  try {
    const res = await ses.fetch(url, { signal: ctrl.signal, credentials: cookie ? 'include' : 'omit', redirect: 'follow' });
    // Un portale risponde con la sua pagina: un rifiuto (404, 403) è del sito, e non vale una seconda richiesta.
    if (!res.ok || !res.body) return { passeggero: res.status >= 500 || STATI_PASSEGGERI.has(res.status) || (!!res.redirected && !!res.url && !stessoSito(url, res.url)) };
    if (Number(res.headers.get('content-length')) > TETTO_BYTE) return {};
    const lettore = res.body.getReader();
    const pezzi = [];
    let tot = 0;
    for (;;) {
      const { done, value } = await lettore.read();
      if (done) break;
      tot += value.length;
      if (tot > TETTO_BYTE) return {};
      pezzi.push(Buffer.from(value));
    }
    const buf = Buffer.concat(pezzi);
    return { buf, altrove: !tipoImmagine(buf) && await portataAltrove(ses, url, res, cookie) };
  } catch (_) {
    return { passeggero: true };
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
}

// Una pagina web può dichiarare come icona un indirizzo qualunque: file: e i protocolli interni non si seguono.
function bytesDi(ses, url, { interna, cookie }) {
  const schema = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase() || '';
  if (schema === 'data') return Promise.resolve({ buf: bytesDaDataUrl(url) });
  if (schema === 'http' || schema === 'https' || (schema === 'filo' && interna)) return scarica(ses, url, cookie);
  return Promise.resolve({});
}

// `candidati`: gli indirizzi di page-favicon-updated, nell'ordine della pagina. Torna il primo che è davvero un'immagine.
// `cookie: false` per chi chiede l'icona senza avere il sito aperto: a quel sito non si dice chi la vuole.
// I cookie vanno solo a un'icona del sito di `pagina`: a un altro la pagina darebbe i soli SameSite=None, inutili a un'icona.
async function iconaPer(ses, candidati, { interna = false, vivo = () => true, cookie = true, pagina = '' } = {}) {
  const lista = (Array.isArray(candidati) ? candidati : []).filter((u) => typeof u === 'string' && u).slice(0, MAX_CANDIDATI);
  let passeggero = false;
  for (const url of lista) {
    if (!vivo()) break;
    const { buf, passeggero: guasto, altrove } = await bytesDi(ses, url, { interna, cookie: cookie && stessoSitoWeb(pagina, url) });
    const tipo = buf && buf.length <= TETTO_BYTE ? tipoImmagine(buf) : '';
    if (tipo) return { url, dato: `data:${tipo};base64,${buf.toString('base64')}` };
    if (guasto || altrove) passeggero = true;
  }
  return passeggero ? { url: '', dato: '', passeggero: true } : { url: '', dato: '' };
}

module.exports = { iconaPer, tipoImmagine, bytesDaDataUrl, TETTO_BYTE, TIPI };
