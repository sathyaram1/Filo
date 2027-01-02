// La pagina del link sotto il mouse, costruita in una vista nascosta e scambiata con la scheda al clic (#1986): una sola
// in tutto Filo, con la cronologia della scheda già dentro. Non è una scheda finché nessuno la clicca: niente barra,
// visite, giudizi né conti. Quando parte: src/shared/precarico.js; ferma al buio: src/preload/pagina-al-buio.js.

const Permessi = require('../services/permessiPagine');
const Cookies = require('../services/cookies');
const Sito = require('../../shared/stessoSito');
const ChiusuraConCaselle = require('./chiusuraConCaselle');
const { ospiteDelSito } = require('./zoomPerSito');
const { fermaInvitoNelRiquadro } = require('./comuni');
const { trattieniDialoghi } = require('./schedeInGiudizio');
const Scaduto = require('./precaricoScaduto');
if (!globalThis.SN_PRECARICO) require('../../shared/precarico');
const { LIMITI } = globalThis.SN_PRECARICO;

const MONDO = 1986;
// Una pagina che non risponde in questo tempo è occupata: costruirne un'altra la rallenterebbe ancora.
const FOTO_MS = 400;
const FOTO_AL_CLIC_MS = 150;
// La memoria di sessione si ricopia nella pagina nuova: oltre questo peso costa più dell'attesa che toglie.
const SESSIONE_MAX = 1_000_000;
const ORIGINI_RICORDATE = 20;
// Dal clic sul link alla sua navigazione: un sito può metterci qualcosa in mezzo (un conteggio, un'animazione).
const CLIC_MS = 1000;
// Quanto la pagina di prima resta a schermo mentre la nuova fa il suo primo disegno.
const PRIMO_DISEGNO_MS = 400;
const CONGEDO_MS = 1000;

const EVENTI = [
  'did-start-loading', 'did-stop-loading', 'did-start-navigation', 'did-redirect-navigation', 'did-navigate',
  'did-frame-navigate', 'did-navigate-in-page', 'dom-ready', 'did-finish-load', 'did-frame-finish-load', 'did-fail-load',
  'page-title-updated', 'page-favicon-updated', 'media-started-playing', 'media-paused', 'audio-state-changed',
];
const DELLA_SCHEDA = /^(?:did-|page-|media-|audio-|will-|before-|dom-ready$|focus$|input-event$|context-menu$|console-message$|certificate-error$|render-process-gone$|enter-html-full-screen$|leave-html-full-screen$)/;

const LEGGI = `(() => {
  const sessione = [];
  try { for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); sessione.push([k, sessionStorage.getItem(k)]); } } catch (_) {}
  return { url: location.href, sessione, x: scrollX, y: scrollY };
})()`;
const DISEGNATA = `new Promise((ok) => {
  const due = () => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)));
  if (document.readyState !== 'loading') due(); else document.addEventListener('DOMContentLoaded', due, { once: true });
})`;

let viva = null;
let turno = 0;
let inUso = false;
// webContents → { buio, sessioni, viste }: le sole viste nate al buio, finché vivono.
const nate = new WeakMap();
// webContents → { pagina, urls }: i link che da quella pagina non si lasciano costruire.
const rifiutati = new WeakMap();
// webContents → origine di un sito che apre i suoi link senza cambiare documento: lì la pagina pronta non servirebbe mai.
const daSe = new WeakMap();

// Le prove che contano pagine e richieste partono senza (playwright.config.js).
const accesa = () => process.env.FILO_PAGINA_PRONTA !== '0';

const vivo = (wc) => { try { return !!wc && !wc.isDestroyed(); } catch (_) { return false; } };
const urlDi = (wc) => { try { return String(wc.getURL() || ''); } catch (_) { return ''; } };
const origineDi = (u) => { try { const o = new URL(u).origin; return o === 'null' ? '' : o; } catch (_) { return ''; } };
const postoDi = (wc) => { const h = wc.navigationHistory; return { n: h.length(), a: h.getActiveIndex(), url: urlDi(wc) }; };

