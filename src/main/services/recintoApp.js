// Il recinto dove gira il codice scritto da un modello (#4302): una finestra nascosta con una sessione sua senza rete né
// preload, e dentro un Worker per app. Entra una copia dei dati, esce solo testo JSON. La CSP delle pagine filo:// non
// c'entra: qui la pagina è un `data:`. Prove: tests/manage-recinto.spec.mjs.
'use strict';

const PARTIZIONE = 'filo-recinto-app'; // senza `persist:`: niente resta sul disco
const CSP = "default-src 'none'; worker-src blob:; script-src blob:";
const PAGINA = `data:text/html;charset=utf-8,${encodeURIComponent(`<meta http-equiv="Content-Security-Policy" content="${CSP}">`)}`;
const TEMPO_MS = 10000;      // un'app che calcola più a lungo si ferma: le altre aspettano lei
const AVVIO_MS = 20000;
const FERMO_MS = 60000;      // senza lavoro la finestra si chiude
const USCITA_MAX = 8 * 1024 * 1024;

// Gira nella pagina del recinto: tiene le righe e fa partire un Worker per ogni calcolo. Il codice sta dentro il blob e
// non passa da eval, che la CSP vieta anche a lui.
const MOTORE = `(() => {
  const AIUTI = ${function aiutiPer(adesso) {
    const d2 = (n) => String(n).padStart(2, '0');
    const giorno = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d2(d.getMonth() + 1)}-${d2(d.getDate())}`; };
    const inizioGiorno = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
    const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
    return Object.freeze({
      adesso, giorno, inizioGiorno,
      settimana: (t) => { const d = new Date(t); return giorno(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))); },
      mese: (t) => giorno(t).slice(0, 7),
      ultimiGiorni: (n) => {
        const o = new Date(adesso); const out = [];
        for (let i = Math.min(Math.max(1, Math.floor(n) || 1), 2000) - 1; i >= 0; i -= 1) out.push(giorno(new Date(o.getFullYear(), o.getMonth(), o.getDate() - i)));
        return out;
      },
      data: (s) => { const m = /^\d{4}-(\d{2})(?:-(\d{2}))?$/.exec(String(s)); return m ? `${m[2] ? `${Number(m[2])} ` : ''}${MESI[Number(m[1]) - 1] || ''}` : String(s); },
    });
  }.toString()};
  let righe = [];
  globalThis.__carica = (r, daCapo) => { righe = daCapo ? r : righe.concat(r); return righe.length; };
  globalThis.__esegui = ({ codice, categorie, adesso, ms }) => new Promise((fine) => {
    const testa = 'const __manda = self.postMessage.bind(self);'
      + 'for (const k of ["fetch","XMLHttpRequest","WebSocket","WebTransport","EventSource","importScripts","indexedDB","caches","Worker","BroadcastChannel"]) { try { Object.defineProperty(self, k, { value: undefined }); } catch (_) {} }'
      + 'self.onmessage = (e) => { self.onmessage = null; try { const righe = e.data.righe; for (const r of righe) Object.freeze(r);'
      + ' const out = __app()(Object.freeze(righe), (' + AIUTI.toString() + ')(e.data.adesso));'
      + ' __manda({ testo: JSON.stringify(out === undefined ? null : out) }); } catch (err) { __manda({ errore: String((err && err.message) || err).slice(0, 600), nome: String(err && err.name),'
      + ' riga: Number((/blob:[^ )]*:([0-9]+):[0-9]+/.exec(String(err && err.stack)) || [])[1]) }); } };'
      + 'function __app() {';
    const url = URL.createObjectURL(new Blob([testa, codice, '\\n;return calcola; }'], { type: 'text/javascript' }));
    let w = null; let orologio = 0;
    const chiudi = (esito) => { clearTimeout(orologio); try { w && w.terminate(); } catch (_) {} URL.revokeObjectURL(url); fine(esito); };
    try { w = new Worker(url); } catch (e) { return chiudi({ errore: String(e && e.message || e) }); }
    orologio = setTimeout(() => chiudi({ errore: 'il calcolo non finisce', lento: true }), ms);
    w.onerror = (e) => { e.preventDefault(); chiudi({ errore: String(e.message || 'il codice non si legge').slice(0, 600) }); };
    w.onmessage = (e) => chiudi(e.data && typeof e.data === 'object'
      ? { testo: typeof e.data.testo === 'string' ? e.data.testo : undefined, errore: e.data.errore === undefined ? undefined : String(e.data.errore), nome: String(e.data.nome), riga: Number(e.data.riga) - testa.split('\\n').length + 1 }
      : { errore: 'risposta illeggibile' });
    w.postMessage({ adesso, righe: categorie ? righe.map((r) => ({ ...r, categoria: categorie[r.id] || categorie[''] })) : righe });
  });
})();`;

const entro = (p, ms, cosa) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(cosa)), ms); })]).finally(() => clearTimeout(t));
};

let sessione = null;
function sessioneChiusa() {
  if (sessione) return sessione;
  const { session } = require('electron');
  const { diServizio } = require('./sessioni');
  const crea = () => session.fromPartition(PARTIZIONE, { cache: false });
  const s = typeof diServizio === 'function' ? diServizio(crea) : crea();
  s.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(data|blob):/i.test(d.url) }));
  s.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  s.setPermissionCheckHandler(() => false);
  s.on('will-download', (e) => e.preventDefault());
  s.setProxy({ proxyRules: 'http://127.0.0.1:9', proxyBypassRules: '<-loopback>' }).catch(() => {});
  sessione = s;
  return s;
}

let finestra = null;
let caricate = null;   // le righe già nella finestra, per riferimento
let riposo = null;

function chiudi() {
  clearTimeout(riposo);
  const w = finestra;
  finestra = null;
  caricate = null;
  try { if (w && !w.isDestroyed()) w.destroy(); } catch (_) {}
}

async function aperta() {
  if (finestra && !finestra.isDestroyed()) return finestra;
  sessioneChiusa();
  const { BrowserWindow } = require('electron');
  const w = new BrowserWindow({
    show: false, width: 64, height: 64, skipTaskbar: true, focusable: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: PARTIZIONE, backgroundThrottling: false, spellcheck: false },
  });
  finestra = w;
  caricate = null;
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.on('render-process-gone', () => { if (finestra === w) chiudi(); });
  try {
    await entro(w.loadURL(PAGINA), AVVIO_MS, 'il recinto non si apre');
    await w.webContents.executeJavaScript(`${MOTORE}; true`);
  } catch (e) { chiudi(); throw e; }
  return w;
}

// Le righe entrano a pezzi: un messaggio solo con migliaia di testi fermerebbe il main.
async function carica(w, righe) {
  if (caricate === righe) return;
  const PEZZO = 500;
  for (let i = 0; i === 0 || i < righe.length; i += PEZZO) {
    // eslint-disable-next-line no-await-in-loop
    await w.webContents.executeJavaScript(`__carica(${JSON.stringify(righe.slice(i, i + PEZZO))}, ${i === 0})`);
  }
  caricate = righe;
}

let coda = Promise.resolve();
/**
 * Esegue `codice` sulle `righe` (SN_APP_GESTIONE.rigaPerApp) e torna ciò che ha tornato, letto da JSON.
 * `categorie`: { idFeedback: categoria, '': quella di chi manca }. Uno alla volta. Lancia se il codice sbaglia o non finisce.
 */
function esegui({ codice, righe, categorie = null, adesso = Date.now(), ms = TEMPO_MS }) {
  const giro = coda.then(async () => {
    clearTimeout(riposo);
    try {
      const w = await aperta();
      await carica(w, righe);
      const r = await entro(
        w.webContents.executeJavaScript(`__esegui(${JSON.stringify({ codice: String(codice), categorie, adesso, ms })})`),
        ms + 15000, 'il recinto non risponde',
      ).catch((e) => { chiudi(); throw e; });
      if (!r || r.errore !== undefined) throw Object.assign(new Error((r && r.errore) || 'il codice si è fermato'), { app: true, lento: !!(r && r.lento), nome: r && r.nome, riga: r && r.riga });
      if (typeof r.testo !== 'string' || r.testo.length > USCITA_MAX) throw Object.assign(new Error('l’app ha tornato troppi dati'), { app: true });
      return JSON.parse(r.testo);
    } finally {
      riposo = setTimeout(chiudi, FERMO_MS);
      if (riposo.unref) riposo.unref();
    }
  });
  coda = giro.catch(() => {});
  return giro;
}

module.exports = { esegui, chiudi, TEMPO_MS };
