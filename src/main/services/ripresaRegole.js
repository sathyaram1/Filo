// Le regole con cui uno scaricamento caduto riprende (#4307): quando il pezzo già sceso si può continuare, cosa dice la
// risposta del sito, quanto si aspetta prima di riprovare. Logica pura: chi muove i byte è ripresaScaricamenti.js.
// Prove: tests/unit/ripresaRegole.test.mjs.

'use strict';

const HTML = /^(text\/html|application\/xhtml\+xml)\b/i;

// Un ETag debole («W/…») dice «equivalente», non «uguale byte per byte»: su quello due versioni si attaccherebbero.
function validatore({ etag = '', lastModified = '' } = {}) {
  const e = String(etag || '').trim();
  if (e && !/^W\//i.test(e)) return e;
  return String(lastModified || '').trim();
}

// `Accept-Encoding: identity`: il punto da cui riprendere si conta sui byte del file, non su quelli compressi.
// `compresso`: il sito lo dà solo compresso, qualunque cosa si chieda, e allora si chiede com'è: un punto non c'è.
function intestazioni({ da = 0, etag = '', lastModified = '', compresso = false } = {}) {
  if (compresso) return {};
  const h = { 'Accept-Encoding': 'identity' };
  const v = validatore({ etag, lastModified });
  if (da > 0 && v) { h.Range = `bytes=${da}-`; h['If-Range'] = v; }
  return h;
}

function contentRange(testo) {
  const m = /^\s*bytes\s+(\d+)-(\d+)\/(\d+|\*)\s*$/i.exec(String(testo || ''));
  return m ? { da: Number(m[1]), a: Number(m[2]), totale: m[3] === '*' ? 0 : Number(m[3]) } : null;
}

// Cosa fare di una risposta buona. `come`: 'continua' (i byte seguono il pezzo), 'capo' (il corpo è il file intero) o
// 'rifai' (il corpo non serve: va richiesto il file intero). `perche`: 'cambiato' | 'nonRiprende' | ''.
function leggiRisposta({ stato, leggi, da = 0, prima = {} }) {
  const etag = leggi('etag') || '';
  const lastModified = leggi('last-modified') || '';
  const codificata = !!leggi('content-encoding') && !/^identity$/i.test(leggi('content-encoding'));
  const diverso = (!!prima.etag && !!etag && prima.etag !== etag) || (!!prima.lastModified && !!lastModified && prima.lastModified !== lastModified);
  // Il segno di un corpo compresso è di quello, non dei byte che finiscono sul disco.
  const nuovi = codificata ? { etag: '', lastModified: '' } : { etag, lastModified };
  if (stato === 206) {
    const r = contentRange(leggi('content-range'));
    if (diverso) return { come: 'rifai', perche: 'cambiato' };
    if (!r || r.da !== da || codificata || (prima.totale && r.totale && r.totale !== prima.totale)) return { come: 'rifai', perche: r && r.da === da ? 'cambiato' : 'nonRiprende' };
    return { come: 'continua', perche: '', totale: r.totale || prima.totale || 0, ...nuovi };
  }
  const n = parseInt(leggi('content-length'), 10);
  return {
    come: 'capo', perche: da > 0 ? (diverso ? 'cambiato' : 'nonRiprende') : '',
    totale: !codificata && Number.isFinite(n) && n > 0 ? n : 0, ...nuovi,
  };
}

// Secondi fra un tentativo e il prossimo. La rete che manca costa poco a chi riprova; un sito che rifiuta va lasciato stare.
const PAUSE = { rete: [5, 5, 10, 10, 15, 15, 30, 30, 60], sito: [5, 15, 30, 60, 120, 300, 600, 900, 1800] };
const pausaMs = (motivo, volta) => {
  const p = motivo === 'rete' || motivo === 'paese' ? PAUSE.rete : PAUSE.sito;
  return p[Math.min(Math.max(0, volta), p.length - 1)] * 1000;
};

// «Retry-After: 120» o una data; 0 se non c'è. Oltre un giorno il sito sta dicendo di no, non «fra poco».
const ATTESA_MASSIMA_MS = 24 * 60 * 60 * 1000;
function retryAfterMs(valore, ora = Date.now()) {
  const s = String(valore || '').trim();
  if (!s) return 0;
  const ms = /^\d+$/.test(s) ? Number(s) * 1000 : Date.parse(s) - ora;
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, ATTESA_MASSIMA_MS) : 0;
}

