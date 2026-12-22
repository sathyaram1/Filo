// Script e fogli di stile delle pagine filo:// serviti da Electron senza passare dal processo principale: una pagina ne
// chiede più di cento, e col principale occupato ognuno aspettava il suo turno. Gli indirizzi li riscrive protocol.js
// nell'HTML che serve; documenti, pause, rimandi e icone restano al suo handler.

const fs = require('node:fs');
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

let unisci = null;
// Dove stanno gli script uniti (scriptInsieme.js); senza Electron, nelle prove, non si uniscono.
function preparaInsieme() {
  const { app } = require('electron');
  const fissa = app.isPackaged && fs.existsSync(path.join(Insieme.NEL_PACCHETTO, Insieme.INDICE));
  if (app.isPackaged && !fissa) console.error('[Filo script insieme] mancano nel pacchetto: li compongo adesso');
  const cartella = fissa ? Insieme.NEL_PACCHETTO : path.join(app.getPath('userData'), 'script-insieme');
  if (!fissa) fs.mkdirSync(cartella, { recursive: true });
  unisci = Insieme.crea({ cartella, fissa, fileDi });
  rotte().set(Insieme.HOST, cartella);
}

/** Le pagine di Filo col loro file, per chi le unisce prima del pacchetto. */
function pagine() {
  const out = [];
  for (const [host, cartella] of rotte()) {
    if (host.includes('/') || host === 'newtab' || !/[\\/](pages|renderer)([\\/]|$)/.test(cartella)) continue;
    for (const f of fs.readdirSync(cartella, { recursive: true }).map(String).sort()) {
      if (f.endsWith('.html')) out.push({ pagina: `filo://${host}/${f.replaceAll('\\', '/')}`, file: path.join(cartella, f) });
    }
  }
  return out;
}

/** true se la sessione li serve; se no le pagine tengono gli indirizzi filo:// di sempre. */
function registra(protocollo) {
  if (typeof protocollo?.registerSource !== 'function') return false;
  try {
    if (protocollo.isProtocolHandled(SCHEMA)) return true;
    if (!unisci) preparaInsieme();
    protocollo.registerSource(SCHEMA, {
      routes: [...rotte()].map(([dove, root]) => {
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

/** L'HTML di `pagina` coi suoi script e stili chiesti direttamente; `visto` riceve il file di ognuno, `file` è il suo. */
function riscrivi(html, pagina, visto = () => {}, file = null) {
  if (unisci && file) html = unisci(html, pagina, file, 'filo');
  return conLaViaDiretta(html, pagina).replace(TAG, (tag, dove) => {
    let url;
    try { url = new URL(dove, pagina); } catch (_) { return tag; }
    const file = fileDi(url);
    if (!file) return tag;
    visto(file);
    return `${tag.slice(0, -dove.length - 1)}${SCHEMA}${url.href.slice('filo'.length)}"`;
  });
}

module.exports = { SCHEMA, SENZA_FILE_DIRETTI, FUORI, privilegi, registra, riscrivi, rotte, fileDi, pagine, INTESTAZIONI };
