// «Resta connesso qui»: in Privacy massima la proposta dopo un accesso riuscito e il passaggio dell'accesso fra jar
// effimero e persistente quando cambia l'elenco dei fidati; in Privacy e in Automatico la voce del menu della scheda.
// Mixin di TabManager come tabCookies.js; jar ed elenco stanno in services/cookies.js.

const { BrowserWindow } = require('electron');
const Cookies = require('../services/cookies');
const LettorePdf = require('../services/lettorePdf');
const { riquadroArrivato } = require('../services/riquadroArrivato');
const Sito = require('../../shared/stessoSito');
const Google = require('../../shared/dominiGoogle');
const { looksLikeLoginCookie } = require('../services/geoBlockRules');
const Finestrella = require('../services/esitoFinestrella');
const Richieste = require('../services/richiesteDellaPagina');
const { DB_CODIFICA, DB_TETTO } = require('../../preload/semina-database');

// Un secondo fattore può prendere un paio di minuti fra la password e la pagina d'arrivo.
const ACCESSO_MS = 3 * 60 * 1000;
// Chiusa la finestrella d'accesso, il sito che ha davvero ricevuto l'accesso reagisce subito: più tardi è un'altra pagina.
const FINESTRELLA_MS = 30 * 1000;
// Una pagina che cambia da sé dopo l'invio, senza caricarne un'altra, si riguarda a questi intervalli.
const RIGUARDA_MS = [1500, 4000, 10000, 25000, 60000];
// La memoria della pagina portata nel jar nuovo vale per il primo caricamento, non per sempre.
const SEMINA_MS = 60 * 1000;
// Chiusa la finestrella d'accesso, una pagina che riceve l'esito da sé (OAuth col messaggio all'opener) si muove
// entro questo: la ricarica di Filo arriva dopo, e solo se la pagina è rimasta ferma.
const REAZIONE_MS = 1500;
// Poi si aspetta che la pagina finisca di parlare col sito (#1725.2: il server che apre la sessione in qualche secondo):
// senza richieste in viaggio a due controlli a questa distanza, e al più per il tetto.
const QUIETE_MS = 300;
const PARLA_MS = 30 * 1000;
// Le chiavi della memoria della pagina che dicono un accesso.
const CHIAVE_ACCESSO = '/token|auth|sess|jwt|login|logged/i';

// Siti già proposti o tolti dall'utente in questa sessione: non si ripropongono. Dopo un riavvio vale il «no»
// ricordato, che sul disco è un'impronta da cui il sito non si legge (services/noRestaConnesso.js).
const proposti = new Set();
const ricordaNo = () => require('../services/noRestaConnesso').perFilo();
// Google e YouTube hanno un jar solo, e un «no» solo.
const chiaveNo = Google.sitoDelContenitore;

// L'accesso non è finito finché resta in vista un campo password (password sbagliata) o il campo del codice di un
// secondo fattore: sulla pagina del codice il sito ha già messo i suoi cookie, ma l'utente non è ancora dentro.
const STATO_MODULO = `
  const vede = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.display !== 'none' && s.visibility !== 'hidden'; };
  const NOMI = /one-?time|otp|totp|2fa|mfa|two-?factor|second-?factor|verification|verifica|passcode|sms-?code|auth-?code|security-?code|challenge/i;
  const SOLO = /^(code|codice|otp|pin|token)$/i;
  let pw = false, codice = false, caselle = 0;
  try {
    for (const el of document.querySelectorAll('input')) {
      const t = String(el.type || 'text').toLowerCase();
      if (t === 'password') { if (!pw && vede(el)) pw = true; continue; }
      if (codice || !['text', 'tel', 'number'].includes(t) || !vede(el)) continue;
      const nomi = [el.name, el.id, el.getAttribute('aria-label'), el.placeholder].join(' ');
      if (/one-time-code/i.test(el.getAttribute('autocomplete') || '') || NOMI.test(nomi) || SOLO.test(el.name || '') || SOLO.test(el.id || '')) codice = true;
      else if (el.maxLength === 1) caselle++;
    }
  } catch (_) {}
  // Il codice a caselle da una cifra (da 4 a 8).
  if (caselle >= 4 && caselle <= 8) codice = true;`;

const GUARDA_PAGINA = `(() => {${STATO_MODULO}
  let chiave = false;
  try { chiave = Object.keys(localStorage).some((k) => ${CHIAVE_ACCESSO}.test(k)); } catch (_) {}
  return { pw, codice, chiave };
})()`;