// Una richiesta che non ha avuto risposta: 'rete' se manca la connessione del computer, 'sito' se manca il sito.
// Dopo molti giri a rete presente, il nome che non si trova è del sito.
const DI_RETE = /INTERNET_DISCONNECTED|NETWORK_CHANGED|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|NETWORK_IO_SUSPENDED|NETWORK_ACCESS_DENIED|dns-(failed|empty)/i;
const GIRI_DI_RETE = 8;
function motivoDaErrore(messaggio, { inRete = true, volta = 0 } = {}) {
  if (!inRete) return 'rete';
  return DI_RETE.test(String(messaggio || '')) && volta < GIRI_DI_RETE ? 'rete' : 'sito';
}

// Un rifiuto: { causa } ferma e chiede qualcosa all'utente, { motivo } riprova più tardi. Vale per ogni strada.
function verdettoStato(stato) {
  if (stato === 404 || stato === 410) return { causa: 'sparito' };
  if (stato === 401) return { causa: 'accesso' };
  // La pagina d'ingresso di un wi-fi pubblico: la rete non c'è ancora.
  if (stato === 511) return { motivo: 'rete' };
  if (stato === 429 || stato === 503) return { motivo: 'occupato' };
  return { motivo: stato >= 500 || stato === 408 || stato === 425 ? 'sito' : 'rifiuto' };
}

// Dopo tanti rifiuti di fila (circa quattro minuti), se la pagina non ha più quel collegamento, non tornerà da solo.
const RIFIUTI_SENZA_PAGINA = 5;

// Il collegamento scaduto, com'è adesso nella pagina da cui era nato il clic: stesso indirizzo con altri valori, o stesso
// nome di file altrove sullo stesso sito. `ancora`: la pagina ha ancora quello vecchio. `nuovo` solo se è uno: se sia
// davvero lo stesso file lo dice la risposta del sito (stessoFile).
const ATTRIBUTO = /\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
function collegamentoRinnovato({ html = '', base = '', vecchio = '' } = {}) {
  const v = ORIGINE(vecchio);
  if (!v) return { ancora: false, nuovo: '' };
  v.hash = '';
  const uguali = new Set();
  const omonimi = new Set();
  const nomeDi = (u) => u.pathname.split('/').pop();
  const campi = (u) => [...u.searchParams.keys()].sort().join('&');
  for (const m of String(html || '').matchAll(ATTRIBUTO)) {
    let u;
    try { u = new URL((m[1] ?? m[2] ?? m[3]).replace(/&amp;|&#38;|&#x26;/gi, '&'), base); } catch (_) { continue; }
    u.hash = '';
    if (u.href === v.href) return { ancora: true, nuovo: '' };
    if (u.origin !== v.origin) continue;
    if (u.pathname === v.pathname && campi(u) === campi(v)) uguali.add(u.href);
    else if (/\.[a-z0-9]{1,8}$/i.test(nomeDi(v)) && nomeDi(u) === nomeDi(v)) omonimi.add(u.href);
  }
  const scelti = uguali.size ? uguali : omonimi;
  return { ancora: false, nuovo: scelti.size === 1 ? [...scelti][0] : '' };
}

// La risposta porta lo stesso file del pezzo: stessa misura, nota, e nessun segno di un'altra versione.
function stessoFile(risposta, prima = {}) {
  return !!prima.totale && risposta.totale === prima.totale && risposta.come !== 'rifai' && risposta.perche !== 'cambiato';
}

// Una pagina web al posto del file. `inizio`: i primi byte della pagina; `chiesto` e `arrivato`: prima e dopo i rimandi.
const DI_INGRESSO = /(^|[/._-])(log-?in|log-?on|sign-?in|accedi|accesso|entra|auth\w*|oauth2?|sso|spid|cas|idp|saml2?|session[es]?)([/._-]|$)/i;
const ORIGINE = (u) => { try { return new URL(u); } catch (_) { return null; } };
function verdettoPagina({ inizio = '', chiesto = '', arrivato = '', stessoSito = () => true } = {}) {
  const c = ORIGINE(chiesto);
  const a = ORIGINE(arrivato);
  // Solo in http un wi-fi pubblico può rispondere al posto del sito.
  if (c && a && c.protocol === 'http:' && !stessoSito(c.href, a.href)) return { motivo: 'rete' };
  if (/<input[^>]+type\s*=\s*["']?password/i.test(inizio)) return { causa: 'accesso' };
  if (c && a && c.origin + c.pathname !== a.origin + a.pathname && (DI_INGRESSO.test(a.pathname) || DI_INGRESSO.test(`.${a.hostname}`))) return { causa: 'accesso' };
  return { causa: 'modulo' };
}

const sembraPagina = (inizio) => /^\uFEFF?\s*(<!--[\s\S]*?-->\s*)*<(!doctype\s+html|html)\b/i.test(String(inizio || ''));

module.exports = {
  HTML, ATTESA_MASSIMA_MS, validatore, intestazioni, leggiRisposta, pausaMs, retryAfterMs, motivoDaErrore, verdettoStato, verdettoPagina, sembraPagina,
};
