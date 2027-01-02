// Pagina d'errore di rete (filo://error/): fonte unica per costruire e leggere il suo URL,
// tradurre il codice Chromium in un messaggio italiano e decidere quali fallimenti la
// meritano. La usano il main (tabs.js) e la pagina stessa.

(function (global) {
  'use strict';

  const ERROR_PAGE_URL = 'filo://error/error.html';

  // Codice speciale non-Chromium per il renderer morto (render-process-gone): non è un
  // errore di rete, ma la scheda resta bianca allo stesso modo.
  const CRASH_CODE = 'crash';

  // La scheda sta su un sito della lista dei siti bloccati (#590): stessa pagina, con
  // «Apri comunque» al posto di «Riprova». `desc` dice chi lo ferma: 'blacklist', 'lists' o 'categoria' (#984).
  const BLOCKED_CODE = 'blocked';

  // La copertura di una pagina aperta da un sito mentre il modello decide se è di una categoria bloccata (#985):
  // niente pulsanti, la toglie il main col verdetto.
  const CHECK_CODE = 'controllo';

  // Un file del computer che la sua scheda non trova (#1905.3). `desc`: 'assente' o 'illeggibile'.
  const FILE_CODE = 'file';

  // Schemi che la pagina d'errore può ri-tentare ("Riprova"). Mai altro:
  // l'URL bersaglio arriva da query string e NON va navigato alla cieca
  // (filo://error?url=javascript:… non deve poter eseguire nulla).
  function isRetriableTarget(url) {
    let proto = '';
    try { proto = new URL(String(url || '')).protocol.toLowerCase(); } catch (_) { return false; }
    return proto === 'http:' || proto === 'https:' || proto === 'filo:';
  }

  function isErrorPageUrl(url) {
    return String(url || '').startsWith(ERROR_PAGE_URL);
  }

  // Costruisce l'URL della pagina d'errore per il fallimento di `targetUrl`.
  // `code` è il codice errore Chromium (negativo) o CRASH_CODE; `desc` la
  // descrizione simbolica (es. "ERR_NAME_NOT_RESOLVED") o il motivo del crash.
  // `altroPaese`: la scheda era instradata da un altro paese (cambia il consiglio).
  // `senzaRete`: il nome non si è trovato perché non arriva Internet, non perché manca il sito (#2988.1).
  function buildUrl(targetUrl, code, desc, { altroPaese, senzaRete } = {}) {
    const params = new URLSearchParams();
    params.set('url', String(targetUrl || ''));
    params.set('code', String(code == null ? '' : code));
    if (desc) params.set('desc', String(desc));
    if (altroPaese) params.set('via', 'paese');
    if (senzaRete) params.set('rete', 'no');
    return `${ERROR_PAGE_URL}?${params.toString()}`;
  }

  // Estrae { target, code, desc, altroPaese } da un URL di pagina d'errore, o null se
  // `url` non è la pagina d'errore. `target` è null se assente o non
  // ri-tentabile (schema non-web): mai restituire bersagli non navigabili.
  function parse(url) {
    if (!isErrorPageUrl(url)) return null;
    let params;
    try { params = new URL(String(url)).searchParams; } catch (_) { return null; }
    const rawTarget = params.get('url') || '';
    const code = params.get('code') || '';
    return {
      target: isRetriableTarget(rawTarget) ? rawTarget : null,
      // Mai in `target`: un file si riprova solo dentro la sessione del suo file, e lo decide il main (tabs.js).
      file: code === FILE_CODE && /^file:/i.test(rawTarget) ? rawTarget : null,
      code,
      desc: params.get('desc') || '',
      altroPaese: params.get('via') === 'paese',
      senzaRete: params.get('rete') === 'no',
    };
  }

  function isBlockedPageUrl(url) {
    const p = parse(url);
    return !!p && p.code === BLOCKED_CODE;
  }

  function isCheckPageUrl(url) {
    const p = parse(url);
    return !!p && p.code === CHECK_CODE;
  }

  // L'URL bersaglio (fallito) di una pagina d'errore, o null. Comodo per
  // "la scheda per l'utente è ancora sull'URL fallito" (barra, sessione,
  // ricarica) — come fanno gli altri browser.
  function targetOf(url) {
    const p = parse(url);
    return (p && p.target) || null;
  }

  // -3 (ERR_ABORTED) no: una navigazione annullata non è un errore da mostrare, e la pagina
  // d'errore stessa no, per non entrare in loop. Solo main frame (lo passa il chiamante).
  function shouldShowErrorPage({ code, failedUrl, isMainFrame }) {
    if (isMainFrame === false) return false;
    const n = Number(code);
    if (!Number.isFinite(n) || n === 0 || n === -3) return false;
    const u = String(failedUrl || '');
    if (!u) return false;
    if (isErrorPageUrl(u)) return false;
    return isRetriableTarget(u);
  }

  // `offline: true` marca gli errori «sei senza rete»: la pagina si ri-tenta da sola
  // quando la connessione torna (evento `online`).
  const KNOWN = {
    '-105': { title: 'Impossibile trovare questo sito', hint: 'Controlla che l’indirizzo sia scritto correttamente: potrebbe esserci un refuso nel nome del sito.' }, // ERR_NAME_NOT_RESOLVED
    '-137': { title: 'Impossibile trovare questo sito', hint: 'La ricerca del nome del sito è fallita. Controlla l’indirizzo e la connessione.' }, // ERR_NAME_RESOLUTION_FAILED
    '-106': { title: 'Sei offline', hint: 'Controlla la connessione a Internet: la pagina si ricaricherà da sola appena torni in rete.', offline: true }, // ERR_INTERNET_DISCONNECTED
    '-102': { title: 'Il sito ha rifiutato la connessione', hint: 'Il server esiste ma non accetta la connessione: potrebbe essere spento o non ancora avviato.' }, // ERR_CONNECTION_REFUSED
    '-104': { title: 'Impossibile collegarsi al sito', hint: 'La connessione al server non è riuscita. Riprova tra qualche istante.' }, // ERR_CONNECTION_FAILED
    '-100': { title: 'La connessione si è interrotta', hint: 'Il collegamento con il sito si è chiuso prima che la pagina arrivasse. Riprova.' }, // ERR_CONNECTION_CLOSED
    '-101': { title: 'La connessione si è interrotta', hint: 'Il collegamento con il sito si è azzerato durante il caricamento. Riprova.' }, // ERR_CONNECTION_RESET
    '-109': { title: 'Sito non raggiungibile', hint: 'L’indirizzo del server non è raggiungibile dalla tua rete.' }, // ERR_ADDRESS_UNREACHABLE
    '-118': { title: 'Il sito non risponde', hint: 'Il server ci sta mettendo troppo a rispondere: potrebbe essere sovraccarico, oppure la tua connessione è lenta.' }, // ERR_CONNECTION_TIMED_OUT
    '-7':   { title: 'Il sito non risponde', hint: 'Il caricamento ha superato il tempo massimo. Riprova.' }, // ERR_TIMED_OUT
    '-21':  { title: 'La rete è cambiata', hint: 'La connessione è cambiata durante il caricamento (es. da Wi-Fi a cavo). Riprova.' }, // ERR_NETWORK_CHANGED
    // Senza instradamento da un altro paese il proxy è quello del sistema (una rete aziendale): lì il consiglio sul paese non c'entra (#771).
    '-130': { title: 'Il proxy non risponde', hint: 'Il proxy impostato nel computer o nella rete non è raggiungibile. Riprova, o controlla le impostazioni di rete.', hintAltroPaese: 'La scheda passa da un proxy che non è raggiungibile. Riprova, o togli l’instradamento da un altro paese.' }, // ERR_PROXY_CONNECTION_FAILED
    '-111': { title: 'Impossibile raggiungere il sito', hint: 'La connessione attraverso il proxy non è riuscita: il sito potrebbe non esistere o non essere raggiungibile in questo momento.' }, // ERR_TUNNEL_CONNECTION_FAILED
    '-20':  { title: 'Pagina bloccata', hint: 'Il caricamento è stato bloccato da una protezione attiva (es. blocco contenuti).' }, // ERR_BLOCKED_BY_CLIENT
    '-501': { title: 'Connessione non sicura', hint: 'Il sito ha risposto in modo non sicuro e il caricamento è stato interrotto per proteggerti.' }, // ERR_INSECURE_RESPONSE
    '-324': { title: 'Il sito non ha risposto', hint: 'Il server ha chiuso la connessione senza inviare dati. Riprova.' }, // ERR_EMPTY_RESPONSE
  };

  const CRASH_INFO = {
    title: 'Questa scheda si è bloccata',
    hint: 'Qualcosa è andato storto mentre la pagina era aperta. Ricaricala per continuare.',
  };

  // Il computer vede la sua rete ma Internet non arriva (#2988.1): a riaprire la pagina ci pensa il main, perché
  // l'evento `online` qui non arriva mai.
  const SENZA_INTERNET = {
    title: 'Non c’è connessione a Internet',
    hint: 'Il computer è collegato alla rete, ma Internet non arriva: controlla il router o la linea. La pagina si ricaricherà da sola appena torna.',
    offline: true,
    // #4309 — quando Filo sta per passare a un'altra rete Wi-Fi: lo dice il main alla pagina già aperta.
    cambiaRete: 'Questa rete è collegata, ma Internet non arriva: Filo sta passando a un’altra che conosci. La pagina si ricaricherà da sola.',
  };

  const DEFAULT_INFO = {
    title: 'Impossibile caricare la pagina',
    hint: 'Il caricamento non è riuscito. Controlla la connessione e riprova.',
  };

  // { title, hint, offline } per (code, desc). `desc` (es. ERR_…) resta il
  // dettaglio tecnico che la pagina mostra in piccolo.
  function describe(code, desc, { altroPaese, senzaRete } = {}) {
    if (senzaRete) return { ...SENZA_INTERNET };
    if (String(code) === CRASH_CODE) return { ...CRASH_INFO, offline: false };
    if (String(code) === FILE_CODE) {
      return desc === 'illeggibile'
        ? { title: 'Il file non si apre', hint: 'Il file c’è, ma Filo non riesce a leggerlo: forse è aperto da un altro programma o non hai il permesso di leggerlo.', offline: false, file: true }
        : { title: 'File non trovato', hint: 'Forse è stato spostato, rinominato o cancellato. Se lo rimetti al suo posto, «Riprova» lo riapre.', offline: false, file: true };
    }
    if (String(code) === CHECK_CODE) {
      return { title: 'Un attimo', hint: 'Filo controlla questa pagina prima di mostrartela.', offline: false, controllo: true };
    }
    if (String(code) === BLOCKED_CODE) {
      return {
        title: 'Sito bloccato',
        hint: desc === 'lists' ? 'È fra i siti di pubblicità e tracciamento che Filo blocca.'
          : desc === 'categoria' ? 'È in una categoria che hai scelto di bloccare.' : 'È nella tua lista dei siti bloccati.',
        offline: false,
        blocked: true,
      };
    }
    const known = KNOWN[String(code)];
    if (known) return { title: known.title, hint: (altroPaese && known.hintAltroPaese) || known.hint, offline: !!known.offline };
    // Ripiego sulla descrizione simbolica quando il codice non è mappato ma la
    // famiglia è riconoscibile dal nome.
    const d = String(desc || '');
    if (/NAME_NOT_RESOLVED|NAME_RESOLUTION/.test(d)) return { ...KNOWN['-105'], offline: false };
    if (/INTERNET_DISCONNECTED/.test(d)) return { ...KNOWN['-106'] };
    if (/TIMED_OUT/.test(d)) return { ...KNOWN['-118'], offline: false };
    if (/CONNECTION_REFUSED/.test(d)) return { ...KNOWN['-102'], offline: false };
    return { ...DEFAULT_INFO, offline: false };
  }

  global.SN_NET_ERROR = {
    ERROR_PAGE_URL,
    CRASH_CODE,
    BLOCKED_CODE,
    CHECK_CODE,
    FILE_CODE,
    isErrorPageUrl,
    isBlockedPageUrl,
    isCheckPageUrl,
    isRetriableTarget,
    buildUrl,
    parse,
    targetOf,
    shouldShowErrorPage,
    describe,
    // I codici con un messaggio loro: i contatori (#1469) ne tengono la copia.
    CODICI: Object.freeze(Object.keys(KNOWN)),
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