// Per la finestrella: l'impronta del testo in vista e le chiavi d'accesso della memoria, col loro valore.
const FOTO_PAGINA = `(() => {
  const impronta = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + ':' + s.length; };
  let testo = null;
  try { testo = impronta(String(document.body ? document.body.innerText : '')); } catch (_) {}
  const chiavi = [];
  try { for (const [k, v] of Object.entries(localStorage)) if (${CHIAVE_ACCESSO}.test(k)) chiavi.push('m:' + k + '=' + impronta(String(v))); } catch (_) {}
  return { testo, chiavi };
})()`;

// L'accesso fatto in un riquadro (src/content/cookies.js) segue la stessa regola nel riquadro.
const MODULO_RIQUADRO = `(() => {${STATO_MODULO}
  return pw || codice;
})()`;

// Un indirizzo da passo intermedio dell'accesso (codice, conferma sull'app): la pagina può non avere campi.
const PASSO_INTERMEDIO = /(?:^|[/#._-])(?:2fa|mfa|otp|totp|challenge|two-?factor|second-?factor|verify|verification|verifica|sca|strong-?auth|step-?up)(?:$|[/#?._-])/i;

function passoIntermedio(url) {
  try { const u = new URL(url); return PASSO_INTERMEDIO.test(u.pathname + u.hash); } catch (_) { return false; }
}

async function moduloNeiRiquadri(wc) {
  let frames = [];
  try { frames = wc.mainFrame.framesInSubtree.filter((f) => f !== wc.mainFrame && riquadroArrivato(f)); } catch (_) { return false; }
  for (const f of frames) {
    try { if (await f.executeJavaScript(MODULO_RIQUADRO) === true) return true; } catch (_) {}
  }
  return false;
}

const pausa = (ms) => new Promise((r) => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

// Indirizzo, impronta del testo e segni d'accesso (services/esitoFinestrella.js) della pagina della scheda. Una pagina
// che non risponde non ferma chi aspetta: i campi restano vuoti.
async function fotoPagina(wc) {
  const foto = { url: '', testo: null, segni: [] };
  try {
    if (!wc || wc.isDestroyed()) return foto;
    foto.url = wc.getURL();
    const [pagina, cookies] = await Promise.all([
      Promise.race([wc.executeJavaScriptInIsolatedWorld(1001, [{ code: FOTO_PAGINA }]), pausa(3000)]).catch(() => null),
      /^https?:/i.test(foto.url) ? wc.session.cookies.get({ url: foto.url }).catch(() => []) : [],
    ]);
    foto.testo = (pagina && typeof pagina.testo === 'string') ? pagina.testo : null;
    foto.segni = [
      ...cookies.filter(looksLikeLoginCookie).map((c) => `c:${c.name}=${c.value}`),
      ...(pagina && Array.isArray(pagina.chiavi) ? pagina.chiavi : []),
    ];
  } catch (_) {}
  return foto;
}

// Tutto quello che la pagina ha salvato e che i cookie non portano: memoria semplice, memoria della scheda e database
// del sito (Firebase, molte app). Un database con dentro oggetti che non si possono copiare (chiavi crittografiche,
// file) o oltre il tetto resta indietro intero, e lo si dice all'utente: una copia a metà lascerebbe l'app incoerente.
const LEGGI_MEMORIA = `(async () => {
  const voci = (st) => { try { return Object.entries(st); } catch (_) { return []; } };
  ${DB_CODIFICA}
  const database = [];
  const persi = [];
  let elenco = [];
  try { elenco = (await indexedDB.databases()) || []; } catch (_) {}
  let peso = 0;
  const req = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  for (const info of elenco) {
    if (!info || typeof info.name !== 'string') continue;
    let db = null;
    try {
      db = await new Promise((ok, ko) => {
        const r = indexedDB.open(info.name);
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ko(r.error);
        r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (_) {} };
      });
      const negozi = [];
      const nomi = Array.from(db.objectStoreNames);
      if (nomi.length) {
        const tx = db.transaction(nomi, 'readonly');
        for (const nome of nomi) {
          const st = tx.objectStore(nome);
          const [valori, chiavi] = await Promise.all([req(st.getAll()), req(st.getAllKeys())]);
          const indici = Array.from(st.indexNames).map((n) => { const ix = st.index(n); return { n, k: ix.keyPath, u: ix.unique, m: ix.multiEntry }; });
          const righe = valori.map((v, i) => [codifica(chiavi[i]), codifica(v)]);
          negozi.push({ n: nome, k: st.keyPath, a: st.autoIncrement, i: indici, r: righe });
        }
      }
      const voce = JSON.stringify({ n: db.name, v: db.version, s: negozi });
      peso += voce.length;
      if (peso > ${DB_TETTO}) throw new Error('tetto');
      database.push(voce);
    } catch (_) { persi.push(info.name); }
    try { if (db) db.close(); } catch (_) {}
  }
  return { locale: voci(localStorage), sessione: voci(sessionStorage), database, persi };
})()`;

function nomeLeggibile(sito) {
  const N = globalThis.SN_NOMI_SITO;
  return N && N.leggibile ? N.leggibile(sito) : sito;
}

function managersNormali() {
  try {
    return BrowserWindow.getAllWindows().filter((w) => !w._filoIncognito && w._filoTabs).map((w) => w._filoTabs);
  } catch (_) { return []; }
}

// Un cambio alla volta: «resta» e «non restare» di fila non devono incrociare le copie dei jar.
let coda = Promise.resolve();
const inCorso = new Map();
function inFila(lavoro) {
  const p = coda.then(lavoro);
  coda = p.catch(() => {});
  return p;
}
// Sito cambiato dal menu o dalla proposta → la finestra che l'ha chiesto: lì l'avviso di conferma dice già se c'è
// da rientrare, e l'esito le resta in `esiti` anche se lo spostamento finisce prima che lo chieda.
const conAvviso = new Map();
const esiti = new Map();

function onTrustChange(sito, fidato) {
  // Un sì da qualunque strada (proposta, menu, chat, Sicurezza) toglie il «no» ricordato.
  if (fidato) { try { ricordaNo().togli(chiaveNo(sito)).catch(() => {}); } catch (_) {} }
  const lavoro = coda.then(() => spostaAccesso(sito, fidato)).catch(() => []);
  coda = lavoro;
  inCorso.set(sito, lavoro);
  lavoro.then((persi) => {
    if (inCorso.get(sito) === lavoro) inCorso.delete(sito);
    const chi = conAvviso.get(sito);
    if (chi) esiti.set(sito, persi || []);
    for (const tm of persi || []) if (tm !== chi) avvisaRientro(tm, sito, fidato);
  });
}

function testoRientro(nome, fidato) {
  return fidato
    ? `${nome} tiene l'accesso in un archivio che Filo non riesce a spostare: rientra una volta, poi l'accesso resta.`
    : `${nome} tiene l'accesso in un archivio che Filo non riesce a spostare: per continuare devi rientrare.`;
}

function avvisaRientro(tm, sito, fidato) {
  try {
    tm.win.webContents.send('shell:toast', { text: testoRientro(nomeLeggibile(sito), fidato), opts: { durationSec: 10, key: `resta-connesso-rientro:${sito}`, tipo: 'resta_connesso_rientro' } });
  } catch (_) {}
}
Cookies.setTrustChangeHandler(onTrustChange);

// Fidato: l'accesso del jar effimero (anche a scheda appena chiusa) passa nel persistente. Tolto: le schede aperte
// lo portano nel jar effimero; il persistente si svuota all'uscita dal sito (services/cookies.js, dimenticaFidato).
async function spostaAccesso(sito, fidato) {
  const managers = managersNormali();
  const persi = [];
  if (Cookies.currentMode(false) === Cookies.MODES.PRIVACY) {
    const aperto = managers.some((tm) => tm.tabs.some((t) => tm._jarDi(t) === sito));
    let orig = null;
    if (fidato) orig = Cookies.sessioneEffimera(sito);
    else if (aperto) orig = Cookies.ensureSiteSession(Cookies.partitionForSite(sito, true));
    const dest = orig || aperto ? Cookies.ensureSiteSession(Cookies.partitionForSite(sito, fidato)) : null;
    if (orig && dest) await Cookies.copiaBarattolo(orig, dest);
    for (const tm of managers) {
      try { if (dest && await tm._spostaSchede(sito, dest) > 0) persi.push(tm); } catch (_) {}
    }
  }
  // La voce del menu della scheda dice «Resta» o «Non restare»: la barra lo deve sapere anche senza spostamenti.
  for (const tm of managers) { try { tm._broadcast(); } catch (_) {} }
  return persi;
}

// La voce di un elenco salvato copre `sito` con le regole che scelgono il jar: stesso sito (#876), Google intero (#1123).
function copre(voce, sito) {
  if (Sito.voceSalvata(sito, [voce])) return true;
  return Google.diGoogle(sito) && Google.diGoogle(String(voce || ''));
}

const restaConnessoMethods = {
  // Il sito su cui la voce del menu ha senso: profilo normale, pagina web diretta (una scheda «da un altro paese» ha
  // un jar suo, che nessun elenco tocca), cookie in Privacy massima o in Automatico. In Automatico la voce tiene i
  // cookie del sito anche nei suoi contenuti incorporati altrove (#758); in Manuale Filo non tocca niente.
  _connessoSito(tab) {
    if (!tab || tab.proxy || this.incognito) return null;
    if (this.cookieMode !== Cookies.MODES.PRIVACY && this.cookieMode !== Cookies.MODES.DEFAULT) return null;
    return this._sitoDellaScheda(tab);
  },

  // Un PDF di un sito nel lettore è una scheda di quel sito (#3490).
  _sitoDellaScheda(tab) {
    const url = LettorePdf.sitoDelPdf(tab) || (tab.isInternal ? '' : String(tab.url || ''));
    return /^https?:/i.test(url) ? Cookies.registrableOf(url) || null : null;
  },

  // La pagina del lettore sta nella sessione di Filo: lo spazio dei cookie del suo sito lo tiene aperto così.
  _tieneIlSito(tab) {
    const sito = LettorePdf.sitoDelPdf(tab);
    Cookies.tieneDaPdf(tab.view.webContents, sito ? this._partitionForTab(tab, sito) : null);
  },

  _spazioDellaScheda(tab) {
    try { return Cookies.spazioDelPdf(tab.view.webContents) || tab.partition; } catch (_) { return tab.partition; }
  },

  // La proposta dopo un accesso serve solo in Privacy: in Automatico l'accesso resta da solo.
  _propostaSito(tab) {
    return this.cookieMode === Cookies.MODES.PRIVACY ? this._connessoSito(tab) : null;
  },

  // Il sito del jar della scheda in Privacy, come lo nomina services/cookies.js quando cambia la fiducia.
  _jarDi(tab) {
    const sito = this._propostaSito(tab);
    return sito && Google.sitoDelContenitore(sito);
  },

  _fidato(sito) {
    return (this.trustedSites || []).some((d) => copre(d, sito));
  },

  // In Automatico un sito dove Filo ti ha visto entrare tiene già i cookie dei suoi contenuti incorporati.
  _entrato(sito) {
    return this.cookieMode === Cookies.MODES.DEFAULT && (this.loggedSites || []).some((d) => copre(d, sito));
  },

  // «Dimentica questo sito adesso» (#756.1): ha senso dove il sito ha un jar suo che Filo butterebbe comunque dopo il
  // margine, cioè in Privacy massima, anche in incognito; null altrimenti (fidati compresi).
  _sitoDaDimenticare(tab) {
    return tab && !tab.proxy && Cookies.jarEffimero(this._spazioDellaScheda(tab)) ? this._sitoDellaScheda(tab) : null;
  },

  // Il jar si butta subito e le schede del sito, in ogni finestra, ripartono in quello nuovo: nessuna pagina resta
  // dentro coi cookie già buttati.
  // `chiedi`: dal menu si chiede prima, sulla scheda di cui si parla (#2556); a parole l'ha già detto l'utente.
  async dimenticaSito(tabId, { chiedi = false } = {}) {
    const tab = this.tabs.find((t) => t.id === tabId);
    const sito = this._sitoDaDimenticare(tab);
    if (!sito) return { ok: false, error: 'non_effimero' };
    if (chiedi) {
      if (tab.id !== this.activeId) this.activate(tab.id);
      const si = await require('../confermeSopraPagina').chiediDalMain(tab.view && tab.view.webContents, {
        tipo: 'confirm', title: `Dimenticare ${sito}?`, okLabel: 'Dimentica',
        text: 'Se ne vanno i suoi cookie e gli accessi fatti adesso, e le sue schede si ricaricano.',
      });
      if (!si) return { ok: false, annullato: true };
      if (this._sitoDaDimenticare(tab) !== sito) return { ok: false, error: 'non_effimero' };
    }
    const partition = this._spazioDellaScheda(tab);
    const schede = [];
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (tm && Array.isArray(tm.tabs)) for (const t of tm.tabs) if (tm._spazioDellaScheda(t) === partition) schede.push([tm, t]);
    }
    if (!(await Cookies.dimenticaJar(partition))) return { ok: false, error: 'non_effimero' };
    // Dal menu e dalla chat il segno nasce qui (#1561).
    try { require('../services/accaduti').azioneDalPunto('DIMENTICA_SITO', { sito }, { eseguita: true }, { incognito: this.incognito }); } catch (_) {}
    for (const [tm, t] of schede) {
      if (!tm.tabs.includes(t)) continue;
      // Un PDF già sceso si continua a leggere: la sua pagina non ha cookie del sito.
      try { if (LettorePdf.sitoDelPdf(t)) tm._tieneIlSito(t); else tm._recreateView(t, t.url || 'filo://newtab/'); } catch (_) {}
    }
    for (const tm of new Set(schede.map(([m]) => m))) { try { tm._broadcast(); } catch (_) {} }
    return { ok: true, sito };
  },

  // Per il menu della scheda: null se la voce non va mostrata.
  _connessoState(tab) {
    const sito = this._connessoSito(tab);
    return sito ? { sito, fidato: this._fidato(sito) || this._entrato(sito) } : null;
  },

  // Modalità o elenchi cambiati da qualunque strada: la voce del menu della scheda va ridetta alla barra.
  _connessoImpostazioni(cookies) {
    this.loggedSites = Array.isArray(cookies && cookies.loggedSites) ? cookies.loggedSites : [];
    const firma = [this.cookieMode, (this.trustedSites || []).join(','), this.loggedSites.join(',')].join('|');
    const prima = this._firmaConnesso;
    this._firmaConnesso = firma;
    if (prima !== undefined && prima !== firma) { try { this._broadcast(); } catch (_) {} }
  },

  // Il content script ha visto mandare una password scritta dall'utente (src/content/cookies.js).
  accessoTentato(tabId) {
    const tab = this.tabs.find((t) => t.id === tabId);
    const sito = this._propostaSito(tab);
    if (!sito) return { ok: false };
    this._accessoSegna(tab, sito);
    return { ok: true };
  },

  // `dopoCarico`: l'accesso è riuscito in una finestrella; si guarda solo che la pagina, dopo aver reagito, non chieda
  // ancora la password o un codice.
  _accessoSegna(tab, sito, { dopoCarico = false } = {}) {
    if (!tab || !sito || proposti.has(sito) || this._fidato(sito)) return;
    const a = { sito, at: Date.now(), dopoCarico, caricata: false };
    tab._accesso = a;
    for (const ms of RIGUARDA_MS) {
      const t = setTimeout(() => { if (tab._accesso === a) this._accessoVerifica(tab).catch(() => {}); }, ms);
      if (t.unref) t.unref();
    }
  },

  // Pagina caricata o cambiata nella scheda: se aspettava l'esito di un accesso, lo guarda.
  _accessoDopoCarico(tab) {
    if (!tab || !tab._accesso) return;
    tab._accesso.caricata = true;
    this._accessoVerifica(tab).catch(() => {});
  },

  // «Continua con Google» nella scheda stessa: sito → fornitore d'identità → di nuovo lo stesso sito.
  _accessoDaNavigazione(tab, prima, url) {
    const AP = globalThis.SN_AUTH_POPUP;
    if (!AP || !prima || prima === url) return;
    const daIdentita = AP.isIdentityAuthSurface(prima);
    const suIdentita = AP.isIdentityAuthSurface(url);
    if (suIdentita && !daIdentita) {
      tab._partitoPerAccesso = /^https?:/i.test(prima) ? Cookies.registrableOf(prima) : null;
      return;
    }
    if (!daIdentita || suIdentita) return;
    const partito = tab._partitoPerAccesso;
    tab._partitoPerAccesso = null;
    const sito = this._propostaSito(tab);
    if (sito && sito === partito) this._accessoSegna(tab, sito);
  },

  // Aperta una finestrella d'accesso dalla scheda: le pagine che mostra e chi la chiude dicono alla chiusura se
  // l'accesso è riuscito (services/esitoFinestrella.js).
  _finestrellaAperta(tab, win) {
    const wc = tab && tab.view && tab.view.webContents;
    const url = String((tab && tab.url) || '');
    const pwc = win && win.webContents;
    if (!wc || wc.isDestroyed() || !pwc || !/^https?:/i.test(url)) return null;
    const sito = Cookies.registrableOf(url);
    if (!sito) return null;
    const seguita = { wc, wcId: wc.id, sito, allApertura: wc.getURL(), pagine: [], daSola: true };
    Richieste.segui(seguita.wcId);
    seguita.apertura = fotoPagina(wc);
    pwc.on('did-navigate', (_e, u) => { seguita.pagine.push(String(u || '')); });
    pwc.on('did-navigate-in-page', (_e, u, principale) => { if (principale) seguita.pagine.push(String(u || '')); });
    // La croce della finestra (e Filo) la chiudono da qui; window.close() della pagina passa da ipc.js, che lo segna.
    win.on('close', () => { if (!win._chiusaDallaPagina) seguita.daSola = false; });
    return seguita;
  },

  _accessoDopoFinestrella(tab, seguita = null) {
    if (!seguita) return;
    this._esitoFinestrella(tab, seguita).catch(() => {}).finally(() => Richieste.lascia(seguita.wcId));
  },

  // Chiusa la finestrella d'accesso aperta dalla scheda: una strada sola per la proposta e per la ricarica. Prima si
  // aspetta che la pagina finisca di parlare col sito: una ricarica a metà perde l'accesso (#1725.2). La scheda si
  // ricarica solo se la pagina non ha reagito da sé, non è passata a un altro sito che non sia la pagina d'accesso e
  // non ha niente da perdere.
  async _esitoFinestrella(tab, seguita) {
    const esito = Finestrella.esito(seguita);
    const { wc, sito } = seguita;
    const valida = () => this.tabs.includes(tab) && tab.view && tab.view.webContents === wc && !wc.isDestroyed();
    if (esito === 'no' || !valida()) return;
    const chiusa = Date.now();
    const allaChiusura = wc.getURL();
    const [apertura, chiusura] = await Promise.all([seguita.apertura, fotoPagina(wc)]);
    await pausa(REAZIONE_MS);
    for (let ferme = 0, fine = Date.now() + PARLA_MS; valida() && ferme < 2 && Date.now() < fine;) {
      ferme = Richieste.stato(seguita.wcId).aperte ? 0 : ferme + 1;
      if (ferme < 2) await pausa(QUIETE_MS);
    }
    if (!valida()) return;
    const adesso = await fotoPagina(wc);
    if (!valida() || (esito === 'dubbio' && !Finestrella.nuovoAccesso(apertura.segni, adesso.segni))) return;
    const propostaSito = this._propostaSito(tab);
    if (propostaSito) this._accessoSegna(tab, propostaSito, { dopoCarico: true });
    const url = wc.getURL();
    const reagito = Finestrella.haReagito({
      apertura: apertura.url === allaChiusura ? apertura.testo : null,
      chiusura: chiusura.url === allaChiusura ? chiusura.testo : null,
      adesso: adesso.url === allaChiusura ? adesso.testo : null,
      scritto: Richieste.stato(seguita.wcId).scritta >= chiusa,
    });
    const ricarica = !reagito && url === allaChiusura && !wc.isLoading() && !this._qualcosaDaPerdere(tab)
      && (allaChiusura === seguita.allApertura || Finestrella.suIdentita(allaChiusura))
      && (Finestrella.stessoContenitore(Finestrella.sitoDi(url), sito) || Finestrella.suIdentita(url));
    if (ricarica) { try { wc.reload(); return; } catch (_) {} }
    // Senza ricarica la pagina è già quella dell'esito: la proposta la guarda adesso.
    this._accessoDopoCarico(tab);
  },

  // Riuscito vuol dire: nessun campo password in vista sul sito, e il sito si è segnato un accesso (dopo una
  // finestrella l'ha già detto _esitoFinestrella).
  async _accessoVerifica(tab) {
    const a = tab && tab._accesso;
    if (!a || !this.tabs.includes(tab)) return;
    const scade = a.dopoCarico ? FINESTRELLA_MS : ACCESSO_MS;
    if (Date.now() - a.at > scade || proposti.has(a.sito) || this._fidato(a.sito)) { tab._accesso = null; return; }
    if (this._propostaSito(tab) !== a.sito || (a.dopoCarico && !a.caricata)) return;
    const wc = tab.view && tab.view.webContents;
    if (!wc || wc.isDestroyed()) return;
    let pagina = null;
    try { pagina = await wc.executeJavaScriptInIsolatedWorld(1001, [{ code: GUARDA_PAGINA }]); } catch (_) { return; }
    if (!pagina || pagina.pw || pagina.codice || passoIntermedio(wc.getURL()) || await moduloNeiRiquadri(wc)) return;
    if (!a.dopoCarico) {
      let cookies = [];
      try { cookies = await wc.session.cookies.get({ url: tab.url }); } catch (_) {}
      if (!pagina.chiave && !cookies.some(looksLikeLoginCookie)) return;
    }
    if (tab._accesso !== a || proposti.has(a.sito) || this._propostaSito(tab) !== a.sito) return;
    tab._accesso = null;
    proposti.add(a.sito);
    let detto = false;
    try { detto = await ricordaNo().detto(chiaveNo(a.sito)); } catch (_) {}
    if (detto || this._fidato(a.sito)) return;
    this._proponiConnesso(a.sito);
  },

  // Una volta per sito: chiusa, scaduta o accettata, non torna. Il «no» si ricorda già adesso; il sì lo toglie
  // (onTrustChange), quindi resta quello di chi la chiude o la lascia scadere, anche chiudendo Filo.
  _proponiConnesso(sito) {
    proposti.add(sito);
    ricordaNo().segna(chiaveNo(sito)).catch(() => {});
    try {
      this.win.webContents.send('shell:toast', {
        text: `Hai fatto l'accesso a ${nomeLeggibile(sito)}. Lo tengo anche quando chiudi la scheda o riapri Filo?`,
        opts: {
          durationSec: 15,
          sound: false,
          key: `resta-connesso:${sito}`,
          tipo: 'resta_connesso_proposta',
          actions: [{ label: 'Tieni l\'accesso', restaConnesso: sito }],
        },
      });
    } catch (_) {}
  },

  // Dal menu della scheda (tabId) o dalla proposta (sito, solo uno proposto). Cambia l'elenco dei fidati;
  // jar e schede li sposta onTrustChange, la stessa strada di Sicurezza e chat.
  async restaConnesso({ tabId, sito, on } = {}) {
    let s = null;
    if (sito) {
      s = String(sito).toLowerCase();
      if (!proposti.has(s)) return { ok: false, error: 'no_site' };
    } else {
      s = this._connessoSito(this.tabs.find((t) => t.id === tabId));
    }
    if (!s) return { ok: false, error: 'no_site' };
    proposti.add(s);
    const Storage = globalThis.SN_STORAGE;
    const settings = await Storage.getSettings();
    const ck = (settings.security && settings.security.cookies) || {};
    const salvati = Array.isArray(ck.trustedSites) ? ck.trustedSites.filter((d) => typeof d === 'string') : [];
    // Togliere vuol dire che nessuna voce copre più il sito, anche una salvata come sottodominio o un altro dominio di Google.
    const lista = salvati.filter((d) => !copre(d, s));
    if (on) lista.push(s);
    lista.sort();
    const cambio = { trustedSites: lista };
    // In Automatico «Non restare connesso» vale anche per un sito dove Filo ti ha visto entrare (#758).
    const modo = Cookies.getMode(settings);
    if (!on && modo === Cookies.MODES.DEFAULT && Array.isArray(ck.loggedSites)) {
      const entrati = ck.loggedSites.filter((d) => !copre(d, s));
      if (entrati.length !== ck.loggedSites.length) cambio.loggedSites = entrati;
    }
    const { applySettingsUpdate } = require('../services/handlers');
    const jar = Google.sitoDelContenitore(s);
    let persi = [];
    conAvviso.set(jar, this);
    esiti.delete(jar);
    try {
      await applySettingsUpdate({ security: { cookies: cambio } });
      try { await inCorso.get(jar); } catch (_) {}
      persi = esiti.get(jar) || [];
    } finally { conAvviso.delete(jar); esiti.delete(jar); }
    return { ok: true, sito: s, nome: nomeLeggibile(s), fidato: !!on, modo, rientra: persi.includes(this) };
  },

  // Le schede del sito passano nel jar giusto. Una scheda con qualcosa da perdere (testo scritto, audio) non si
  // ricarica in silenzio: resta nel jar di prima, coi cookie già copiati, e passa al cambio di pagina o quando la
  // ricarichi (#759.2). Torna quanti database sono rimasti indietro.
  async _spostaSchede(sito, dest) {
    let persi = 0;
    for (const tab of this.tabs.slice()) {
      if (this._jarDi(tab) !== sito) continue;
      if (LettorePdf.sitoDelPdf(tab)) { this._tieneIlSito(tab); continue; }
      tab._passaggioRinviato = null;
      if (!this._needsRepartition(tab, tab.url)) continue;
      if (this._qualcosaDaPerdere(tab)) {
        tab._passaggioRinviato = { sito, partition: this._partitionForTab(tab, tab.url) || null };
        continue;
      }
      persi += await this._passaScheda(tab, sito, dest);
    }
    return persi;
  },

  // I cookie del sito vanno con la scheda, e la memoria della pagina arriva alla pagina nuova prima dei suoi script
  // (takeSemina). La pagina si ricarica.
  async _passaScheda(tab, sito, dest, { rinviato = false } = {}) {
    const url = tab.url;
    const wc = tab.view && tab.view.webContents;
    if (!wc || wc.isDestroyed()) return 0;
    const propri = new Set([Cookies.partitionForSite(sito, true), Cookies.partitionForSite(sito, false)]);
    // Un ritorno da un altro sito con un redirect del server lascia la pagina nel jar di quel sito. Rinviato, il jar
    // di prima ha i cookie arrivati dopo la copia (un invio, una sessione rinnovata): ripassano tutti.
    if (!propri.has(tab.partition)) await Cookies.copiaBarattolo(wc.session, dest, sito);
    else if (rinviato) await Cookies.copiaBarattolo(wc.session, dest);
    let mem = null;
    try { mem = await wc.executeJavaScriptInIsolatedWorld(1001, [{ code: LEGGI_MEMORIA }]); } catch (_) {}
    if (!this.tabs.includes(tab) || !tab.view || tab.view.webContents !== wc) return 0;
    let origin = '';
    try { origin = new URL(wc.getURL()).origin; } catch (_) {}
    const locale = mem && Array.isArray(mem.locale) ? mem.locale : [];
    const sessione = mem && Array.isArray(mem.sessione) ? mem.sessione : [];
    const database = mem && Array.isArray(mem.database) ? mem.database : [];
    tab._semina = (locale.length || sessione.length || database.length) && origin
      ? { origin, locale, sessione, database, at: Date.now() } : null;
    this._recreateView(tab, url);
    return mem && Array.isArray(mem.persi) ? mem.persi.length : 0;
  },

  // Pagina cambiata (o ricarica chiesta) su una scheda col passaggio rinviato. La pagina arrivata da un invio non si
  // richiede: mostra l'esito (o il testo respinto) che una seconda richiesta perderebbe; si passa alla pagina dopo.
  _passaggioDopoCambio(tab, { chiesta = false } = {}) {
    const r = tab && tab._passaggioRinviato;
    if (!r) return;
    if (!chiesta && (this._qualcosaDaPerdere(tab) || tab._invioRespinto)) return;
    tab._passaggioRinviato = null;
    const ricarica = () => { if (chiesta) { try { tab.view.webContents.reload(); } catch (_) {} } };
    if (!this.tabs.includes(tab) || this._jarDi(tab) !== r.sito || !this._needsRepartition(tab, tab.url)) { ricarica(); return; }
    // Il jar d'arrivo si richiede adesso: quello effimero può essere già alla generazione dopo.
    inFila(() => {
      const dest = Cookies.ensureSiteSession(Cookies.partitionForSite(r.sito, this._fidato(r.sito)));
      return this._passaScheda(tab, r.sito, dest, { rinviato: true });
    }).then((persi) => {
      if (persi > 0) avvisaRientro(this, r.sito, this._fidato(r.sito));
    }, ricarica);
  },

  // Il preload della pagina che sta per caricarsi chiede se c'è memoria da rimettere (src/main/ipc.js).
  takeSemina(wc, href) {
    const tab = require('../schedaDellaPagina').schedaIn(this, wc);
    const s = tab && tab._semina;
    if (!s) return null;
    if (Date.now() - s.at > SEMINA_MS) { tab._semina = null; return null; }
    // Vale l'indirizzo del frame che chiede e quello della cornice principale, non quello che dichiara il messaggio (#1527).
    const origineDi = (u) => { try { return new URL(String(u || '')).origin; } catch (_) { return ''; } };
    let principale = '';
    try { principale = (wc.mainFrame && wc.mainFrame.url) || wc.getURL(); } catch (_) { principale = ''; }
    if (origineDi(href) !== s.origin || origineDi(principale) !== s.origin) return null;
    tab._semina = null;
    return { locale: s.locale, sessione: s.sessione, database: s.database || [] };
  },
};

function installRestaConnesso(TabManager) {
  Object.assign(TabManager.prototype, restaConnessoMethods);
}

module.exports = { installRestaConnesso };