function esegui(wc, code) {
  try { return wc.executeJavaScriptInIsolatedWorld(MONDO, [{ code }]).catch(() => null); } catch (_) { return Promise.resolve(null); }
}
function entro(promessa, ms) {
  let t = null;
  return Promise.race([promessa, new Promise((ok) => { t = setTimeout(() => ok(null), ms); })]).finally(() => clearTimeout(t));
}
async function fotografa(wc, ms) {
  const f = await entro(esegui(wc, LEGGI), ms);
  return f && Array.isArray(f.sessione) ? f : null;
}

function ricordaRifiuto(wc, url) {
  const pagina = urlDi(wc);
  let r = rifiutati.get(wc);
  if (!r || r.pagina !== pagina) rifiutati.set(wc, r = { pagina, urls: new Set() });
  r.urls.add(url);
}
function giaRifiutato(wc, url) {
  const r = rifiutati.get(wc);
  return !!r && r.pagina === urlDi(wc) && r.urls.has(url);
}

// Perché questa scheda non può cedere il posto a una vista nuova, '' se può.
function vietata(tm, tab, da, url) {
  if (tm.incognito) return 'incognito';
  if (!tab || !tm.tabs.includes(tab) || tab.id !== tm.activeId || tab.view.webContents !== da) return 'dietro';
  if (tab.isInternal || tab.proxy || tab.sbAvviso || tab._passaggioRinviato || tm._needsRecreate(tab, url) || tm._ruleForUrl(url)) return 'scheda';
  if (tm.pageFullscreen || da.isDevToolsOpened()) return 'scheda';
  // Chi ha aperto questa pagina, o chi lei ha aperto, la tiene per mano: una vista nuova spezzerebbe il legame.
  if (da.opener || tm.tabs.some((t) => t._chiestaDa === da)) return 'finestre';
  if (tm._decisioneBlocco(tab, url) || tm._sbVerdettoLink(tab, url)) return 'sito';
  if (Scaduto.inCorso(Scaduto.sitoDi(url))) return 'azione';
  return giaRifiutato(da, url) || daSe.get(da) === origineDi(url) ? 'rifiutata' : '';
}

// Costruisce la pagina `url` per la scheda `tab`; `fermo()` dice se nel frattempo Filo ha smesso di poterlo fare. Torna
// il motivo del no, '' se la pagina c'è.
async function chiedi(tm, tab, da, url, { fermo = async () => '' } = {}) {
  if (!accesa()) return 'spenta';
  if (viva && viva.da === da && viva.url === url) return '';
  const no = vietata(tm, tab, da, url);
  if (no) return no;
  // Un clic che aspetta la sua pagina non se la fa portare via da un altro link.
  if (viva && viva.attesa) return 'occupata';
  scarta('altro');
  const mio = ++turno;
  const posto = postoDi(da);
  const foto = await fotografa(da, FOTO_MS);
  if (turno !== mio) return 'superata';
  if (!foto) return 'occupata';
  if (foto.sessione.reduce((n, [k, v]) => n + k.length + String(v).length, 0) > SESSIONE_MAX) return 'sessione';
  if (!vivo(da) || urlDi(da) !== posto.url || foto.url !== posto.url) return 'cambiata';
  return vietata(tm, tab, da, url) || costruisci({ tm, tab, da, url, foto, posto, fermo });
}

function costruisci({ tm, tab, da, url, foto, posto, fermo }) {
  const vista = tm._makeView(url, tab.partition, { alBuio: true });
  const wc = vista.webContents;
  const v = { tm, tab, da, url, foto, posto, vista, wc, eventi: [], ascolti: [], arrivata: false, cliccata: 0, attesa: false, timer: [] };
  const sessioni = new Map(tab._sessioni || []);
  sessioni.set(origineDi(posto.url), foto.sessione);
  nate.set(wc, { buio: true, sessioni, viste: new Set() });
  viva = v;
  vista.setVisible(false);
  try { vista.setBounds(tm._areaPagina()); } catch (_) {}
  wc.setAudioMuted(true);
  tm._applySecurity({ isInternal: false, view: vista });
  wc.setWindowOpenHandler(() => { scartaDi(wc, 'finestra'); return { action: 'deny' }; });
  // Come una scheda in giudizio: quello che chiede (un permesso, un avviso, un invito) riceve un no, e la pagina si butta.
  wc._filoInGiudizio = { aspetta: (_rifai, butta) => { if (butta) butta(); scarta('permesso', v); } };
  trattieniDialoghi(wc);
  segui(v);
  v.timer.push(setTimeout(() => scarta('vecchia', v), LIMITI.PAGINA_VITA_MS));
  v.timer.push(setInterval(async () => {
    let motivo = '';
    try { motivo = await fermo(); } catch (_) {}
    if (motivo) scarta('fermo', v);
  }, LIMITI.PAGINA_RICONTROLLO_MS));
  for (const t of v.timer) t.unref?.();
  try {
    const voci = da.navigationHistory.getAllEntries().slice(0, posto.a + 1);
    // Nello stesso giro: la pagina di partenza entra nella cronologia senza essere richiesta, e il link le va davanti.
    wc.navigationHistory.restore({ entries: voci, index: voci.length - 1 }).catch(() => {});
    wc.loadURL(url, { httpReferrer: { url: posto.url, policy: 'strict-origin-when-cross-origin' } }).catch(() => {});
  } catch (_) { scarta('errore', v); return 'errore'; }
  return '';
}

