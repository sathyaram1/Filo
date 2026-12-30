// Costanti e aiutanti nati da tabs.js che servono a più moduli delle schede (tabs.js e i suoi metodi in src/main/tabs/).
// Qui sta solo ciò che ne usano almeno due: il resto vive accanto a chi lo usa.

const { WebContentsView, Menu, MenuItem, session, shell, BrowserWindow, screen, webFrameMain, webContents } = require('electron');
const { randomUUID } = require('node:crypto');
const Cookies = require('../services/cookies');
const { spingiAllaScheda } = require('../services/impostazioniPerOrigine');
const { testoDellaRichiesta, corpoDa, LIMITE_CORPO } = require('../services/testoInviato');
const TestoPartito = require('../services/testoPartito');
const Permessi = require('../services/permessiPagine');
const FileDelComputer = require('../services/fileDelComputer');
const { avvisoIndirizzoFermato, avvisoSenzaRete, avvisoDallaPagina } = require('../services/indirizzoFermato');

// SICUREZZA — schemi ammessi alle navigazioni che nascono dal web o dall'agente (mai dalla
// barra): `file://` consegna l'hash NTLM via UNC, `data:`/`javascript:` sono phishing.
const WEB_NAV_SCHEMES = new Set(['http:', 'https:', 'filo:', 'about:', 'blob:']);
function isWebUnsafeNav(rawUrl) {
  let proto = '';
  try { proto = new URL(String(rawUrl || '')).protocol.toLowerCase(); } catch (_) { return false; }
  // URL relativo/non parsabile → Electron lo risolve sull'origine corrente
  // (stessa pagina web): non è un cambio di schema, non bloccare.
  if (!proto) return false;
  // `filo://invito/…` non è una pagina (#664): in una scheda diventava un
  // indirizzo interno che non esiste, e la pagina dell'invito spariva. Fermato
  // qui, lo porta dentro `invitoFermato`.
  if (globalThis.SN_WALLET?.isInviteDeepLink?.(rawUrl)) return true;
  return !WEB_NAV_SCHEMES.has(proto);
}

// Schemi che un browser consegna al sistema invece di fallire. Elenco volutamente minimo:
// il resto resta bloccato, o un sito ostile innescherebbe gestori che non conosciamo.
const OS_DELEGATED_SCHEMES = new Set(['mailto:', 'tel:', 'sms:']);
function isOsDelegatedScheme(rawUrl) {
  let proto = '';
  try { proto = new URL(String(rawUrl || '')).protocol.toLowerCase(); } catch (_) { return false; }
  return OS_DELEGATED_SCHEMES.has(proto);
}

// Consegna all'OS un link mailto:/tel:/sms: (best-effort). Da chiamare SOLO dopo
// aver bloccato la navigazione in-app, e SOLO per gli schemi dell'allowlist.
function openExternalScheme(rawUrl) {
  if (!isOsDelegatedScheme(rawUrl)) return false;
  try { shell.openExternal(String(rawUrl)); } catch (_) {}
  return true;
}

// Un `filo://invito/…` fermato su una navigazione non si tace (#664): da qualunque porta (barra, «Apri in nuova tab», un
// pulsante che naviga da script) riscatta e apre Crediti. Da una pagina solo dopo un gesto vero su quella pagina, contato
// dal main (la pagina non lo può fingere), col margine della voce d'invito del menu; senza `wc` lo chiede Filo stesso.
// Prove: tests/link-invito.spec.mjs, tests/domande-dai-siti.spec.mjs.
function invitoFermato(rawUrl, { win = null, wc = null } = {}) {
  const W = globalThis.SN_WALLET;
  if (!W || !W.isInviteDeepLink(rawUrl)) return false;
  if (wc && !Permessi.gestoPerFilo(wc) && !Permessi.navigazioneDaGesto(wc)) return true;
  try { globalThis.SN_WALLET_MAIN?.portaDentroInvito?.(W.inviteCodeFromDeepLink(rawUrl), win); } catch (_) {}
  return true;
}

