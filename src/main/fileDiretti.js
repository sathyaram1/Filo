// Script e fogli di stile delle pagine filo:// serviti da Electron senza passare dal processo principale: una pagina ne
// chiede più di cento, e col principale occupato ognuno aspettava il suo turno. Gli indirizzi li riscrive protocol.js
// nell'HTML che serve; documenti, pause, rimandi e icone restano al suo handler.

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');

const Insieme = require('./scriptInsieme');

const SCHEMA = 'filo-file';
const SRC = path.join(__dirname, '..');

// Solo sottorisorse: un documento aperto da qui non avrebbe la CSP delle pagine di Filo, quindi non può fare niente.
const INTESTAZIONI = Object.freeze({ 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox" });

// Le cartelle in pausa restano fuori: lì decide l'handler, richiesta per richiesta.
const FUORI = new Set(['redteam', 'decks']);

// Un ascoltatore di webRequest senza filtro riporterebbe ognuno di questi file nel processo principale.
const SENZA_FILE_DIRETTI = Object.freeze({ urls: ['<all_urls>'], excludeUrls: [`${SCHEMA}://*/*`] });

let cartelle = null;
/** host[/primo pezzo] → cartella su disco. */
function rotte() {
  if (cartelle) return cartelle;
  const pagine = path.join(SRC, 'pages');
  cartelle = new Map([
    ['shared', path.join(SRC, 'shared')],
    ['style', path.join(SRC, 'styles')],
    ['shell', path.join(SRC, 'renderer')],
    ['src/content', path.join(SRC, 'content')],
    ['src/vendor', path.join(SRC, 'vendor')],
    ['newtab', path.join(pagine, 'dashboard')],
  ]);
  for (const v of fs.readdirSync(pagine, { withFileTypes: true })) {
    if (v.isDirectory() && !FUORI.has(v.name.toLowerCase()) && !cartelle.has(v.name)) cartelle.set(v.name, path.join(pagine, v.name));
  }
  return cartelle;
}

const privilegi = { scheme: SCHEMA, privileges: { standard: true, secure: true, corsEnabled: true, codeCache: true } };

/** true se la sessione li serve; se no le pagine tengono gli indirizzi filo:// di sempre. */
function registra(protocollo) {
  if (typeof protocollo?.registerSource !== 'function') return false;
  try {
    if (protocollo.isProtocolHandled(SCHEMA)) return true;
    const { cartella } = Insieme.fonte(require('electron').app);
    if (cartella) try { fs.mkdirSync(cartella, { recursive: true }); } catch (_) { /* nel pacchetto c'è già, e non si scrive */ }
    const tutte = [...rotte(), ...(cartella ? [[Insieme.HOST, cartella]] : [])];
    protocollo.registerSource(SCHEMA, {
      routes: tutte.map(([dove, root]) => {
        const [host, pezzo] = dove.split('/');
        return { match: { host, ...(pezzo ? { path: `/${pezzo}/` } : {}) }, source: { type: 'directory', root, index: '', headers: INTESTAZIONI } };
      }),
    });
    return true;
  } catch (err) {
    console.warn('[Filo protocol] file diretti:', err?.message || err);
    return false;
  }
}

/** Il file di un indirizzo filo:// fra quelli serviti da qui, o null. */
function fileDi(url) {
  const pezzi = url.pathname.split('/').slice(1);
  const chiave = url.hostname === 'src' ? `src/${pezzi.shift()}` : url.hostname;
  const radice = rotte().get(chiave);
  if (url.protocol !== 'filo:' || !radice || !/\.(js|css)$/i.test(url.pathname)) return null;
  return path.join(radice, ...pezzi.map(decodeURIComponent));
}

const TAG = /<(?:script\b[^>]*?\bsrc|link\b(?=[^>]*\brel="stylesheet")[^>]*?\bhref)="([^"]+)"/gi;

const REGOLA = /(<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*\bcontent=")([^"]+)"/i;

// Menu, avvisi e fumetti portano una regola loro, più stretta: ogni fonte che ammette `filo:` ammette lo stesso posto
// anche per la via diretta, e nient'altro. Senza, i loro script venivano rifiutati e la superficie restava vuota.
function conLaViaDiretta(html, pagina) {
  const host = new URL(pagina).hostname;
  return html.replace(REGOLA, (_t, prima, regola) => `${prima}${regola.split(';').map((d) => {
    const [nome, ...fonti] = d.trim().split(/\s+/);
    if (nome !== 'script-src' && nome !== 'style-src') return d;
    const dirette = fonti.map((f) => (f === "'self'" ? `${SCHEMA}://${host}` : /^filo:/.test(f) ? f.replace(/^filo/, SCHEMA) : null)).filter(Boolean);
    return ` ${[nome, ...fonti, ...dirette].join(' ')}`;
  }).join(';')}"`);
}