function segui(v) {
  const { wc, da, tm, tab, url } = v;
  const su = (chi, evento, fn) => { chi.on(evento, fn); v.ascolti.push([chi, evento, fn]); };
  const butta = (motivo) => () => scarta(motivo, v);
  const sottoAltro = (d) => d && d.isMainFrame !== false && !d.isSameDocument;
  for (const nome of EVENTI) {
    su(wc, nome, (...args) => {
      // Prima della partenza vera arrivano gli eventi della cronologia rimessa: non sono di questa pagina.
      if (nome === 'did-start-navigation' && !v.partita && sottoAltro(args[0]) && args[0].url === url) {
        v.partita = true;
        v.eventi = [{ nome: 'did-start-loading', args: [args[0]] }];
      }
      if (nome === 'did-fail-load' && args[4] && args[3] !== url) return;
      if (v.partita && !(nome === 'did-start-loading' && v.eventi.length === 1)) v.eventi.push({ nome, args });
    });
  }
  su(wc, 'did-start-navigation', (d) => { if (v.arrivata && sottoAltro(d)) scarta('salto', v); });
  // Un riquadro da avviso non si carica al buio: l'avviso non avrebbe dove comparire, e al clic sarebbe già lì.
  const riquadro = (e) => { if (tm._sbRiquadroDaAvviso(tab, wc, e)) { e.preventDefault(); scarta('riquadro', v); } };
  su(wc, 'will-frame-navigate', (e) => { fermaInvitoNelRiquadro(e, { win: tm.win, wc }); riquadro(e); });
  su(wc, 'will-redirect', (e, dove) => {
    if (e.isMainFrame === false) { riquadro(e); return; }
    if (Sito.stessoSito(url, dove) && !tm._needsRecreate(tab, dove) && !tm._decisioneBlocco(tab, dove)) return;
    e.preventDefault();
    scarta('salto', v);
  });
  su(wc, 'will-navigate', (e) => { e.preventDefault(); scarta('salto', v); });
  su(wc, 'did-navigate', (_e, dove, codice) => {
    if (!v.partita) return;
    if (codice >= 400) { scarta('errore', v); return; }
    v.arrivata = true;
    tm._zoomDelSito(wc, ospiteDelSito(dove));
    if (v.attesa) scambia(v);
  });
  su(wc, 'did-fail-load', (_e, _codice, _testo, dove, principale) => { if (principale && dove === url && !v.arrivata) scarta('errore', v); });
  for (const nome of ['render-process-gone', 'unresponsive', 'certificate-error', 'login']) su(wc, nome, butta('errore'));
  // Già in fondo alla finestra e disegnata una volta di nascosto: al clic il primo disegno a schermo costa meno della
  // metà. Per la pagina resta nascosta.
  su(wc, 'did-finish-load', () => {
    if (!v.partita || viva !== v) return;
    try { tm.win.contentView.addChildView(v.vista, 0); } catch (_) {}
    posa(tm);
    wc.capturePage(undefined, { stayHidden: true }).catch(() => {});
  });
  // Una vista che si carica può prendersi la tastiera: resta alla scheda davanti.
  su(wc, 'focus', () => setImmediate(() => { if (viva === v) tm._tastieraAllaSchedaAttiva(); }));

  su(da, 'did-start-navigation', (d) => { if (d && d.isMainFrame !== false && d.url !== url) scarta('via', v); });
  su(da, 'did-navigate', butta('via'));
  su(da, 'did-navigate-in-page', (_e, dove, principale) => {
    if (!principale) return;
    if (dove === url) daSe.set(da, origineDi(url));
    scarta('via', v);
  });
  su(da, 'destroyed', butta('via'));
  su(da, 'devtools-opened', butta('via'));
  // La navigazione fermata al clic dice «finito»: la scheda sta ancora aspettando la pagina.
  su(da, 'did-stop-loading', () => { if (v.attesa && viva === v) { tab.loading = true; tm._broadcast(); } });
}