// Un collegamento a un'app dell'elenco (src/shared/appEsterne.js, #482.1): la domanda nella striscia, al sì il sistema
// apre l'indirizzo come l'ha letto il parser. Falso per ogni altro schema, che resta fermato con l'avviso. Il sistema senza
// l'app (Mac e Linux rifiutano in silenzio) non lascia l'utente davanti a un pulsante che sembra rotto.
// `riquadro`: l'origine del riquadro di un altro sito che ha chiesto; la domanda e il sì sono suoi, non della pagina.
function appDallaPagina(wc, url, gesto, win, riquadro = null) {
  return Permessi.chiediApp(wc, url, {
    gesto,
    riquadro,
    apri: (u, app) => apriApp(u, app, win),
    rifiutata: (app, sito) => avvisaApp(win, `Hai scelto di non aprire ${app.nome} da ${sito || 'questo sito'}. Lo cambi dal tasto destro sulla scheda.`, `app-negata:${app.id}`),
  });
}
function avvisaApp(win, testo, unica, actions) {
  if (!win || win.isDestroyed?.()) return;
  try { win.webContents.send('shell:toast', { text: testo, opts: { unica, tipo: 'indirizzo_fermato', ...(actions ? { actions } : {}) } }); } catch (_) {}
}
function apriApp(u, app, win) {
  const assente = () => avvisaApp(win, `${app.nome} non si è aperto: forse non è installato su questo computer. Installalo e clicca di nuovo il collegamento.`, `app-assente:${app.id}`);
  try { Promise.resolve(shell.openExternal(u)).catch(assente); } catch (_) { assente(); }
}

// Un'app dell'elenco che Filo apre per conto suo (barra degli indirizzi, chat, trascinamento, una pagina di Filo): nessun
// sito a cui legare un sì, quindi si chiede ogni volta, e l'app parte solo dal pulsante dell'avviso. Il pulsante porta un
// numero che vale una volta: la shell non sceglie l'indirizzo.
const appChieste = new Map();
function chiediAppDaFilo(rawUrl, win) {
  const app = globalThis.SN_APP_ESTERNE?.appDi(rawUrl);
  if (!app || !win || win.isDestroyed?.()) return false;
  const id = randomUUID();
  appChieste.set(app.id, { id, url: app.url, app, win, alle: Date.now() });
  avvisaApp(win, `Vuoi aprire ${app.nome}?`, `app-da-filo:${app.id}`, [{ label: `Apri ${app.nome}`, apriApp: id }]);
  return true;
}