/** L'HTML di `pagina` coi suoi script e stili chiesti direttamente; `visto` riceve il file di ognuno. */
function riscrivi(html, pagina, visto = () => {}) {
  return conLaViaDiretta(html, pagina).replace(TAG, (tag, dove) => {
    let url;
    try { url = new URL(dove, pagina); } catch (_) { return tag; }
    const file = fileDi(url);
    if (!file) return tag;
    visto(file);
    return `${tag.slice(0, -dove.length - 1)}${SCHEMA}${url.href.slice('filo'.length)}"`;
  });
}

// Quello che serve per il primo disegno viaggia dentro la pagina: chiesto a parte, si metteva in fila con cento script
// che non servono subito. Lo dice `data-dentro` nell'HTML. L'impronta apre la CSP a quel testo esatto, e a nient'altro.
const DENTRO = /<link rel="stylesheet" href="([^"]+)" data-dentro \/>|<script src="([^"]+)"((?: data-[\w-]+="[^"]*")*) data-dentro><\/script>/g;

const letti = new Map();
/** Testo e impronta di un file, riletti se cambia; null se chiuderebbe il suo tag prima della fine. */
function letto(file) {
  const { mtimeMs, size } = fs.statSync(file);
  const gia = letti.get(file);
  if (gia && gia.mtimeMs === mtimeMs && gia.size === size) return gia;
  // L'HTML riduce ogni fine riga a LF prima di calcolare l'impronta.
  const testo = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const v = {
    mtimeMs, size, testo, intero: !/<\/(script|style)|<!--/i.test(testo),
    impronta: `'sha256-${createHash('sha256').update(testo, 'utf8').digest('base64')}'`,
  };
  letti.set(file, v);
  return v;
}

/** Dopo `riscrivi`. { html, impronte }: la pagina coi file segnati già dentro, e le impronte degli script per la sua CSP. */
function incorpora(html, pagina) {
  const impronte = [];
  const nuovo = html.replace(DENTRO, (tag, stile, script, altro) => {
    try {
      const url = new URL(new URL(stile || script, pagina).href.replace(`${SCHEMA}:`, 'filo:'));
      const file = fileDi(url);
      const v = file && letto(file);
      if (!v || !v.intero) return tag;
      if (stile) return `<style data-dentro="${url.href}">${v.testo}</style>`;
      impronte.push(v.impronta);
      return `<script data-dentro="${url.href}"${altro}>${v.testo}</script>`;
    } catch (_) { return tag; }
  });
  return { html: nuovo, impronte };
}

// Solo dove su Windows si guadagna: l'editor con un file solo si apre 20 ms più tardi, le altre pagine non cambiano.
const IN_UN_FILE = new Set(['manage', 'downloads']);

/** Dopo `incorpora`: gli script che restano da chiedere, in fila, diventano uno (scriptInsieme.js). */
const unisci = (html, pagina, come) => {
  if (!come && !IN_UN_FILE.has(new URL(pagina).hostname)) return html;
  return Insieme.unisci(html, { ...(come || Insieme.fonte(require('electron').app)), fileDi, schema: SCHEMA });
};

/** Le pagine di Filo: { url, file }. */
function pagine() {
  const out = [];
  for (const [host, cartella] of rotte()) {
    if (host.includes('/') || !/[\\/](pages|renderer)([\\/]|$)/.test(cartella)) continue;
    for (const f of fs.readdirSync(cartella, { recursive: true })) {
      if (String(f).endsWith('.html')) out.push({ url: `filo://${host}/${String(f).split(path.sep).join('/')}`, file: path.join(cartella, String(f)) });
    }
  }
  return out;
}

const perIlPacchetto = (cartella) => Insieme.perIlPacchetto((come) => {
  for (const { url, file } of pagine()) {
    if (IN_UN_FILE.has(new URL(url).hostname)) unisci(incorpora(riscrivi(fs.readFileSync(file, 'utf8'), url), url).html, url, come);
  }
}, cartella);

module.exports = { SCHEMA, unisci, pagine, perIlPacchetto, IN_UN_FILE, SENZA_FILE_DIRETTI, FUORI, privilegi, registra, riscrivi, incorpora, rotte, INTESTAZIONI };