const DELLA_PAGINA = new Set(['dialogo', 'notifica', 'permesso', 'scaricamento', 'finestra', 'errore', 'salto', 'riquadro']);

function stacca(v) {
  for (const t of v.timer) { clearTimeout(t); clearInterval(t); }
  for (const [chi, evento, fn] of v.ascolti) { try { chi.removeListener(evento, fn); } catch (_) {} }
  v.ascolti = [];
}

function scarta(motivo, v = viva) {
  if (motivo === 'via' || motivo === 'altro') turno++;
  if (!v || viva !== v) return;
  viva = null;
  stacca(v);
  if (vivo(v.da) && DELLA_PAGINA.has(motivo)) ricordaRifiuto(v.da, v.url);
  setImmediate(() => {
    try { v.tm.win.contentView.removeChildView(v.vista); } catch (_) {}
    try { if (vivo(v.wc)) v.wc.close(); } catch (_) {}
  });
  if (!v.attesa) return;
  // Il clic c'è già stato: la pagina si carica nella scheda come sempre, a meno che l'utente sia andato altrove.
  const wc = v.da;
  if (motivo !== 'via' && vivo(wc) && v.tab.view.webContents === wc) {
    wc.executeJavaScript(`location.href = ${JSON.stringify(v.url)}`, false).catch(() => {});
  } else { v.tab.loading = false; v.tm._broadcast(); }
}

// La pagina al buio `wc` ha chiesto una cosa che non si può fare di nascosto. Vero se `wc` era lei.
function scartaDi(wc, motivo) {
  if (!viva || viva.wc !== wc) return false;
  scarta(motivo);
  return true;
}

// La pagina `da` non vuole più quella che aveva chiesto (la sua scheda si sta scrivendo). Dopo il clic non vale più.
function lascia(da) {
  if (!viva) { turno++; return; }
  if (viva.da === da && !viva.attesa) scarta('via');
}
// Dopo il clic sul suo link la pagina resta: una richiesta partita adesso è il sito che conta i clic.
Scaduto.quandoScade((sito) => {
  if (!viva) { turno++; return; }
  if (viva.attesa || Date.now() - viva.cliccata < CLIC_MS) return;
  if (Scaduto.sitoDi(viva.url) === sito) scarta('via');
});
function finestraChiusa(tm) {
  if (viva && viva.tm === tm) scarta('via');
}

// L'utente ha cliccato il link della pagina pronta (`si`), o quel clic sta mandando un modulo. Lo dice il content script,
// che lo sa prima della navigazione.
function cliccata(da, url, si) {
  if (viva && viva.da === da && viva.url === url) viva.cliccata = si ? Date.now() : 0;
}

// Una navigazione della scheda: vero se nasce dal clic sul link, e la scheda prende la pagina già costruita (o ne
// aspetta l'arrivo) invece di caricarla. Ogni altra verso lo stesso indirizzo può portare un modulo, e prosegue.
function tentaScambio(tm, tab, da, url, event) {
  const v = viva;
  // Una costruzione appena chiesta, ancora alla foto, chiederebbe la pagina due volte.
  if (!v) turno++;
  if (!v || v.tm !== tm || v.tab !== tab || v.da !== da || v.url !== url) return false;
  const colClic = Date.now() - v.cliccata < CLIC_MS;
  v.cliccata = 0;
  const ora = postoDi(da);
  if (!colClic || (!v.attesa && (tab.id !== tm.activeId || ora.n !== v.posto.n || ora.a !== v.posto.a || ora.url !== v.posto.url
    || vietata(tm, tab, da, url)))) {
    scarta('via');
    return false;
  }
  event.preventDefault();
  if (v.attesa) return true;
  tm._sbOrigineDelSalto(tab, da, event);
  v.attesa = true;
  tab.loading = true;
  tm._broadcast();
  if (v.arrivata) scambia(v);
  return true;
}

