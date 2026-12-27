// Protocollo filo://: serve pagine interne e asset dal disco (la tabella
// host → cartella sta in percorsoFilo.js). Registrato standard+secure+fetch, quindi
// non deve MAI servire un file fuori dalla root del progetto (filo://icone: dalla cartella dati).

const { protocol, net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { dentro } = require('./services/dentroCartella');
const { cartellaDelGioco } = require('./giochi');
const misure = require('./misure');
const { percorsoFilo } = require('./percorsoFilo');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');

// CSP applicata ai soli documenti HTML serviti via filo:// (vedi filoHandler).
const FILO_PAGE_CSP = [
  "default-src 'self' filo:",
  "script-src 'self' filo:",
  "style-src 'self' filo: 'unsafe-inline'",
  "img-src 'self' filo: data: blob: https:",
  "media-src 'self' filo: data: blob: https:",
  "font-src 'self' filo: data:",
  "connect-src 'self' filo: https: data: blob:",
  "frame-src 'self' filo: https:",
  // Un sito non incornicia una pagina di Filo (#1506).
  "frame-ancestors 'self' filo:",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');
const PDF_WORKER_CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'";
// La pagina del lettore mostra documenti scritti da altri: dal suo interno non esce niente verso il web.
const PDF_PAGE_CSP = FILO_PAGE_CSP.replace(/ https:/g, '');

function registerProtocolSchemes() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'filo',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
        // Senza, Electron tiene la cache del codice V8 solo per http(s) e ogni pagina interna ricompila i suoi script a ogni apertura (#1091).
        codeCache: true,
      },
    },
  ]);
}

// Un segmento `..` rimasto in `rel` (path relativo già decodificato) significa
// tentativo di uscire dalla cartella attesa. Lo schema filo è "standard": il
// parser normalizza i `..` NON codificati, ma i `..` percent-encoded (%2e%2e)
// sopravvivono e ridiventano `..` solo dopo decodeURIComponent — finendo in
// path.join. Esportato per i test.
// Le pagine in pausa, Red Team (#896) e Deck builder (#1592): a chi non le vede, ogni indirizzo della loro cartella
// risponde con la sola frase. Si decide dalla cartella, non dal nome: Windows porta allo stesso file anche con altri
// nomi (`::$DATA`, nome corto). La Bacheca no: in pausa resta la parte con le segnalazioni dell'utente.
// Lo script della pausa passa: è lui che la riapre quando la funzione torna visibile (#3002).
const CARTELLE_IN_PAUSA = [
  ['redteam', () => require('./services/redteamGate')],
  ['decks', () => require('./services/inPausa').cancello('mazzi')],
].map(([cartella, cancello]) => ({
  dir: path.join(SRC, 'pages', cartella),
  pausa: path.join(SRC, 'pages', cartella, 'pausa.html'),
  liberi: ['pausa.html', 'pausa.js'].map((f) => path.join(SRC, 'pages', cartella, f).toLowerCase()),
  cancello,
}));

/** La pagina della pausa da servire al posto di `resolved`, o null. */
async function paginaInPausa(resolved) {
  const p = resolved.toLowerCase();
  for (const c of CARTELLE_IN_PAUSA) {
    if (!dentro(c.dir.toLowerCase(), p) || c.liberi.includes(p)) continue;
    return (await c.cancello().assicura()).visible ? null : c.pausa;
  }
  return null;
}

function relIsUnsafe(rel) {
  return /(^|[\\/])\.\.([\\/]|$)/.test(String(rel || ''));
}

// Le pagine dell'owner entrate in Gestione (#1414): l'indirizzo di prima, da un link, un avviso salvato o una scheda
// riaperta, porta alla sezione. Qui e non nelle pagine: è l'unico punto da cui passano tutte le strade.
// La vecchia posta dei feedback è tolta (#1051): Gestione la sostituisce.
const INDIRIZZI_SPOSTATI = Object.freeze({
  'feedback/feedback.html': 'filo://manage/manage.html',
  'admin-defaults/admin-defaults.html': 'filo://manage/manage.html#predefiniti',
  'credits/owner.html': 'filo://manage/manage.html#utenti',
});
function indirizzoSpostato(host, rel) {
  return INDIRIZZI_SPOSTATI[`${host}/${rel || `${host}.html`}`.toLowerCase()] || null;
}