// Un indirizzo fermato non resta muto (#482): il silenzio sembra un'app rotta. Solo testo: le app note passano prima
// dalla domanda (appDallaPagina), qui arriva ciò che non ha un modo sicuro di aprirsi.
// `pagina`: la pagina web che l'ha scritto; allora l'avviso nomina il sito, non il percorso scelto da lei.
function avvisaIndirizzoFermato(rawUrl, win, pagina = '') {
  const daPagina = /^https?:/i.test(String(pagina || ''));
  const a = (daPagina && avvisoDallaPagina(rawUrl, globalThis.SN_NOMI_SITO.sitoDi(pagina))) || avvisoIndirizzoFermato(rawUrl);
  if (!a || !win || win.isDestroyed?.()) return;
  try { win.webContents.send('shell:toast', { text: a.testo, opts: { unica: a.chiave, tipo: 'indirizzo_fermato' } }); } catch (_) {}
}
function urlDellaPagina(wc) {
  try { return wc && !wc.isDestroyed() ? String(wc.getURL() || '') : ''; } catch (_) { return ''; }
}
// Vero se l'indirizzo ha avuto la sua strada (invito, posta al sistema, la domanda di un'app); falso se è stato fermato,
// e allora lo dice. Un'app chiesta da un sito passa dalla sua domanda, col suo gesto; quella chiesta da Filo dall'avviso.
function fermaNavigazione(rawUrl, ctx) {
  if (invitoFermato(rawUrl, ctx) || openExternalScheme(rawUrl)) return true;
  const wc = ctx && ctx.wc;
  const win = ctx && ctx.win;
  let daFilo = !wc;
  try { daFilo = daFilo || (!wc.isDestroyed() && Permessi.classifica(wc.getURL()).filo === true); } catch (_) {}
  if (daFilo ? chiediAppDaFilo(rawUrl, win) : appDallaPagina(wc, rawUrl, Permessi.gestoDellUtente(wc), win)) return true;
  avvisaIndirizzoFermato(rawUrl, win, ctx && ctx.pagina);
  return false;
}
// La pagina intera passa da will-navigate; qui solo i riquadri, e solo l'invito.
function fermaInvitoNelRiquadro(event, ctx) {
  if (!event || event.isMainFrame !== false || !globalThis.SN_WALLET?.isInviteDeepLink?.(event.url)) return;
  event.preventDefault();
  const url = event.url;
  if (ctx.wc && ctx.wc._filoInGiudizio) ctx.wc._filoInGiudizio.aspetta(() => invitoFermato(url, ctx));
  else invitoFermato(url, ctx);
}

// webContents → sito di un «Apri comunque»: il sì vale anche per il blocco delle richieste.
const permessiApriComunque = new Map();

// Il sito su cui vale un «Apri comunque» (#590): lo stesso di un verdetto del modello (siteBlock.sitoDi).
function siteBlockSiteOf(url) {
  return require('../services/siteBlock').sitoDi(url);
}

// L'indirizzo chiesto e quello che arriva a will-navigate differiscono per forma («Sito.it» / «sito.it/»).
function indirizzoCanonico(url) {
  try { return new URL(String(url)).href; } catch (_) { return String(url || ''); }
}

// Lettura e visione portate da prima (sessione, archivio, copia) valgono solo sulla pagina per cui la scheda è nata:
// portata altrove senza un gesto nella pagina, quella nuova non risulta letta fin lì (#349.4). L'ancora non cambia pagina.
function sullaPaginaNata(tab) {
  return typeof tab._salvataPer === 'string' && chiavePagina(tab._salvataPer) === chiavePagina(tab.url);
}
// La pagina di un indirizzo, ancora esclusa. Gira anche dentro la pagina (ritorno al punto): solo funzioni che lì esistono.
function chiavePagina(url) {
  return senzaAncora(indirizzoCanonico(url));
}
// La lettura salvata, o ancora da rimettere a fine caricamento, o null: finché c'è, la posizione della pagina non conta.
function letturaInSospeso(tab) {
  if (!tab || !sullaPaginaNata(tab)) return null;
  if (typeof tab._letturaSalvata === 'number') return tab._letturaSalvata;
  return typeof tab.restoreScrollPct === 'number' ? tab.restoreScrollPct : null;
}
// Fin dove l'utente aveva letto, o null se non si sa. Una scheda riaperta col riavvio tiene quella salvata finché lui
// non la tocca: la pagina riparte dall'inizio, o non torna al punto se è cambiata (#349.1).
function letturaNota(tab) {
  if (!tab) return null;
  const sospesa = letturaInSospeso(tab);
  if (sospesa != null) return sospesa;
  return typeof tab.scrollPct === 'number' && !tab._scrollIgnoto ? tab.scrollPct : null;
}
// Fin dove è arrivato il video o l'audio lungo della pagina, o null. Vale per la pagina su cui è stato misurato: quella
// salvata con la sessione anche dopo un gesto, perché toccare la pagina senza far ripartire il video non lo azzera.
function visioneNota(tab) {
  if (!tab) return null;
  if (typeof tab.mediaPct === 'number' && tab._mediaPer === tab.url) return tab.mediaPct;
  return typeof tab._mediaSalvata === 'number' && sullaPaginaNata(tab) ? tab._mediaSalvata : null;
}
function letturaValida(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v) : null;
}
// Una richiesta alla volta, cedendo il passo fra l'una e l'altra: una pagina che ne manda tante
// non ferma Filo. Oltre la coda si lasciano andare, e nel dubbio la scheda resta protetta.
const ricevute = [];
let leggendo = false;
function accodaRicevuta(r) {
  if (ricevute.length >= 8) return;
  // `partita`: quella di prima del gesto d'invio salvava la bozza. Un collegamento sempre aperto non la dice.
  ricevute.push({ partita: Date.now(), ...r });
  if (!leggendo) { leggendo = true; setImmediate(leggiRicevuta); }
}
function leggiRicevuta() {
  const r = ricevute.shift();
  if (!r) { leggendo = false; return; }
  try {
    const testo = testoDellaRichiesta(r);
    const type = globalThis.SN_MSG?.MSG?.FORM_SENT || 'form_sent';
    const inVista = !!(r.w._filoTabs && r.w._filoTabs.activeId === r.tab.id);
    if (testo && !r.lettura) TestoPartito.richiesta(r.tab.view.webContents.id, { testo, partita: r.partita, respinto: r.respinto === true });
    if (testo) spingiAllaScheda(r.tab.view.webContents, { type, testo, partita: r.partita, respinto: r.respinto === true, lettura: r.lettura === true }, { inVista, soloFrame: (url) => Cookies.registrableOf(url) === r.sito });
  } catch (_) {}
  setImmediate(leggiRicevuta);
}