async function scambia(v) {
  if (v.scambio) return;
  v.scambio = true;
  const ultima = await fotografa(v.da, FOTO_AL_CLIC_MS);
  if (viva !== v || !vivo(v.wc) || !v.tm.tabs.includes(v.tab)) return;
  const { tm, tab, da, wc, vista } = v;
  const foto = ultima || v.foto;
  viva = null;
  stacca(v);
  const vecchia = tab.view;
  const nata = nate.get(wc);
  nata.buio = false;
  wc._filoInGiudizio = null;
  ricordaSessione(tab, v.posto.url, foto.sessione);
  nata.sessioni = tab._sessioni;

  tab.view = vista;
  tab._misuraStoria = tab._misuraStoria && tab._misuraStoria.wc === da ? { ...tab._misuraStoria, wc } : null;
  Object.assign(tab, { _vistaNuova: null, _arrivoStorico: null, _passoStoria: false, _mediaInCorso: 0, audible: false });
  Permessi.passaScheda(da, wc);
  // Le parole scritte in questo sito restano coperte anche per chi giudica le schede aperte da qui (#3254).
  if (da._filoScritto) wc._filoScritto = da._filoScritto;
  for (const nome of da.eventNames()) if (typeof nome === 'string' && DELLA_SCHEDA.test(nome)) da.removeAllListeners(nome);
  const prima = new Map(EVENTI.map((nome) => [nome, new Set(wc.rawListeners(nome))]));
  tm._wireEvents(tab);
  tm._applySecurity(tab);
  try { wc.setAudioMuted(!!tab.muted); } catch (_) {}
  // Sotto quella di prima, che resta a schermo fino al primo disegno: niente lampo bianco.
  const figli = tm.win.contentView.children;
  if (!figli.includes(vista)) tm.win.contentView.addChildView(vista, Math.max(0, figli.indexOf(vecchia)));
  vista.setVisible(true);
  tm.layout();
  // Prima dell'accensione: dopo, la domanda aspetterebbe che Filo si monti nella pagina.
  const disegnata = esegui(wc, DISEGNATA);
  const avvisa = (canale) => { if (vivo(wc)) for (const f of wc.mainFrame.framesInSubtree) { try { f.send(canale); } catch (_) {} } };
  avvisa('filo:pagina-accesa');
  if (ultima) riportaSessione(wc, v.foto, ultima);
  tornaDovEra(wc, tab, v.posto, foto);
  tm._tastieraAllaSchedaAttiva();
  // Quello che Filo fa a una pagina arrivata occupa la pagina: una già finita lo riceve dopo il suo primo disegno.
  const finita = v.eventi.some((e) => e.nome === 'did-finish-load');
  const racconta = () => {
    for (const { nome, args } of v.eventi) {
      for (const fn of vivo(wc) ? wc.rawListeners(nome) : []) {
        if (prima.get(nome).has(fn)) continue;
        try { fn.apply(wc, args); } catch (e) { console.error('[Filo] pagina pronta,', nome, e); }
      }
    }
    tm._broadcast();
  };
  if (!finita) racconta();
  await entro(disegnata, PRIMO_DISEGNO_MS);
  congeda(tm, vecchia);
  avvisa('filo:pagina-disegnata');
  if (finita) racconta();
}

// La pagina lasciata sente l'uscita (pagehide) come in una navigazione vera: lì un sito salva le sue cose.
function congeda(tm, vista) {
  const wc = vista.webContents;
  try { tm.win.contentView.removeChildView(vista); } catch (_) {}
  if (!vivo(wc)) return;
  let fatto = false;
  const chiudi = () => { if (!fatto) { fatto = true; ChiusuraConCaselle.chiudi(wc); } };
  wc.setAudioMuted(true);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.loadURL('about:blank').then(chiudi, chiudi);
  setTimeout(chiudi, CONGEDO_MS);
}