// Codice, fogli e pagine si leggono dal disco e basta: net.fetch rifà per ogni file il giro della rete, e la home ne chiede
// più di cento (#3183). Gli altri tipi restano a net.fetch, che il tipo lo sa da sé.
const TIPI_LETTI = Object.freeze({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html' });

// I messaggi stanno in più file (#2497), ma una pagina ne chiede uno: le parti le mette qui davanti, così un dominio nuovo
// non passa dalle pagine.
const MESSAGGI = path.join(SRC, 'shared', 'messages.js');
async function coiPezzi(file) {
  if (file !== MESSAGGI) return [file];
  const cartella = path.join(SRC, 'shared', 'messages');
  const parti = (await fs.promises.readdir(cartella)).filter((f) => f.endsWith('.js')).sort();
  return [...parti.map((f) => path.join(cartella, f)), file];
}

async function leggi(file) {
  const tipo = TIPI_LETTI[path.extname(file).toLowerCase()];
  if (!tipo) return net.fetch(pathToFileURL(file).href);
  const testi = await Promise.all((await coiPezzi(file)).map((f) => fs.promises.readFile(f)));
  return new Response(Buffer.concat(testi), { headers: { 'Content-Type': `${tipo}; charset=utf-8` } });
}

// Risolutore della richiesta filo:// → Response. Estratto come funzione pura
// così possiamo registrarlo sia sulla sessione di default sia sulle sessioni
// effimere delle finestre incognito (vedi registerFiloProtocolForSession).
async function filoHandler(request) {
  try {
    const url = new URL(request.url);
    const host = url.hostname; // shell | newtab | dashboard | history | ...
    const rel = decodeURIComponent(url.pathname.replace(/^\/+/, ''));

    if (relIsUnsafe(rel)) {
      return new Response('Forbidden', { status: 403 });
    }

    const spostato = indirizzoSpostato(host, rel);
    if (spostato) return new Response(null, { status: 302, headers: { Location: spostato } });
    // Le icone che Filo tiene per pagine salvate e schede archiviate (#1273) stanno nella cartella dati, non nel pacchetto.
    if (host === 'icone') return require('./services/copieIcone').risposta(rel);
    // I byte di un audio aperto nel lettore (#3492), solo con la chiave che ha la sua pagina.
    if (host === 'audio-file') return require('./services/lettoreAudio').risposta(request, rel);
    // I byte del video aperto nel lettore, dietro un gettone (#3491).
    if (host === 'video-aperto') return require('./services/lettoreVideo').risposta(request, rel);

    // Il documento aperto nel lettore PDF (#3490): solo quelli del suo elenco, mai un percorso scritto nell'indirizzo.
    if (host === 'pdf' && rel.startsWith('documento/')) {
      return (await require('./services/lettorePdf').risposta(request, rel.slice('documento/'.length))) || new Response('', { status: 404 });
    }

    // I giochi preinstallati (#1378) stanno fuori da src/, e non escono dalla loro cartella.
    const gioco = cartellaDelGioco(host);
    const fsPath = gioco ? path.join(gioco, rel || `${host}.html`) : path.join(ROOT, percorsoFilo(host, rel));
    if (gioco && !dentro(gioco, path.resolve(fsPath))) return new Response('Forbidden', { status: 403 });

    const resolved = path.resolve(fsPath);
    if (!dentro(ROOT, resolved)) {
      return new Response('Forbidden', { status: 403 });
    }

    const servito = (await paginaInPausa(resolved)) || resolved;
    misure.richiesta(servito);
    // Nella suite la mappa prova → file sa così chi carica i fogli di stile e gli HTML (#2502).
    if (process.env.FILO_COPERTURA) require('./copertura').servito(request.url);
    const media = await require('./services/rispostaAPezzi').risposta(request, servito);
    if (media) return media;
    const res = await leggi(servito);
    // CSP solo per i documenti HTML (le pagine privilegiate filo://): rete di
    // sicurezza contro un eventuale XSS futuro su una pagina che ha accesso a
    // storage + shellExec. Oggi nessun XSS sfruttabile (gli innerHTML esaminati
    // escapano a monte), ma se in futuro un sink non escapato venisse introdotto,
    // questa CSP impedisce l'esecuzione di script inline/eval iniettati.
    //   - script-src 'self' filo:  → niente inline/eval; copre tutti gli host
    //     filo:// (shared/shell/<page>). Verificato: nessun <script> inline,
    //     nessun eval/new Function, nessun handler on*= nelle pagine.
    //   - style-src include 'unsafe-inline' perché le pagine usano attributi
    //     style= e stili dinamici (non un vettore di esecuzione codice).
    //   - img/media/connect permissivi (https:, data:, blob:) per non rompere
    //     favicon, anteprime e risorse caricate dalle pagine.
    const ct = res.headers.get('content-type') || '';
    // Il worker del lettore PDF legge un file scritto da altri: parla solo con Filo, niente rete.
    if (servito.endsWith('pdf.worker.min.mjs')) {
      const headers = new Headers(res.headers);
      headers.set('Content-Security-Policy', PDF_WORKER_CSP);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }
    if (/text\/html/i.test(ct)) {
      const headers = new Headers(res.headers);
      headers.set('Content-Security-Policy', servito.endsWith(path.join('pages', 'pdf', 'pdf.html')) ? PDF_PAGE_CSP : FILO_PAGE_CSP);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }
    // Gli stili di Filo li carica anche una pagina web che non dichiara la codifica: senza charset il browser li legge
    // con quella della pagina e «›» diventa «â€º» (#839.4).
    if (/^(text\/|application\/(javascript|json))/i.test(ct) && !/charset=/i.test(ct)) {
      const headers = new Headers(res.headers);
      headers.set('Content-Type', `${ct}; charset=utf-8`);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }
    return res;
  } catch (err) {
    return new Response('Filo protocol error: ' + (err.message || err), { status: 500 });
  }
}

async function registerFiloProtocol() {
  protocol.handle('filo', filoHandler);
}

// protocol.handle() globale copre solo la sessione di default: senza questa,
// nella partizione effimera dell'incognito le pagine filo:// non caricano.
function registerFiloProtocolForSession(sess) {
  try {
    sess.protocol.handle('filo', filoHandler);
  } catch (err) {
    // Lancia se 'filo' è già registrato su quella sessione: allora è già servito.
    console.warn('[Filo protocol] per-session register:', err.message || err);
  }
}

module.exports = {
  registerProtocolSchemes, registerFiloProtocol, registerFiloProtocolForSession,
  filoHandler, relIsUnsafe, FILO_PAGE_CSP, ROOT, INDIRIZZI_SPOSTATI,
};