function chiaveFrame(f) {
  try { return `${f.processId}:${f.routingId}`; } catch (_) { return ''; }
}

function origineDi(url) {
  try { return new URL(url).origin; } catch (_) { return ''; }
}

function senzaAncora(url) {
  return String(url || '').split('#')[0];
}

// Una scheda porta il nome del suo sito, o del suo file, finché la pagina non le dà il titolo vero.
function titoloInAttesa(url) {
  if (/^file:/i.test(String(url || ''))) return FileDelComputer.titoloDelFile('', url) || 'Nuova scheda';
  const host = hostOf(url);
  return host ? host.replace(/^www\./i, '') : 'Nuova scheda';
}

// §1.2 — solo schemi web: una pagina filo:// non ha un sito da tinteggiare.
function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.host || null;
  } catch (_) { return null; }
}

// Il punto dell'ultimo tasto destro, visto dal main, per chi agisce lì dopo (riquadro sotto il clic, «Ispeziona»): nelle
// schede e nella finestrella di accesso.
function segnaTastoDestro(wc, params) {
  try { wc._filoTastoDestro = { nodo: params.frame ? params.frame.frameTreeNodeId : null, x: params.x, y: params.y, alle: Date.now() }; } catch (_) {}
}

// La stessa regola per uno script dentro la pagina: dichiara `chiavePagina` lì, invece di tenerne una seconda.
const CHIAVE_PAGINA_JS = [indirizzoCanonico, senzaAncora, chiavePagina].map(String).join('\n');

module.exports = {
  CHIAVE_PAGINA_JS,
  chiavePagina,
  isWebUnsafeNav,
  isOsDelegatedScheme,
  openExternalScheme,
  invitoFermato,
  appDallaPagina,
  apriApp,
  appChieste,
  avvisaIndirizzoFermato,
  urlDellaPagina,
  fermaNavigazione,
  fermaInvitoNelRiquadro,
  permessiApriComunque,
  siteBlockSiteOf,
  indirizzoCanonico,
  sullaPaginaNata,
  letturaInSospeso,
  letturaNota,
  visioneNota,
  letturaValida,
  accodaRicevuta,
  chiaveFrame,
  origineDi,
  senzaAncora,
  titoloInAttesa,
  hostOf,
  segnaTastoDestro,
};