// Quello che la pagina di partenza ha scritto fra la costruzione e il clic, salvo dove la nuova ha già scritto del suo.
function riportaSessione(wc, allora, adesso) {
  if (origineDi(urlDi(wc)) !== origineDi(adesso.url)) return;
  const prima = new Map(allora.sessione);
  const dopo = new Map(adesso.sessione);
  const cambi = [...new Set([...prima.keys(), ...dopo.keys()])].filter((k) => prima.get(k) !== dopo.get(k))
    .map((k) => [k, prima.has(k) ? prima.get(k) : null, dopo.has(k) ? dopo.get(k) : null]);
  if (!cambi.length) return;
  esegui(wc, `for (const [k, prima, dopo] of ${JSON.stringify(cambi)}) { try {
    if (sessionStorage.getItem(k) !== prima) continue;
    if (dopo === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, dopo);
  } catch (_) {} }`);
}

// La voce di partenza è stata copiata al passaggio del mouse, e lo scorrimento fatto dopo non c'è: tornando indietro si
// rimette il punto del clic, una volta, se intanto l'utente non ha toccato la pagina.
function tornaDovEra(wc, tab, posto, { x, y }) {
  const arrivo = (_e, url) => {
    if (url !== posto.url || wc.navigationHistory.getActiveIndex() !== wc._filoVocePartenza) return;
    wc.removeListener('did-navigate', arrivo);
    const alle = Date.now();
    wc.once('did-finish-load', () => {
      if (urlDi(wc) !== posto.url || (tab._userInputAt || 0) > alle) return;
      esegui(wc, `if (Math.abs(scrollX - ${Number(x) || 0}) > 1 || Math.abs(scrollY - ${Number(y) || 0}) > 1) scrollTo({ left: ${Number(x) || 0}, top: ${Number(y) || 0}, behavior: 'instant' })`);
    });
  };
  wc._filoVocePartenza = Math.max(0, wc.navigationHistory.getActiveIndex() - 1);
  wc.on('did-navigate', arrivo);
}

// ── la memoria di sessione, che muore con la vista: la scheda la tiene per le pagine a cui può tornare ──
function ricordaSessione(tab, url, sessione) {
  const o = origineDi(url);
  if (!o) return;
  if (!tab._sessioni) tab._sessioni = new Map();
  tab._sessioni.delete(o);
  tab._sessioni.set(o, sessione);
  while (tab._sessioni.size > ORIGINI_RICORDATE) tab._sessioni.delete(tab._sessioni.keys().next().value);
}

function seguiScheda(tm, tab, wc) {
  if (tm.incognito) return;
  Scaduto.segui(wc);
  if (!accesa()) return;
  wc.on('did-start-navigation', (d) => {
    if (!inUso || !d || d.isMainFrame === false || d.isSameDocument || tab.view.webContents !== wc) return;
    const qui = urlDi(wc);
    if (!/^https?:/i.test(qui) || origineDi(d.url) === origineDi(qui)) return;
    fotografa(wc, FOTO_MS).then((f) => { if (f && f.url === qui) ricordaSessione(tab, qui, f.sessione); });
  });
}

// La risposta al preload di una vista nata al buio, per ogni documento finché vive.
function statoPerIlFrame(event, href) {
  const nata = nate.get(event.sender);
  if (!nata) return { buio: false };
  const out = { buio: nata.buio };
  const o = origineDi(href);
  if (event.senderFrame && !event.senderFrame.parent && o && nata.sessioni && !nata.viste.has(o)) {
    nata.viste.add(o);
    out.semina = nata.sessioni.get(o) || [];
  }
  return out;
}

// Il sito sa che nessuno ha ancora aperto la pagina, come dal prerender di Chrome.
Cookies.aggiungiIntestazioni((d, headers) => {
  if (viva && d.resourceType === 'mainFrame' && d.webContentsId === viva.wc.id) headers['Sec-Purpose'] = 'prefetch;prerender';
});

// Dal layout della finestra: la pagina pronta segue la misura della scheda, e se ne va se davanti c'è un'altra scheda.
function posa(tm) {
  if (!viva || viva.tm !== tm) return;
  if (viva.tab.id !== tm.activeId || !tm.tabs.includes(viva.tab)) { scarta('dietro'); return; }
  try { viva.vista.setBounds(tm._areaPagina()); } catch (_) {}
}

module.exports = {
  accesa, chiedi, lascia, cliccata, scartaDi, finestraChiusa, tentaScambio, seguiScheda, statoPerIlFrame, posa,
  segnaInUso: () => { inUso = true; },
  _perProve: { viva: () => viva },
};
