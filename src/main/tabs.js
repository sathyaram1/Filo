// Le schede: ogni scheda è una WebContentsView attaccata alla finestra, sotto
// la barra della shell. Qui vivono il loro ciclo di vita, il layout, lo schermo
// intero, il proxy per scheda e le guardie sulle navigazioni.

const { WebContentsView, Menu, MenuItem, session, shell, BrowserWindow, screen, webFrameMain, webContents } = require('electron');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const Cookies = require('./services/cookies');
const { chiediAllaPagina } = require('./services/domandaAllaPagina');
const Sito = require('../shared/stessoSito');
const { spingiAllaScheda } = require('./services/impostazioniPerOrigine');
const { testoDellaRichiesta, corpoDa, LIMITE_CORPO } = require('./services/testoInviato');
const ProxyTab = require('./services/proxyTab');
const EditorDalCampo = require('./services/editorDalCampo');
const TrascrizioneYoutube = require('./services/trascrizioneYoutube');
const { registerFiloProtocolForSession } = require('./protocol');
const GeoBlock = require('./services/geoBlock');
const GeoBlockRules = require('./services/geoBlockRules');
const { installSafebrowse, avviataDa } = require('./tabs/tabSafebrowse');
const { installCategorie } = require('./tabs/tabCategorie');
const { installGeoBlock } = require('./tabs/tabGeoBlock');
const { installZoom, zoomDaTasto } = require('./tabs/tabZoom');
const { installCookies } = require('./tabs/tabCookies');
const { installRestaConnesso } = require('./tabs/tabRestaConnesso');
const Permessi = require('./services/permessiPagine');
const Sessioni = require('./services/sessioni');
// Caricati qui e non alla prima vista (#2136): una valutazione dell'ispettore (le prove) entra anche a metà del codice
// sincrono, e un modulo caricato dentro `_makeView` lì si trova ancora senza esportazioni.
const Downloads = require('./services/downloads');
const ReteDiCasa = require('./services/homeNetwork');
const FileDelComputer = require('./services/fileDelComputer');
const ErroreSenzaRete = require('./tabs/erroreSenzaRete');
const { fileDellErrore } = FileDelComputer;
const { avvisoIndirizzoFermato, avvisoSenzaRete, avvisoDallaPagina } = require('./services/indirizzoFermato');
const AperturaRifiutata = require('./services/aperturaRifiutata');
const WEB = /^(?:https?|wss?):/i;
const { navigazioneVersoFilo, paginaDeiBloccati } = require('./services/navigazioneVersoFilo');
const { paginaNonDiFilo } = require('./services/handlers/origine');
const MenuDiRiserva = require('./menuDiRiserva');
const IconaScheda = require('./services/iconaScheda');
const ChiusuraConCaselle = require('./tabs/chiusuraConCaselle');
const TestoPagina = require('./tabs/testoPagina');
const AzioniContate = require('./services/azioniContate');
const ContatoriFinestra = require('./services/contatoriFinestra');
const ContatoriHomePagina = require('./services/contatoriHomePagina');
const ContatoriSicurezza = require('./services/contatoriSicurezza');
const Strade = require('./services/contatoriStrade');
// Come si chiude una scheda (#1470) → da quale strada parte la chiusura (#1468); le altre vie non sono un gesto su una scheda.
const STRADA_DELLA_CHIUSURA = Object.freeze({
  pulsante_x: 'pulsante_scheda', clic_centrale: 'clic_centrale', ctrl_w: 'scorciatoia', barra: 'barra',
  tasto_destro_riga: 'tasto_destro_riga', tasto_destro_scheda: 'menu_scheda',
});
require('../shared/audioState');
const { audibleFromEvent } = globalThis.SN_AUDIO_STATE;
require('../shared/authPopup');
const { isAuthPopup } = globalThis.SN_AUTH_POPUP;
require('../shared/urlNav');
const { normalizeUrl, indirizzoDaCaricare, canonicalizeFiloUrl } = globalThis.SN_URL_NAV;
require('../shared/downloadTabs'); // #412/#441 — schede usa e getta dei download (logica pura)
const { decideCloseOnDownload } = globalThis.SN_DOWNLOAD_TABS;
require('../shared/tabColor');
const { compareRainbow } = globalThis.SN_TAB_COLOR;
require('../shared/tasti'); // nome E comportamento delle scorciatoie, per il sistema su cui gira
const { indiceSaltoScheda, comandoNavigazione, comandoNavigazioneFuoriDalCampo } = globalThis.SN_TASTI;
const { collegaScorciatoie, staRegistrandoTasti } = require('./shortcuts');
const { AvvisiSopraPagina } = require('./avvisiSopraPagina');
const { ConfermeSopraPagina, registraFinestraDelSito } = require('./confermeSopraPagina');
const { BarraLaterale } = require('./barraLaterale');
const { SchedeInAlto } = require('./schedeInAlto');
const RisposteInAttesa = require('./risposteInAttesa');
const { AnteprimeSchede } = require('./tabs/anteprime');
const { RiservaNuovaScheda, vistePerAnnunci, riserveDi } = require('./tabs/riservaNuovaScheda');
const VociMenuUsate = require('./services/vociMenuUsate');
const { VisiteSchede } = require('./tabs/visite');
const VisiteInAttesa = require('./tabs/visiteInAttesa');
const { CodaRiapertura, perVicinanza } = require('./tabs/codaRiapertura');
const { recuperaScheda } = require('./tabs/recuperoCrash');
const CartaAnteprima = require('./popup-anteprima');
const { AvvisoSito } = require('./avvisoSito');
const { AvvisoSchermoPieno, partiDellAvviso } = require('./avvisoSchermoPieno');
const { PropostaEmail } = require('./propostaEmail');
const { StratoDeiRiquadri } = require('./stratoDeiRiquadri');
const { StratoDelMenu } = require('./stratoDelMenu');
const Finestrelle = require('./finestrelle');
const EscAiPezziDiFilo = require('./escAiPezziDiFilo');
const Storia = require('./tabs/storia');
const Arrivo = require('./tabs/arrivoPagina');
const SchedeChiuse = require('./tabs/schedeChiuse');
const SchedeRecenti = require('./tabs/schedeRecenti');
const ElencoRecenti = require('./elencoRecenti');
const ZoomPerSito = require('./tabs/zoomPerSito');
const { ospiteDelloZoom, ospiteDelSito } = ZoomPerSito;

// Le finestre normali ne hanno una sola, come Chrome: una scheda chiusa in una finestra si riapre da un'altra.
// L'incognito ne tiene una per finestra, che muore con lei; quella normale dimentica ciò che l'archivio cancella.
const PILA_CHIUSE = SchedeChiuse.crea();
let pilaIscritta = false;
function pilaNormale() {
  const A = globalThis.SN_ARCHIVED_TABS;
  if (!pilaIscritta && A && typeof A.suUscite === 'function') {
    pilaIscritta = true;
    A.suUscite((ids) => PILA_CHIUSE.dimentica(ids));
  }
  return PILA_CHIUSE;
}

// #441 — il cursore che attraversa la pagina non è un'interazione con quella
// scheda. Tutto il resto (clic, tasti, rotella, tocco, gesti) lo è.
const HOVER_INPUT_TYPES = new Set([
  'mouseMove', 'mouseEnter', 'mouseLeave', 'pointerMove', 'pointerRawUpdate',
]);

// Per le pagine visitate (#1525) vale come gesto un input vero sulla scheda o una navigazione chiesta a Filo.
const gestoPerIlFilo = (tab) => Math.max(tab._userInputAt || 0, tab._gestoFiloAt || 0);
// Il salto dalla pagina d'errore al sito è un «Riprova» premuto se arriva entro questo tempo da un input vero (#1469).
const RIPROVA_GESTO_MS = 5_000;
// Un modulo appena inviato che la pagina prosegue da sé (un accesso che rimbalza) non si copre (#985): il dato inviato si perderebbe.
const INVIO_RECENTE_MS = 3_000;

// #514 — quanto aspettiamo la pagina prima di uscire dallo schermo intero per
// conto nostro. L'attesa serve a una cosa sola: dare alla pagina il tempo di
// dire "quell'Esc me lo sono preso io".
//
// Due tempi, perché i due casi sono diversi e mescolarli è già costato.
//  · Una pagina che RISPONDE (ha i pezzi di Filo dentro, si è presentata da
//    sola appena montata) risponde in entrambi i casi: se il tasto era suo lo
//    rivendica, se non lo era chiede lei l'uscita. Quindi qui l'attesa non è un
//    ritardo — l'uscita arriva quando arriva la sua risposta — ed è solo la
//    rete di sicurezza per il caso in cui quella risposta non arrivi MAI
//    (renderer morto, script che gira all'infinito). Larga: una pagina
//    impegnata mezzo secondo quando l'utente preme Esc rispondeva fuori tempo
//    massimo, e usciva dallo schermo intero chiudendo insieme il riquadro che
//    stava sopra — il danno di #514 da un'altra porta.
//  · Una pagina che NON risponde (il visore PDF, una pagina d'errore, una
//    scheda ancora vuota) non dirà niente per definizione: lì l'attesa è tutta
//    ritardo, e resta corta.
// In tutti e due i casi l'errore possibile è un'uscita in ritardo, mai restare
// chiusi dentro.
const ESC_ATTESA_MS = 400;
const ESC_ATTESA_PAGINA_CHE_RISPONDE_MS = 2500;

// #514 — quante volte di fila la pagina può dire "quell'Esc me lo sono preso io"
// prima che il main smetta di crederle: è la rete contro una pagina ostile, non
// il budget di chi usa Filo, che i riquadri li impila davvero (#648). Il conto
// sta qui, dove arriva l'input vero: nella pagina un evento finto lo azzerava.
const ESC_RIVENDICAZIONI_MAX = 10;

// Quanto si aspetta la conferma del sistema a un cambio di schermo intero chiesto da Filo (su Mac l'animazione dura
// quasi un secondo): oltre, l'evento della finestra è un gesto del sistema.
const ECO_FINESTRA_MS = 3000;

// #514 — la sessione è condivisa fra finestre e schede, ma "l'ultimo tasto era
// l'Esc" è della singola scheda: il gestore dei permessi deve poter risalire.
function tabDiWebContents(wc) {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (!tm || !Array.isArray(tm.tabs)) continue;
      const t = tm.tabs.find((x) => {
        const c = x && x.view && x.view.webContents;
        return c && !c.isDestroyed() && c.id === wc.id;
      });
      if (t) return t;
    }
  } catch (_) {}
  return null;
}

const tastoEsc = () => (globalThis.SN_TASTI ? globalThis.SN_TASTI.etichetta('Esc') : 'Esc');

// #514 — l'Esc NON è un gesto con cui una pagina può prendersi lo schermo: chi chiede lo schermo pieno dentro il
// proprio gestore dell'Esc lo otteneva senza un clic, e un evento di uscita non può essere il permesso per entrare.
// Microfono, fotocamera, appunti e posizione li decide l'utente (#591.1): regole in services/permessiPagine.js.
// Nasce con la sessione (#753): Electron tiene un gestore solo per sessione, e uno solo lo installa. Quelle di servizio
// le prende permessiPagine (no a tutto).
function installaPermessi(ses) {
  if (Sessioni.eDiServizio(ses)) return;
  Permessi.installa(ses, {
    prima: (wc, permission, callback, details) => {
      if (permission !== 'fullscreen') return false;
      // A schermo intero la finestrella di accesso perderebbe la barra col sito (#1066).
      if (wc && wc._filoFinestrella) { callback(false); return true; }
      const t = tabDiWebContents(wc);
      if (t && t._ultimoInputEsc) { callback(false); return true; }
      // #1526 — il frame che chiede (anche un riquadro di un altro sito): la pillola dello schermo pieno lo nomina.
      if (t) t._schermoPienoDa = { url: String((details && details.requestingUrl) || ''), alle: Date.now() };
      return false;
    },
    schedaDi: schedaPerPermessi,
    esterno: isOsDelegatedScheme,
    app: (wc, url, gesto, riquadro) => appDallaPagina(wc, url, gesto, finestraDellaPagina(wc), riquadro),
    aggiorna: (wc) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const tm = w._filoTabs;
        if (tm && Array.isArray(tm.tabs) && tm.tabs.some((x) => x && x.view && x.view.webContents === wc)) { tm._broadcast(); return; }
      }
    },
  });
}
Sessioni.allaNascita('permessi', installaPermessi);

// La domanda va alla cornice della finestra che mostra la pagina: lì la pagina non la copre e non la imita.
function schedaPerPermessi(wc) {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      const t = tm && Array.isArray(tm.tabs) && tm.tabs.find((x) => {
        const c = x && x.view && x.view.webContents;
        return c && !c.isDestroyed() && c.id === wc.id;
      });
      if (!t) continue;
      return {
        tabId: t.id,
        avvisa: (evento, dati) => {
          if (w.isDestroyed() || w.webContents.isDestroyed()) return;
          w.webContents.send(evento === 'chiedi' ? 'tabs:permesso' : 'tabs:permesso-fine', dati);
        },
      };
    }
  } catch (_) {}
  return null;
}

// #252 — pagina interna filo:// "singleton": ne ha senso UNA sola scheda alla
// volta (le liste "Aperti per dopo"/Cronologia/Archivio/Scaricamenti, le
// pagine Impostazioni, gli editor…). Riaprirla mentre è già aperta deve
// riportare l'utente sulla scheda esistente, non crearne un doppione. L'unica
// pagina filo:// NON singleton è la nuova scheda (`filo://newtab/`): di quella
// se ne vogliono quante se ne aprono. La chiave d'identità è host+path (query
// e hash esclusi: un ?highlight non rende la pagina "un'altra pagina").
function filoSingletonKey(url) {
  const s = String(url || '');
  if (!s.startsWith('filo://')) return null;
  let u;
  try { u = new URL(s); } catch (_) { return null; }
  if (u.hostname === 'newtab') return null;
  return u.hostname + u.pathname;
}

// Le pagine web girano nella sandbox di Chromium: il loro preload è page-preload.js impacchettato in un file (#834).
const { percorsoDelPreload } = require('./preloadPacchetto');
// Esito di una scheda aperta da NAVIGA (#590): quanto si aspetta, dopo l'arrivo della prima pagina,
// che la pagina si sposti da sé su un sito della lista. Tetto e margine dopo il caricamento.
const ASSESTAMENTO_MS = 1500;
const DOPO_CARICAMENTO_MS = 300;
// Dopo l'attesa, un blocco sulla stessa scheda arriva lo stesso alla chat che l'ha aperta,
// finché l'utente non la tocca e per questo tempo al massimo.
const SEGUI_APERTURA_MS = 60_000;
// Il rinvio che la pagina dichiara di sé (meta refresh), in secondi, o -1.
const RINVIO_DICHIARATO_JS = '(()=>{try{const m=document.querySelector(\'meta[http-equiv="refresh" i]\');const s=m?parseFloat(m.getAttribute("content")):NaN;return Number.isFinite(s)&&s>=0?s:-1;}catch(e){return -1;}})()';
const INTERNAL_PRELOAD = path.join(__dirname, '..', 'preload', 'internal-preload.js');
// La sessione scritta per ultima, in JSON: la chiave è una sola per tutte le finestre, quindi anche il ricordo.
let sessioneScritta = null;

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

const RIAPERTURA_ACCESSO_MS = 5000;
const MONDO_RIAPERTURA = 1003;

// Il dominio registrato, la parte che chi attacca non sceglie; una pagina scritta dal sito (about:blank, blob:) è sua.
function titoloFinestrella(url, origine = '') {
  const da = /^https?:/i.test(origine) ? origine : String(url || '');
  if (!/^https?:/i.test(da)) return da.split(/[?#]/)[0] || 'about:blank';
  return Permessi.nomeDaMostrare(da).dominio;
}

// La pagina sceglie misure e posizione, ma la finestrella sta tutta nello schermo, come in Chrome: fuori, con la barra
// del titolo, uscirebbe l'unico posto dove si legge il sito (#1066 giro 1). Windows non la rimette dentro da solo.
function dentroLoSchermo(b) {
  const a = screen.getDisplayMatching(b).workArea;
  const width = Math.min(b.width, a.width);
  const height = Math.min(b.height, a.height);
  return {
    width, height,
    x: Math.min(Math.max(b.x, a.x), a.x + a.width - width),
    y: Math.min(Math.max(b.y, a.y), a.y + a.height - height),
  };
}

// Electron passa alla finestra ogni chiave delle `features` di window.open (frame=no, fullscreen, titleBarStyle…):
// alla pagina restano solo le misure, il resto torna com'è di suo, o il titolo col sito sparirebbe (#1066).
const MISURE_FINESTRELLA = new Set(['width', 'height', 'left', 'top', 'x', 'y']);
function senzaOpzioniDellaPagina(features) {
  const via = {};
  for (const coppia of String(features || '').split(',')) {
    const chiave = coppia.split('=')[0].trim();
    if (chiave && !MISURE_FINESTRELLA.has(chiave)) via[chiave] = undefined;
  }
  return via;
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
function finestraDellaPagina(wc) {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (tm && Array.isArray(tm.tabs) && tm.tabs.some((x) => x && x.view && x.view.webContents === wc)) return w;
    }
  } catch (_) {}
  return null;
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
const APP_CHIESTA_MS = 10 * 60_000;
function chiediAppDaFilo(rawUrl, win) {
  const app = globalThis.SN_APP_ESTERNE?.appDi(rawUrl);
  if (!app || !win || win.isDestroyed?.()) return false;
  const id = randomUUID();
  appChieste.set(app.id, { id, url: app.url, app, win, alle: Date.now() });
  avvisaApp(win, `Vuoi aprire ${app.nome}?`, `app-da-filo:${app.id}`, [{ label: `Apri ${app.nome}`, apriApp: id }]);
  return true;
}
function apriAppChiesta(id, win) {
  for (const [chiave, c] of appChieste) {
    if (c.id !== id) continue;
    appChieste.delete(chiave);
    if (c.win !== win || Date.now() - c.alle > APP_CHIESTA_MS) return false;
    apriApp(c.url, c.app, win);
    return true;
  }
  return false;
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
  invitoFermato(event.url, ctx);
}

// La lista dei bloccati si salva mentre si scrive (#590.2): una riga a metà non sposta le schede aperte,
// né verso la pagina «Sito bloccato» né fuori. La seguono quando la lista sta ferma per questo tempo, o quando l'utente le guarda.
const LISTA_FERMA_MS = 3000;

// Il riordino della riapertura parte un attimo dopo che la coda ha caricato tutto (i siti a pagina unica riempiono
// il testo dopo la fine del caricamento) e quando le pagine hanno detto il loro colore: il favicon può metterci 3 s.
const TRIAGE_DOPO_CODA_MS = 1500;
// Una pagina bloccata non risponde mai alla lettura del testo: la pulizia va avanti senza il suo estratto (#1618).
const ESTRATTO_TETTO_MS = 1500;
// Lettura delle pagine più giudizio del modello: oltre, il giro finisce come giudizio mancato e la pulizia si sblocca.
const GIUDIZIO_TETTO_MS = 5 * 60_000;
const GESTI_DELLA_BARRA = new Set(['mouseDown', 'rawKeyDown', 'keyDown', 'mouseWheel', 'touchStart']);
const COLORI_TETTO_MS = 8000;
// Oltre, la pagina che arriva non è più la risposta all'invio di un modulo (#824).
const INVIO_PAGINA_MS = 120_000;
const PAGINA_DI_ACCESSO = /(?:^|[^a-z])(?:log-?in|sign-?in|accedi|accesso|auth|anmelden|connexion|iniciar-sesion)(?:[^a-z]|$)/i;
require('../shared/accessoFisso');
const { riquadroArrivato } = require('./services/riquadroArrivato');
// Un invio col testo dell'utente che il sito non ha tenuto: errore, rete caduta, o la pagina d'accesso di una sessione
// scaduta. Vale per la pagina e per i riquadri. `r`: { codice, fallito, accesso, pwPrima, prima: { dove, titolo } }.
const invioRespinto = (r) => !!r && (r.fallito || !(r.codice >= 200 && r.codice < 400) || r.accesso === true);
// Conta solo quello che nella pagina dell'invio non c'era: l'accesso fisso è in ogni pagina del sito (#824.3).
function accessoNuovo(r, p) {
  const prima = r.prima || {};
  const nuovo = (ora, era) => PAGINA_DI_ACCESSO.test(String(ora || '')) && !PAGINA_DI_ACCESSO.test(String(era || ''));
  return (!!p.pw && !r.pwPrima) || nuovo(p.dove, prima.dove) || nuovo(p.titolo, prima.titolo);
}
// La pagina che ha risposto, letta col tetto: una pagina bloccata non risponde.
async function leggiAccesso(frame) {
  if (!riquadroArrivato(frame)) return null;
  try {
    return await Promise.race([
      frame.executeJavaScript(globalThis.SN_ACCESSO_FISSO.CONTROLLA_JS, false),
      new Promise((r) => setTimeout(() => r(null), 1000)),
    ]);
  } catch (_) { return null; }
}

// webContents → sito di un «Apri comunque»: il sì vale anche per il blocco delle richieste.
const permessiApriComunque = new Map();
Cookies.permettiRichieste((d) => {
  const sito = d && d.webContentsId != null ? permessiApriComunque.get(d.webContentsId) : null;
  return !!sito && siteBlockSiteOf(d.url) === sito;
});

// Il sito su cui vale un «Apri comunque» (#590): lo stesso di un verdetto del modello (siteBlock.sitoDi).
function siteBlockSiteOf(url) {
  return require('./services/siteBlock').sitoDi(url);
}

// Una pagina di una categoria bloccata (#984) non lascia tracce: niente contatori, errori visti né notifiche contate.
function bloccoSenzaTracce(decision) {
  return !!decision && decision.reason === 'categoria';
}

// L'indirizzo chiesto e quello che arriva a will-navigate differiscono per forma («Sito.it» / «sito.it/»).
function indirizzoCanonico(url) {
  try { return new URL(String(url)).href; } catch (_) { return String(url || ''); }
}

// Altezza della sola fila di tab (tab + nuova scheda + controlli finestra),
// senza la barra indirizzi. In sync con `.tab-row { flex: 0 0 40px }` in
// src/renderer/shell.css. Quando la shell è in "chrome compatto" (fuori dalla
// home) la WebContentsView attiva parte da qui invece che da SHELL_HEIGHT.
const TAB_ROW_HEIGHT = 40;

// Pagine senza content script: qui il tasto destro apre un menu nativo, o
// resterebbe inerte (niente taglia/copia/incolla).
const NATIVE_MENU_PAGES = [
  'filo://options/', 'filo://preferences/', 'filo://security/', 'filo://history/',
  'filo://feedback/', 'filo://spellcheck/', 'filo://editor/',
  'filo://manage/',
];

// Colore di selezione del testo coerente con la palette Filo, da iniettare sui
// siti esterni. Il <link filo://style/theme.css> iniettato dal content script
// viene bloccato dalla CSP di molti siti (repubblica, reddit, youtube…), quindi
// la regola ::selection del tema non arriva mai e la selezione resta del blu di
// sistema. insertCSS() inietta a livello di user-agent e ignora la CSL della
// pagina, garantendo l'arancione Filo ovunque. Niente var() qui: i custom
// properties non si risolvono in modo affidabile dentro ::selection.
// CSS dei content script (menu tasto destro, popup, sidebar, ecc.). Sui siti
// con CSP restrittiva (YouTube, Reddit, ...) il <link filo://style/...> iniettato
// dal content script viene BLOCCATO dalla CSP della pagina: il menu Filo veniva
// creato nel DOM ma senza stile (position:static, niente sfondo/z-index) →
// invisibile, e l'utente percepiva "il tasto destro non funziona". Lo iniettiamo
// quindi anche via wc.insertCSS dal main, che ignora la CSP (come già facciamo
// per il colore della selezione). Stessa lista di page-preload.js (sentinella: contentScriptPreload.test.mjs).
const fs = require('node:fs');
const CONTENT_STYLE_FILES = [
  'theme.css', 'menu.css', 'popup.css', 'sidebar.css', 'voce.css',
  'highlight.css', 'spellcheck.css', 'feedback.css', 'redteam-attack.css',
];
let CONTENT_SCRIPT_CSS = null;
function getContentScriptCss() {
  if (CONTENT_SCRIPT_CSS !== null) return CONTENT_SCRIPT_CSS;
  const dir = path.join(__dirname, '..', 'styles');
  const parts = [];
  for (const f of CONTENT_STYLE_FILES) {
    try { parts.push(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (_) {}
  }
  CONTENT_SCRIPT_CSS = parts.join('\n');
  return CONTENT_SCRIPT_CSS;
}

// #146.1 — il colore viene dal tema; il letterale è il ripiego per il primo paint. Niente
// var() nella regola nuda: dentro ::selection non si risolve in modo affidabile.
const PAGE_SELECTION_CSS = `
::selection { background-color: rgba(196, 90, 59, 0.30) !important; }
::-moz-selection { background-color: rgba(196, 90, 59, 0.30) !important; }
[data-sn-theme] ::selection { background-color: var(--sn-selection-bg, rgba(196, 90, 59, 0.30)) !important; }
[data-sn-theme] ::-moz-selection { background-color: var(--sn-selection-bg, rgba(196, 90, 59, 0.30)) !important; }
`;

function buildNativeContextMenu(wc, params) {
  const { editFlags = {}, isEditable, selectionText, misspelledWord, dictionarySuggestions } = params;
  const menu = new Menu();
  if (misspelledWord && Array.isArray(dictionarySuggestions) && dictionarySuggestions.length) {
    for (const s of dictionarySuggestions.slice(0, 5)) {
      menu.append(new MenuItem({ label: s, click: () => wc.replaceMisspelling(s) }));
    }
    menu.append(new MenuItem({ type: 'separator' }));
  }
  const hasSel = !!(selectionText && selectionText.trim());
  if (isEditable) menu.append(new MenuItem({ label: 'Taglia', role: 'cut', enabled: !!editFlags.canCut }));
  if (isEditable || hasSel) menu.append(new MenuItem({ label: 'Copia', role: 'copy', enabled: !!editFlags.canCopy }));
  if (isEditable) menu.append(new MenuItem({ label: 'Incolla', role: 'paste', enabled: !!editFlags.canPaste }));
  if (isEditable || hasSel) {
    menu.append(new MenuItem({ type: 'separator' }));
    menu.append(new MenuItem({ label: 'Seleziona tutto', role: 'selectAll' }));
  }
  return menu.items.length ? menu : null;
}

// L'ultima volta che la scheda ha suonato (#1397): se suona ancora è adesso, non quando è partita. Chi la chiude o salva
// la sessione mentre suona la legge da qui, o perderebbe contro un video fermato dopo l'inizio della musica.
function ultimoSuono(tab) {
  if (!tab) return 0;
  return tab.audible && tab._suonaOra ? Date.now() : (tab.audioAt || 0);
}

// Lettura e visione portate da prima (sessione, archivio, copia) valgono solo sulla pagina per cui la scheda è nata:
// portata altrove senza un gesto nella pagina, quella nuova non risulta letta fin lì (#349.4). L'ancora non cambia pagina.
function sullaPaginaNata(tab) {
  return typeof tab._salvataPer === 'string' && senzaAncora(indirizzoCanonico(tab._salvataPer)) === senzaAncora(indirizzoCanonico(tab.url));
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

// Una regola sola per «suona adesso»: un lettore in corsa E il motore che lo sente, qualunque dei due arrivi per ultimo.
// Dopo una pausa breve o un cambio di brano il motore non ridice «suona» (#1686): lo stato si ricalcola a ogni evento.
function aggiornaSuono(tab) {
  const ora = !!(tab.audible && tab._mediaInCorso);
  if (ora || tab._suonaOra) tab.audioAt = Date.now();
  tab._suonaOra = ora;
}

class TabManager {
  constructor(window, shellView, { shellHeight = 88, incognito = false, partition = null } = {}) {
    this.win = window;
    this.shellView = shellView; // WebContentsView della shell — per il broadcast tabs:updated
    this.shellHeight = shellHeight;
    // Incognito: sessione effimera e nessun ripristino su disco. Lo storage
    // filo:// è già coperto a monte dall'overlay in RAM dello shim.
    this.incognito = !!incognito;
    // Finché non ha letto la sessione salvata non la scrive: chiuso Filo all'avvio, le schede di ieri si perdevano.
    this._sessioneDaLeggere = !this.incognito;
    this.partition = partition || null;
    this._zoomPerSito = this.incognito ? ZoomPerSito.crea() : ZoomPerSito.normale;
    this.tabs = []; // [{ id, view, title, url, favicon, loading, canBack, canFwd }]
    this.activeId = null;
    const schedaDavanti = () => this.tabs.find((x) => x.id === this.activeId) || null;
    this.conferme = new ConfermeSopraPagina(window, {
      sotto: () => { const t = schedaDavanti(); return (t && t.view && t.view.webContents) || null; },
      area: () => { const t = schedaDavanti(); return t && t.view ? t.view.getBounds() : null; },
      dopoInCima: () => { if (this.barra) this.barra._inCima(); },
    });
    this.visite = new VisiteSchede({ incognito: this.incognito, diario: this.incognito ? null : VisiteInAttesa });
    if (!this.incognito) VisiteInAttesa.recupera();
    this.anteprime = new AnteprimeSchede(this, {
      suNuova: (id, dato) => CartaAnteprima.precarica(window, id, dato),
      suTolte: (ids) => CartaAnteprima.dimentica(window, ids),
      suSvuotate: () => CartaAnteprima.svuota(window),
    });
    // Spenta vuol dire niente foto fin dall'avvio: la sessione riaperta aspetta di sapere com'è (#430.2).
    this._preferenzaAnteprime = this._readSettings().then((s) => this.anteprime.impostazioni(s && s.tabPreview)).catch(() => {});
    // Ctrl+Tab per uso recente (#2376): il giro fatto tenendo Ctrl, e come lo vuole l'utente.
    this._giroRecenti = SchedeRecenti.giro();
    this._ctrlTab = null;
    this._readSettings().then((s) => this.impostaCtrlTab(s && s.ctrlTab)).catch(() => {});
    // Ctrl lasciato fuori da Filo non arriva mai: il giro finisce dove era arrivato, come Alt+Tab. Un clic nella fila
    // delle schede o nella pagina durante il giro è una scelta fatta col puntatore: il giro si chiude senza cambiare.
    try {
      window.on('blur', () => this._fineGiro());
      window.webContents.on('input-event', (_e, input) => { if (input.type === 'mouseDown') this._fineGiro({ annulla: true }); });
    } catch (_) {}
    this.riserva = new RiservaNuovaScheda(this);
    // La voce più usata del menu Impostazioni, pronta solo finché il menu è aperto (#1129, preparaDalMenu).
    this.preparata = new RiservaNuovaScheda(this, { url: null, rinasce: false, variabile: 'FILO_PREPARA_IMPOSTAZIONI' });
    this._giroPreparata = 0;
    VociMenuUsate.servizio().carica().catch(() => {});
    this.codaRiapertura = new CodaRiapertura({ carica: (tab) => this._caricaRinviata(tab) });
    if (window && typeof window.once === 'function') {
      window.once('closed', () => {
        this.visite.scriviTutte();
        this.chiudiSessione(); this.anteprime.chiudi(); for (const r of riserveDi(this)) r.spegni(); this.codaRiapertura.chiudi();
        for (const t of this.tabs) FileDelComputer.revoca(t._fileConcesso);
      });
    }
    this.avvisi = new AvvisiSopraPagina(window, {
      dopoInCima: () => { if (this.propostaEmail) this.propostaEmail.inCima(); this.conferme.inCima(); if (this.strato) this.strato.inCima(); },
      alto: () => this._altezzaCornice(),
      restituisciTastiera: () => this._tastieraAllaSchedaAttiva(),
      schedaAttiva: () => {
        const t = this.tabs.find((x) => x.id === this.activeId);
        return (t && t.view) || null;
      },
      sottoIlVuoto: () => this.vistaSottoIlVuoto(),
    });
    this.barra = new BarraLaterale(window, this, { alto: () => this._altezzaCornice() });
    this.schedeInAlto = new SchedeInAlto(window, this);
    // L'email dell'account sotto il campo di accesso della scheda davanti (#1124): sopra gli avvisi, sotto la conferma.
    this.propostaEmail = new PropostaEmail(window, {
      area: (wc) => {
        const t = schedaDavanti();
        if (!t || !t.view || t.view.webContents !== wc || this._attivaNascosta) return null;
        if (this.avvisoSito.coperta() === t || (this.conferme && this.conferme.mostrata)) return null;
        const b = t.view.getBounds();
        return b.width > 0 && b.height > 0 ? b : null;
      },
      restituisci: () => this._tastieraAllaSchedaAttiva(),
      sotto: () => [...this.tabs.map((t) => t.view), this.avvisoSito.vista, this.avvisi.vista].filter(Boolean),
      dopoInCima: () => { this.conferme.inCima(); this.barra._inCima(); },
    });
    // Lo strato del menu del tasto destro (#1053): sopra tutto, grande quanto la scheda davanti.
    this.strato = new StratoDelMenu(window, {
      schedaAttiva: () => { const t = schedaDavanti(); return (t && t.view && t.view.webContents) || null; },
      area: () => {
        const t = schedaDavanti();
        return t && t.view && !this._attivaNascosta ? t.view.getBounds() : null;
      },
      scheda: (wc) => { const t = this.tabs.find((x) => x.view && x.view.webContents === wc); return t ? { id: t.id, url: t.url } : null; },
      barra: () => this.barra || null,
    });
    // I riquadri di Filo sopra un sito (#1509.1): subito sopra la loro scheda, sotto avvisi, conferme, barra e menu.
    this.riquadri = new StratoDeiRiquadri(window, {
      area: (wc) => {
        const t = schedaDavanti();
        if (!t || !t.view || t.view.webContents !== wc || this._attivaNascosta) return null;
        if (this.avvisoSito && this.avvisoSito.coperta() === t) return null;
        return t.view.getBounds();
      },
      sopraA: (wc) => { const t = this.tabs.find((x) => x.view && x.view.webContents === wc); return (t && t.view) || null; },
      scheda: (wc) => { const t = this.tabs.find((x) => x.view && x.view.webContents === wc); return t ? { id: t.id, url: t.url, title: t.title } : null; },
      tastoDellaScheda: (wc, input) => {
        const t = this.tabs.find((x) => x.view && x.view.webContents === wc);
        return !!t && (this.barra.tasto(input) || this.tastoDelBrowser(input, t));
      },
      // L'Aiuto nello strato (#1509.3) sale sopra la pila degli avvisi della barra come nella pagina.
      pronta: (v, wc) => this.avvisi.nelloStrato(v, wc),
      input: (wc, input) => { if (this.barra) this.barra.inputDa(wc, input); },
    });
    this.avvisoSito = new AvvisoSito(window, {
      schedaAttiva: () => this.tabs.find((x) => x.id === this.activeId) || null,
      scegli: (tab, scelta, dati) => {
        // «Chiedi a Filo» sull'avviso apre l'Aiuto dall'avviso (#1468).
        if (scelta === 'chiedi') Strade.misura('aiuto', 'avviso_sito', { incognito: this.incognito });
        return this._sbScelta(tab, scelta, dati);
      },
      menu: (tab) => this._sbVociMenu(tab),
      restituisciTastiera: () => this._tastieraAllaSchedaAttiva(),
      inCima: () => { if (this.barra) this.barra._inCima(); },
      cambiata: () => { if (this.barra) this.barra.aggiornaNav(); },
      input: (wc, input) => {
        if (this.barra) this.barra.inputDa(wc, input);
        if (this.schedeInAlto) this.schedeInAlto.dallaPagina(wc, input);
      },
    });
    // #1526 — chi si è preso lo schermo pieno: sopra la scheda e l'avviso del sito, sotto conferme, barra e menu.
    this.schermoPieno = new AvvisoSchermoPieno(window, {
      area: () => {
        const t = schedaDavanti();
        return t && t.view && this.contentFullscreen && !this._attivaNascosta ? t.view.getBounds() : null;
      },
      sotto: () => this.vistaSottoIlVuoto(),
      restituisciTastiera: () => this._tastieraAllaSchedaAttiva(),
      dopoInCima: () => {
        if (this.propostaEmail) this.propostaEmail.inCima();
        this.conferme.inCima();
        if (this.barra) this.barra._inCima();
        if (this.strato) this.strato.inCima();
      },
      esci: () => this.setContentFullscreen(false),
      regola: () => {
        this.setContentFullscreen(false);
        this.openTab('filo://preferences/preferences.html#sec-schermo-pieno');
      },
    });
    // §1.2 — cache del colore identità per dominio (host → 'rgb(r,g,b)'). Così
    // una nuova tab su un dominio già visto mostra subito la sua tinta, senza
    // aspettare che il content script ricalcoli.
    this._identityColorCache = new Map();
    this._attesaColori = [];
    // §2.1 — l'auto-archiviazione misura l'inattività dell'APP INTERA da qui: gesti nelle schede, scheda attivata, barra.
    this._lastAppInteractionAt = Date.now();
    try {
      this.win.webContents.on('input-event', (_e, input) => {
        const tipo = input && input.type;
        if (GESTI_DELLA_BARRA.has(tipo)) this._lastAppInteractionAt = Date.now();
        if (tipo !== 'mouseWheel' && GESTI_DELLA_BARRA.has(tipo)) this._gestoBarraAlle = Date.now();
      });
    } catch (_) {}
    this._triageRunning = false;
    if (!this.incognito) {
      // Soglia e interruttore stanno nelle preferenze e si rileggono a ogni
      // giro: un cambio deve valere senza riavviare.
      this._autoArchiveTimer = setInterval(() => {
        this._autoArchiveTick().catch(() => {});
      }, 5 * 60 * 1000);
      if (this._autoArchiveTimer.unref) this._autoArchiveTimer.unref();
    }
    // Spazio riservato in alto perché un pannello della shell resti visibile:
    // si ABBASSA la vista invece di nasconderla, o resta un'area bianca.
    this.topInset = 0;
    // Contenuto a tutto schermo: la vista attiva copre la finestra e la barra
    // resta sotto. Si esce con Esc.
    this.contentFullscreen = false;
    // Schermo pieno chiesto DALLA pagina (il pulsante di un lettore video): lì
    // l'Esc deve arrivarle, o resta convinta di essere a tutto schermo.
    this.pageFullscreen = false;
    // #514 — la deroga vale SOLO per quella scheda: un Esc da un'altra, o dalla barra, alla
    // pagina non arriverebbe mai e chiuderebbe l'utente dentro senza uscite.
    this.pageFullscreenTabId = null;
    // #514 — l'uscita in attesa: l'Esc sulla pagina è prima suo, si esce solo
    // se nessuno se l'è preso (vedi handleFullscreenEscape).
    this._escUscitaTimer = null;
    this._escRivendicazioni = 0;
    // Chrome compatto: la shell decide quando (setChromeCompact), qui se ne
    // tiene solo l'altezza per il layout.
    this.chromeCompact = false;
    this.tabRowHeight = TAB_ROW_HEIGHT;
    // I default qui ricalcano DEFAULT_SETTINGS.security: se setSecurity non
    // viene mai chiamata la protezione dev'essere comunque accesa.
    this.security = { protectIpLeak: true, blockPopups: true };
    // In 'privacy' ogni sito ha una partizione effimera; i siti fidati ne hanno
    // una isolata ma PERSISTENTE, così si resta connessi.
    this.cookieMode = Cookies.MODES.DEFAULT;
    this.trustedSites = [];
    // #151 — l'avviso sul consumo dati si dà una volta per sessione, non a ogni
    // video: ripeterlo sarebbe rumore.
    this._proxyVideoNoted = false;
    // #152 — in navigazione la decisione è SINCRONA e non può attendere lo storage: qui una
    // copia in memoria. La verità sta in SN_FILO_MEMORY.listProxyRules.
    this._proxyRules = {};
    this.loadProxyRules().catch(() => {});
    this._wireShellZoomKeys();
    for (const ev of ['minimize', 'restore', 'hide', 'show']) {
      try { this.win.on?.(ev, () => this._annunciaVista()); } catch (_) {}
    }
    // La finestra torna a disegnare: le anteprime rimaste da scattare ripartono (#430). Il fuoco copre la finestra
    // che era solo coperta da un'altra, che non avvisa quando smette di disegnare.
    for (const ev of ['restore', 'show', 'focus']) {
      try { this.win.on?.(ev, () => this.anteprime.riprendi()); } catch (_) {}
    }
  }

  // Chi guarda: la scheda attiva di una finestra né nascosta né ridotta a
  // icona. `document.hidden` in una WebContentsView non lo dice (resta falso).
  inVista(tabId) {
    if (!tabId || tabId !== this.activeId) return false;
    try {
      if (this.win.isDestroyed?.() || this.win.isMinimized?.()) return false;
      if (this.win.isVisible && !this.win.isVisible()) return false;
    } catch (_) { return false; }
    return true;
  }

  // Alle pagine filo:// che hanno cambiato stato, e solo a loro: chi legge a
  // intervalli (la Gestione) smette da nascosta e si riallinea al rientro.
  _annunciaVista() {
    for (const t of this.tabs) {
      const ora = this.inVista(t.id);
      if (t._inVista === ora) continue;
      t._inVista = ora;
      const wc = t.view?.webContents;
      // Una home che torna in vista (scheda o finestra) rivede subito batteria e rete (#873).
      if (ora) { try { globalThis.SN_SISTEMA_MAIN?.schedaDavanti?.(wc); } catch (_) {} }
      try {
        if (!wc || wc.isDestroyed?.() || !String(wc.getURL() || '').startsWith('filo://')) continue;
        wc.send('filo:broadcast', { type: 'tab_in_vista', inVista: ora });
      } catch (_) {}
    }
  }

  // Le impostazioni nuove valgono anche per le schede GIÀ aperte.
  setSecurity(security) {
    this.security = {
      protectIpLeak: security?.protectIpLeak !== false,
      blockPopups: security?.blockPopups !== false,
    };
    const cookies = security?.cookies || {};
    this.cookieMode = Cookies.getMode({ security: { cookies } });
    this.trustedSites = Cookies.getTrustedSites({ security: { cookies } });
    this._connessoImpostazioni(cookies);
    for (const tab of this.tabs) {
      this._applySecurity(tab);
    }
  }

  // Idempotente: si può richiamare quante volte serve.
  _applySecurity(tab) {
    if (tab.isInternal) return; // le pagine filo:// sono fidate, niente da limitare
    try {
      // In una scheda proxata WebRTC non deve MAI aprire UDP diretto: con STUN qualsiasi sito
      // leggerebbe l'IP vero. Non disattivabile, vince sull'impostazione dell'utente.
      // Così una pagina del computer, che non ha rete (fileDelComputer.js).
      const policy = tab.proxy || FileDelComputer.inSessioneDiFile(tab.view.webContents)
        ? 'disable_non_proxied_udp'
        : (this.security.protectIpLeak ? 'default_public_interface_only' : 'default');
      tab.view.webContents.setWebRTCIPHandlingPolicy(policy);
    } catch (_) { /* policy non supportata in qualche build */ }
  }

  // Quanta shell resta scoperta dalla vista attiva. Serve a ritagliare lo
  // scatto della barra quando si annota tutta l'app col disegno.
  topChromeHeight() {
    if (this._corniceSalita()) return 0;
    return this.chromeCompact ? this.tabRowHeight : this.shellHeight;
  }

  // A schermo intero la cornice sale, salvo con le schede scese dal bordo alto o con una domanda che aspetta sopra la
  // pagina (topInset: a schermo intero lo chiede solo una domanda): coperta dalla pagina, nessuno la vedrebbe (#2595).
  _corniceSalita() {
    return !!this.contentFullscreen && !(this.schedeInAlto && this.schedeInAlto.visibili) && !(this.topInset > 0);
  }

  setTopInset(px) {
    this.topInset = Math.max(0, Math.round(Number(px) || 0));
    this.layout();
  }

  // Idempotente; porta anche la finestra a tutto schermo di sistema, o i due
  // stati divergono. Ritorna lo stato risultante.
  setContentFullscreen(on) {
    on = !!on;    if (!on) this.schermoPieno.nascondi();
    // La modalità è cambiata: un'uscita ancora in attesa parla di un momento
    // che non c'è più.
    this.annullaUscitaSchermoIntero();
    this.azzeraRivendicazioniEsc();
    if (this.contentFullscreen === on) return on;
    this.contentFullscreen = on;
    this.schedeInAlto.azzera();
    this.strato.nascondi();
    Finestrelle.chiudiTutte(this.win);
    this.layout();
    this._allaFinestra(on);
    // Uscita per una strada diversa dall'Esc sulla pagina che aveva chiesto lo schermo pieno:
    // lei resterebbe convinta di averlo, col lettore dentro una vista tornata sotto la barra.
    if (!on && this.pageFullscreen) this._exitPageFullscreen();
    try {
      const type = globalThis.SN_MSG?.MSG?.FULLSCREEN_CHANGED || 'fullscreen_changed';
      this._broadcastToViews({ type, fullscreen: on });
      // Il quadrato fra le schede fa uscire: si chiama come l'azione, che la shell non ha (#2817.1).
      const nomeUscita = globalThis.SN_I18N?.t?.(globalThis.SN_DISPOSIZIONE_ICONE?.ICONE?.fullscreen?.uscita?.etichetta || 'menu_exit_fullscreen');
      if (this.win && !this.win.isDestroyed() && !this.win.webContents.isDestroyed()) this.win.webContents.send('filo:broadcast', { type, fullscreen: on, nomeUscita });
    } catch (_) {}
    return on;
  }

  // La finestra cambia quando il sistema conferma, e una richiesta che contraddice un cambio ancora in corso può cadere
  // (su Linux un'uscita chiesta mentre entra): si tiene l'eco atteso dell'ultima richiesta che cambia qualcosa.
  _allaFinestra(on) {
    const w = this.win;
    try {
      if (!w || w.isDestroyed() || typeof w.setFullScreen !== 'function') return;
      if (w.isFullScreen() !== on) this._ecoFinestra = { on, fino: Date.now() + ECO_FINESTRA_MS };
      w.setFullScreen(on);
    } catch (_) {}
  }

  // La finestra è entrata o uscita (window.js). L'eco di una nostra richiesta superata dalla successiva non cambia la
  // modalità: si richiede quella voluta (#1461.6). Un cambio che non abbiamo chiesto è del sistema, e si adotta.
  finestraCambiata(on) {
    const eco = this._ecoFinestra;
    const nostro = !!eco && eco.on === on && Date.now() <= eco.fino;    if (nostro) this._ecoFinestra = null;    if (this.contentFullscreen === on) { this.layout(); return; }
    if (!nostro) { this.setContentFullscreen(on); return; }
    this._allaFinestra(this.contentFullscreen);
    this.layout();
  }

  toggleContentFullscreen() {
    return this.setContentFullscreen(!this.contentFullscreen);
  }

  // Lo schermo pieno l'ha chiesto questa pagina col suo pulsante (un video): il tasto dello schermo intero
  // premuto lì è suo, come l'Esc. Da un'altra scheda o dalla barra vale il tasto di Filo.
  schermoPienoDi(wc) {
    if (!this.pageFullscreen || !wc) return false;
    const t = this.tabs.find((x) => x.id === this.pageFullscreenTabId);
    return !!(t && t.view && t.view.webContents === wc);
  }

  // Fa uscire dal fullscreen HTML5 la pagina che l'aveva chiesto, quando a
  // spegnere lo schermo intero è stato qualcun altro. Best-effort: se la scheda
  // non c'è più (chiusa, processo caduto) resta solo da dimenticarla, così la
  // deroga dell'Esc non sopravvive alla pagina che la giustificava.
  _exitPageFullscreen() {
    const owner = this.tabs.find((t) => t.id === this.pageFullscreenTabId);
    this.pageFullscreen = false;
    this.pageFullscreenTabId = null;
    if (!owner) return;
    try {
      owner.view.webContents
        .executeJavaScript('try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_) {} true', false)
        .catch(() => {});
    } catch (_) {}
  }

  // #514 — regola UNICA dell'Esc a schermo intero: premuto sulla pagina è PRIMA suo, e si
  // esce solo se nessuno se l'è preso. `tabId` null = arriva dalla barra. True = gestito.
  handleFullscreenEscape(tabId = null) {
    if (!this.contentFullscreen) return false;
    // Dalla barra, o da una scheda che non è davanti: la pagina quel tasto non
    // lo vedrà mai, quindi si decide subito.
    if (tabId == null || tabId !== this.activeId) {
      this.setContentFullscreen(false);
      return true;
    }
    // La pagina si è già presa gli ultimi Esc uno dopo l'altro, senza che
    // l'utente facesse nient'altro in mezzo: da qui in avanti non le crediamo
    // più e usciamo noi. È il tetto che nessun sito può azzerare.
    const sfiduciata = (this._escRivendicazioni || 0) >= ESC_RIVENDICAZIONI_MAX;
    // Lo schermo pieno se l'è preso la PAGINA (il pulsante del lettore video) e
    // il tasto arriva da lei. Qui il tasto NON si può lasciar passare: il
    // browser lo consuma per uscire dal suo fullscreen e il documento non lo
    // vede mai — la traccia dei tasti della pagina resta vuota — quindi ogni
    // riquadro che Filo ha aperto sopra la pagina veniva scavalcato, restava
    // aperto e la modalità se ne andava lo stesso (#514, giro 10). Ce lo
    // prendiamo noi (l'unico modo di fermare l'uscita del browser) e lo
    // consegniamo alla pagina, che poi decide con la regola di sempre.
    const nostro = this.pageFullscreen && tabId === this.pageFullscreenTabId
      ? this._inoltraEscAllaPagina(tabId)
      : false;
    // Al tetto si esce, ma il tasto resta della pagina: prendercelo lasciava
    // aperto il riquadro in cima e portava via la modalità (#514 fatto da noi).
    if (sfiduciata) this.setContentFullscreen(false);
    else this.armaUscitaSchermoIntero(tabId);
    return nostro;
  }

  // Consegna alla pagina l'Esc che il browser le avrebbe mangiato. Torna true
  // se il messaggio è partito, cioè se il tasto ce lo siamo presi noi.
  _inoltraEscAllaPagina(tabId) {
    const tab = this.tabs.find((t) => t.id === tabId);
    const wc = tab?.view?.webContents;
    if (!wc || wc.isDestroyed?.()) return false;
    const type = globalThis.SN_MSG?.MSG?.ESC_INOLTRATO || 'esc_inoltrato';
    const frame = EscAiPezziDiFilo.frameDellEsc(wc);
    try {
      if (frame && !frame.detached) frame.send('filo:broadcast', { type });
      else wc.send('filo:broadcast', { type });
    } catch (_) { return false; }
    return true;
  }

  // Solo il frame principale può chiedere l'uscita al browser: la richiesta di
  // un riquadro incorporato gliela giriamo noi.
  chiediEscAlFramePrincipale(tabId) {
    const tab = tabId != null ? this.tabs.find((t) => t.id === tabId) : null;
    const wc = tab?.view?.webContents;
    if (!wc || wc.isDestroyed?.()) return;
    const type = globalThis.SN_MSG?.MSG?.ESC_CHIEDI_TASTO || 'esc_chiedi_tasto';
    try {
      const mf = wc.mainFrame;
      if (mf && !mf.detached) mf.send('filo:broadcast', { type });
      else wc.send('filo:broadcast', { type });
    } catch (_) {}
  }

  // Lo chiama chi vede l'input VERO, mai la pagina: è ciò che rende il tetto
  // inattaccabile da un evento fabbricato.
  azzeraRivendicazioniEsc() {
    this._escRivendicazioni = 0;
  }

  // L'uscita parte solo se nessuno rivendica il tasto; quanto si aspetta
  // dipende da chi c'è dall'altra parte (ESC_ATTESA_MS).
  armaUscitaSchermoIntero(tabId = null) {
    this.annullaUscitaSchermoIntero();
    const tab = tabId != null ? this.tabs.find((t) => t.id === tabId) : null;
    const attesa = tab && tab._rispondeAllEsc
      ? ESC_ATTESA_PAGINA_CHE_RISPONDE_MS
      : ESC_ATTESA_MS;
    this._escUscitaTimer = setTimeout(() => {
      this._escUscitaTimer = null;
      if (this.contentFullscreen) this.setContentFullscreen(false);
    }, attesa);
    // Un timer non deve tenere sveglio il processo.
    try { this._escUscitaTimer.unref?.(); } catch (_) {}
  }

  // La pagina si è presentata: ha i pezzi di Filo dentro e a un Esc risponde
  // comunque, quindi da qui in poi il main la aspetta invece di uscire a tempo.
  paginaRispondeAllEsc(tabId) {
    if (tabId == null) return;
    const t = this._perScheda(tabId);
    if (t) t._rispondeAllEsc = true;
  }

  annullaUscitaSchermoIntero() {
    if (!this._escUscitaTimer) return;
    clearTimeout(this._escUscitaTimer);
    this._escUscitaTimer = null;
  }

  // Tollerante sul mittente: le schede in secondo piano il tasto non lo
  // ricevono, e un riquadro dentro un iframe parla per la sua pagina.
  escConsumato(tabId = null) {
    if (tabId != null && tabId !== this.activeId) return;
    if (this._escUscitaTimer) this._escRivendicazioni = (this._escRivendicazioni || 0) + 1;
    this.annullaUscitaSchermoIntero();
  }

  // Idempotente. La shell la richiama a ogni cambio di pagina attiva.
  setChromeCompact(on) {
    on = !!on;
    if (this.chromeCompact === on) return on;
    this.chromeCompact = on;
    this.layout();
    return on;
  }

  // #514 — a OGNI frame, non al solo principale: anche nei riquadri incorporati c'è il menu
  // del tasto destro, e lì l'Esc va deciso, o la voce di menu promette il contrario.
  _broadcastToViews(message) {
    for (const { wc, inVista } of vistePerAnnunci(this)) spingiAllaScheda(wc, message, { inVista });
  }

  // In privacy ogni sito ha la sua sessione, isolata dagli altri. Le pagine filo:// restano
  // SEMPRE su quella della finestra: lì vivono storage e protocollo.
  _partitionFor(url) {
    // Un file del computer sta nella sessione che gli tiene chiuso il resto del disco (fileDelComputer.js).
    if (/^file:/i.test(String(url || ''))) return FileDelComputer.senzaConcessione();
    if (this.incognito) {
      // In Privacy anche l'incognito tiene ogni sito per sé (#777), coi jar della sola finestra; senza, tutto insieme.
      const { partition } = Cookies.partitionForTab(url, { mode: Cookies.currentMode(true), incognito: true, finestra: this.partition });
      return partition || this.partition || null;
    }
    if (!url || url.startsWith('filo://')) return null;
    if (this.cookieMode === Cookies.MODES.PRIVACY) {
      const { partition } = Cookies.partitionForTab(url, {
        mode: this.cookieMode,
        incognito: false,
        trusted: this.trustedSites,
      });
      return partition || null;
    }
    return null;
  }

  // Una scheda proxata vive in proxy:<tabId> finché vive: partizione diversa vuol dire cookie
  // separati, quindi niente login condivisi, ed è voluto. Le filo:// restano interne.
  _partitionForTab(tab, url) {
    // Prima del proxy: un file:// fuori dalla sua sessione leggerebbe tutto il disco.
    if (/^file:/i.test(String(url || ''))) return (tab && tab._fileConcesso) || FileDelComputer.senzaConcessione();
    if (tab && tab.proxy && url && !url.startsWith('filo://')) {
      return `proxy:${tab.id}`;
    }
    return this._partitionFor(url);
  }

  _makeView(url, partition, opts = {}) {
    const webPreferences = this._preferenzeWeb(url, partition, opts);
    // `opts.webContents`: la finestra che una pagina ha aperto col clic, tenuta da lei (setWindowOpenHandler).
    // Con una finestra già nata le preferenze vanno ridate, o il preload non parte nei suoi documenti.
    const view = new WebContentsView(opts.webContents ? { webContents: opts.webContents, webPreferences } : { webPreferences });
    // Una vista che si chiude è già fuori dalla lista delle schede mentre spedisce le ultime caselle (#1775): il segno
    // la tiene di Filo fino all'ultimo messaggio (origine.js, vistaInterna).
    view.webContents._filoVistaInterna = webPreferences.preload === INTERNAL_PRELOAD;
    // #410.1 — segui gli scaricamenti anche sulle sessioni NON predefinite
    // (privacy, proxy, incognito): una sessione non agganciata scarica col
    // dialogo nativo, senza barra e senza il controllo sui programmi (#588.2).
    // L'incognito ha il suo ambito: le sue voci non vanno su disco.
    try {
      Downloads.attachSession(view.webContents.session, { scope: this.incognito ? (this.partition || 'incognito') : '' });
    } catch (_) {}
    Permessi.seguiGesti(view.webContents);
    this._seguiRifiutiDiChromium(view.webContents);
    ReteDiCasa.attach(view.webContents.session);
    return view;
  }

  _preferenzeWeb(url, partition, opts = {}) {
    const isInternal = url.startsWith('filo://');
    const webPreferences = {
      preload: isInternal ? INTERNAL_PRELOAD : percorsoDelPreload(),
      // Per le pagine interne (filo://) usiamo contextIsolation:false così
      // possiamo overwritare window.chrome direttamente — i file portati
      // dall'estensione si aspettano chrome.* in scope globale. Le pagine
      // web esterne mantengono l'isolation (codice non fidato).
      contextIsolation: !isInternal,
      // Un buco nell'isolamento di una pagina web troverebbe un processo chiuso, non Node (#834). Le pagine interne
      // si decidono a parte: il loro preload richiede ancora i moduli da disco.
      sandbox: !isInternal,
      nodeIntegration: false,
      webSecurity: true,
      // #405 — i riquadri incorporati (video, mappe, commenti, moduli) sono
      // iframe: senza questo flag il preload — e quindi TUTTO Filo (menu del
      // tasto destro, correttore, Spiegazione/Traduci, Incolla con cronologia)
      // — girava solo nel frame principale, e dentro il riquadro il tasto
      // destro non produceva nulla. Con nodeIntegrationInSubFrames il preload
      // parte in ogni sottoframe; `nodeIntegration` resta false e
      // contextIsolation true, quindi il codice della pagina (incluso quello
      // di terze parti dentro l'iframe) NON guadagna alcun accesso allo shim
      // chrome.*, che vive solo nel mondo isolato del preload; e con la
      // sandbox nemmeno quel mondo ha Node.
      // Il costo si paga solo dove serve: nei sottoframe page-preload.js
      // carica i content script alla PRIMA interazione, non al caricamento.
      ...(isInternal ? {} : { nodeIntegrationInSubFrames: true }),
      ...(partition ? { partition } : {}),
    };
    // #145 — le schede ripristinate non devono far ripartire i media da sole. Lo blocca il
    // preload perché `autoplayPolicy` non è onorato dalle WebContentsView.
    if (opts.suppressAutoplay && !isInternal) {
      webPreferences.additionalArguments = [
        ...(webPreferences.additionalArguments || []),
        '--filo-suppress-autoplay',
      ];
    }
    return webPreferences;
  }

  // `apriComunque`: la scheda non passa dalla lista dei siti bloccati per quel sito.
  // `permessoRichieste`: è un «Apri comunque» vero, e passa anche il blocco delle richieste.
  // `bloccoInPagina`: se la lista la ferma, la scheda nasce sulla pagina «Sito bloccato» invece di non nascere.
  // `adotta`: { webContents, partition, sito } della finestra che una pagina ha aperto e tiene; si carica da sé.
  // `rinvia`: la scheda dietro nasce senza caricarsi; la carica la coda della riapertura, o chi la apre (_caricaRinviata).
  // `idRimessa`: l'id che la scheda aveva prima di chiudere Filo, se nessuna lo porta già.
  // `fileDelComputer`: chi apre ha già deciso che il file locale l'ha chiesto l'utente (fileDelComputer.js).
  // `fileCome`: la concessione della scheda di un file da cui viene, se quella lo legge (FileDelComputer.concedi).
  // `fileBase`: il file da cui la scheda chiusa aveva la concessione (FileDelComputer.baseDi).
  // `mittente`: il webContents del sito che chiede l'apertura; un invito da lì vuole un gesto dell'utente (#1527).
  openTab(url = 'filo://newtab/', { activate = true, restoreScrollPct = null, restoreZoomLevel = null, suppressAutoplay = false, allowDuplicate = false, openedByLink = false, apriComunque = false, permessoRichieste = false, bloccoInPagina = false, daGesto = false, adotta = null, rinvia = false, invio = null, origine = null, azioneMisurata = null, idRimessa = null, fileDelComputer = false, fileCome = null, fileBase = null, mittente = null, dopoDi = null } = {}) {
    // #252 — INDIRIZZO UNICO per le pagine interne: riporta l'eventuale forma
    // legacy `filo://src/pages/<page>/<file>` (dallo shim getURL) alla forma
    // canonica `filo://<page>/<file>` che usa il menu. Così tutti i punti di
    // ingresso convergono su un solo URL, qualunque chiamante li apra.
    if (typeof url === 'string' && url.startsWith('filo://')) url = canonicalizeFiloUrl(url);
    // Un indirizzo nudo («sito.com/pagina», «localhost:3000», come a volte lo manda il modello) caricato così resta bianco.
    else if (typeof url === 'string') url = indirizzoDaCaricare(url);

    // Aprire una pagina di Filo è un'azione contata da qualunque strada ci si arrivi (#1461): menu, carte, barra dei
    // menu, link. Chi l'ha già aperta come gesto suo la misura lui; il ripristino apre dietro e non è un gesto.
    // Una voce del menu che apre una scheda (Cerca, Cerca l'immagine) finisce con la pagina caricata, non col clic.
    if (azioneMisurata && !AzioniContate.inCorso()) {
      const opzioni = { ...arguments[1], azioneMisurata: null };
      return AzioniContate.azione(azioneMisurata.id, () => this.openTab(url, opzioni), { incognito: this.incognito, t0: azioneMisurata.t0 });
    }
    const C = globalThis.SN_CONTATORI;
    const azionePagina = activate && !adotta && C && !AzioniContate.inCorso() ? C.azioneDiPagina(url) : '';
    if (azionePagina) {
      const opzioni = arguments[1];
      return AzioniContate.azione(azionePagina, () => this.openTab(url, opzioni), { incognito: this.incognito });
    }

    // #252 — solo per le aperture in primo piano volute dall'utente: chi chiede
    // una copia (Duplica) o apre in sottofondo vuole una scheda vera.
    if (activate && !allowDuplicate) {
      const key = filoSingletonKey(url);
      if (key) {
        const existing = this.tabs.find((t) => filoSingletonKey(t.url) === key);
        if (existing) {
          // Se differisce per query o hash si rinaviga la scheda esistente:
          // quel ?highlight è l'intento di chi ha cliccato.
          if (existing.url !== url) this.navigate(existing.id, url);
          this.activate(existing.id);
          return existing.id;
        }
      }
    }
    // SICUREZZA (#247) — un loadURL programmatico non emette will-navigate: qui convergono
    // TUTTI gli handler IPC che aprono una scheda, e il cammino IPC → file:// va tenuto chiuso.
    const fileConcesso = fileDelComputer && !adotta ? FileDelComputer.concedi(url, { come: fileCome, base: fileBase }) : null;
    if (!fileConcesso && isWebUnsafeNav(url)) {
      // mailto:/tel:/sms: → consegnati all'OS, il resto bloccato; l'invito chiesto da un sito senza gesto resta fermo.
      fermaNavigazione(url, { win: this.win, wc: mittente || null });
      return null;
    }
    const bloccata = apriComunque ? null : this._decisioneBlocco(null, url);
    if (bloccata && !bloccoInPagina) {
      FileDelComputer.revoca(fileConcesso);
      this._notifyBlocked(bloccata);
      this._contaBloccato(bloccata);
      return null;
    }
    const isInternal = url.startsWith('filo://');
    const rinviata = !!rinvia && !activate && !adotta;
    const partition = adotta ? adotta.partition : (fileConcesso || this._partitionFor(url));
    // La home già pronta (#1128) vale per la scheda che si apre davanti e non ha niente da rifare al caricamento.
    const pronta = activate && !adotta && !bloccata && restoreScrollPct == null && restoreZoomLevel == null
      ? this._prendiPronta(url, this._sessionePer(partition))
      : null;
    const id = pronta ? pronta.id : (idRimessa && !idInUso(idRimessa) ? idRimessa : randomUUID());
    const view = pronta ? pronta.vista : this._makeView(url, partition, { suppressAutoplay, webContents: adotta && adotta.webContents });

    const tab = {
      id,
      view,
      // Il nome del sito fin dalla nascita: chiusa prima che il sito risponda, la scheda si riconosce dappertutto (#2934.1).
      title: titoloInAttesa(url),
      // Finché la pagina non dà il suo, il titolo è quello di Filo: Alt+S non lo salva come titolo vero (#2934).
      _titoloInAttesa: true,
      url,
      // Il data: URL scaricato con la sessione della scheda: lo vede la barra, e salvati e archivio ne tengono la copia.
      favicon: '',
      loading: true,
      canBack: false,
      canFwd: false,
      muted: false,
      // #2086 — bloccata dall'utente: pulizie e chiusure in blocco la lasciano, i gesti a mano non la chiudono.
      // Torna con la sessione (restoreSession); un duplicato nasce sbloccato.
      bloccata: false,
      isInternal,
      openedAt: new Date().toISOString(),
      // Aperta da Filo, non dalla pagina che l'ha chiesta con window.open: per il filo è un gesto (#1525).
      _gestoFiloAt: adotta ? 0 : Date.now(),
      // Da quando c'è la pagina in vista: dopo un collegamento seguito nella stessa scheda non è più l'apertura (#826).
      // `paginaIgnota`: ci si è tornati dalla cronologia senza saperne l'ora (#826.1, src/main/tabs/arrivoPagina.js).
      paginaDal: null,
      paginaIgnota: false,
      _arrivo: Arrivo.nuovo(url),
      _salvataPer: url,
      // §2.1 segnali per la decisione di auto-archiviazione (popolati a runtime).
      lastActiveAt: activate ? Date.now() : null,
      lastInteractionAt: activate ? Date.now() : null,
      audible: false,
      scrollPct: 0,
      formDirty: false,
      // §3.1 — scroll da ripristinare (percentuale), applicato una volta a fine
      // caricamento.
      restoreScrollPct: typeof restoreScrollPct === 'number' ? restoreScrollPct : null,
      // Zoom da ripristinare in una copia (0 = 100%), una volta a fine carico.
      restoreZoomLevel: typeof restoreZoomLevel === 'number' ? restoreZoomLevel : null,
      partition,
      // La sessione del file che questa scheda ha aperto: vale finché la scheda vive (FileDelComputer.revoca).
      _fileConcesso: fileConcesso || null,
      partitionSite: isInternal ? null : (adotta && adotta.sito) || Cookies.registrableOf(url),
      // Proxy per-tab ("Apri da un altro paese"): { country, tier } finché la
      // tab è instradata da un altro paese, null altrimenti. Vedi setTabProxy.
      proxy: null,
      // #754 — banner dei cookie di questo sito: { site, rejected, hidden } (vedi tabs/tabCookies.js).
      cookieOutcome: null,
      // #145 — tab nata da un ripristino di sessione: l'autoplay resta bloccato
      // (vedi _makeView). Memorizzato sulla tab così sopravvive a _recreateView
      // (es. se la tab viene proxata alla nascita per una regola di dominio).
      suppressAutoplay: !!suppressAutoplay,
      // #441 — nata da un link target=_blank, non da un indirizzo dell'utente:
      // è la prima condizione per riconoscerla come pagina-ponte di un download.
      _openedByLink: !!openedByLink,
      // #590 — «Apri comunque» vale per quel sito dentro questa scheda: i suoi
      // link e redirect interni non vanno ribloccati a ogni passo.
      siteBlockAllowed: apriComunque ? siteBlockSiteOf(url) : null,
      // Non per la sessione ripristinata né per un duplicato: toglierebbe il blocco pubblicità al loro sito.
      _permessoRichieste: !!(apriComunque && permessoRichieste),
      // Da dove arriva la prima pagina, per il giudizio sui siti pericolosi (tabs/tabSafebrowse.js). Chi non lo dice non
      // si sa: una porta dimenticata dà «sconosciuta», mai «aperta da Filo», che per il giudice è la più rassicurante.
      _sbOrigine: origine || null,
      // La scheda il cui collegamento o modulo l'ha aperta: la risposta alla prima pagina vale anche per lei (#824.6).
      _apertaDa: (origine && origine.daScheda) || null,
      // #985 — aperta da un sito da sé: fino al primo tocco dell'utente i suoi salti sono del sito, anche col gesto ereditato.
      _catDaSito: !!(origine && origine.daSito === true),
    };

    this._wireEvents(tab);
    this._applySecurity(tab);
    // Anche la riserva, che è già figlia della finestra: aggiungerla di nuovo la porta in cima, come una vista nuova.
    this.win.contentView.addChildView(view);
    // `dopoDi`: nasce subito dopo quella scheda, già al suo posto alla prima trasmissione (#2975); sparita, in fondo.
    const dopo = dopoDi ? this.tabs.findIndex((t) => t.id === dopoDi) : -1;
    if (dopo >= 0) this.tabs.splice(dopo + 1, 0, tab);
    else this.tabs.push(tab);
    if (pronta) this._daRiserva(tab, pronta);
    // Le schede rimesse alla riapertura di Filo non sono aperte adesso: erano già aperte (#1561).
    if (!this._restoring) this._nelFilo('schedaAperta', tab, { davanti: !!activate });

    // setBounds PRIMA di loadURL: con dimensione 0x0 il compositor non alloca
    // un display surface valido e le capturePage successive falliscono.
    if (activate) {
      this.anteprime.congeda(this.tabs.find((t) => t.id === this.activeId));
      this.activeId = id;
      // Davanti senza passare da activate(): la home già pronta non naviga, e chi c'era se ne va adesso (#1468).
      Strade.misura('inVista', this, tab, url, { incognito: this.incognito });
      tab.activateSeq = this._nextActivationSeq();
      this.layout();
    } else {
      this.anteprime.nataDietro(tab);
      // Scheda in SECONDO PIANO (#376): non ruba il primo piano. layout() le dà
      // bounds {0,0,0,0} — senza questa chiamata la view appena creata resta con
      // i bounds di default e può disegnarsi sopra la scheda attiva (stesso
      // motivo per cui _recreateView chiama layout() anche sulle non attive).
      // NB: NON chiamiamo setVisible(false): per Chromium la scheda resta
      // "visibile" (grande 0×0) e può quindi far partire i media da sola — è
      // ciò che rende utile aprire in sottofondo un brano o una radio. La
      // visibilità viene poi normalizzata al primo cambio di scheda (activate).
      this.layout();
    }
    if (daGesto) Permessi.ereditaGesto(view.webContents);
    if (rinviata) tab._rinviata = true;
    else if (bloccata) this._mostraPaginaBloccata(tab, url, bloccata);
    // #985 — una scheda che un sito apre da sé verso un sito sconosciuto nasce coperta, finché il modello decide.
    else if (!adotta && !pronta && !invio && origine && origine.daSito === true && this._catCopriPrima(tab, url)) {
      AzioniContate.scheda(view.webContents);
    }
    // `invio`: i dati di un modulo da mandare con l'apertura (un invio fermato dall'avviso e confermato, #965).
    else if (!adotta && !pronta) {
      AzioniContate.scheda(view.webContents);
      view.webContents.loadURL(url, invio && Array.isArray(invio.data) ? {
        postData: invio.data,
        extraHeaders: `Content-Type: ${invio.contentType || 'application/x-www-form-urlencoded'}${invio.boundary ? `; boundary=${invio.boundary}` : ''}`,
      } : undefined);
    }
    // La pagina che l'ha aperta può chiuderla (window.close): la scheda se ne va con lei. Si confronta la vista, non il
    // webContents, che a distruzione avvenuta la vista non dà più; una vista ricreata no (#2659).
    if (adotta) {
      const wc = view.webContents;
      AzioniContate.scheda(wc);
      wc.once('destroyed', () => setImmediate(() => { if (this.tabs.includes(tab) && tab.view === view) this.closeTab(tab.id, { daSola: true, sblocca: true }); }));
      wc.on('did-start-navigation', (e) => this._chiestaPerNome(tab, wc, e));
    }
    if (activate) {
      // Riaffermo la visibilità su tutti i tab dopo loadURL.
      for (const t of this.tabs) t.view.setVisible?.(this._visibile(t));
      // Una home che si carica si prende la tastiera da sola, anche dalla barra (Ctrl+T, «+»); quella pronta è già
      // carica e la riceve qui, o quello che si scrive subito resta alla barra (#1128).
      if (pronta && !this.win.isDestroyed() && this.win.isFocused()) {
        try { view.webContents.focus(); } catch (_) {}
      } else this._tastieraAllaSchedaAttiva();
    }
    // #152 — born proxied: se il dominio ha una regola persistente, la scheda
    // nasce instradata da quel paese (ricrea la view nella partition proxata).
    if (!bloccata && !rinviata) this._maybeApplyDomainRule(tab, url);
    this._broadcast();
    this.riserva.prepara(pronta && pronta.daRiserva === this.riserva ? { fra: 0 } : undefined);
    return id;
  }

  // La pagina già pronta per `url`, staccata dalla sua riserva, o null.
  _prendiPronta(url, ses) {
    for (const r of riserveDi(this)) {
      const presa = r.prendi(url, ses);
      if (presa) return { ...presa, daRiserva: r };
    }
    return null;
  }

  // All'apertura di un menu (#1129): prepara nascosta la voce più scelta fra le sue pagine di Filo, se non è già una
  // scheda; la scelta la consegna (openTab), la chiusura senza sceglierla la butta. `voci` come le riceve il menu.
  preparaDalMenu(menu, voci) {
    if (this.preparata.spenta || !this.win || this.win.isDestroyed()) return false;
    const pagine = (Array.isArray(voci) ? voci : [])
      .filter((e) => e && !e.disabled && !e.action && typeof e.url === 'string' && /^filo:\/\//i.test(e.url));
    const candidati = pagine.map((e) => canonicalizeFiloUrl(e.url));
    const i = pagine.findIndex((e) => e.predefinita === true);
    const url = VociMenuUsate.servizio().piuUsata(menu, candidati, i >= 0 ? candidati[i] : '');
    if (!url || !filoSingletonKey(url) || this.tabs.some((t) => filoSingletonKey(t.url) === filoSingletonKey(url))) {
      this.preparata.scarta(this.preparata.url);
      return false;
    }
    if (!this.preparata.preparaSubito(url)) return false;
    // Chi sceglie la voce la prende subito dopo la chiusura, nello stesso giro: la si butta al giro dopo, e solo se
    // nessun'altra apertura del menu l'ha fatta sua intanto.
    const giro = ++this._giroPreparata;
    require('./popup-menu').quandoChiuso(this.win, () => setImmediate(() => {
      if (this._giroPreparata === giro) this.preparata.scarta(url);
    }));
    return true;
  }

  // Una scheda nata in attesa si carica una volta sola, dalla prima strada che ci arriva; la lista dei siti
  // bloccati si guarda adesso, perché può essere cambiata mentre aspettava.
  _caricaRinviata(tab) {
    if (!tab || !tab._rinviata || !this.tabs.includes(tab)) return false;
    tab._rinviata = false;
    tab._gestoFiloAt = Date.now();
    let wc;
    try { wc = tab.view.webContents; if (wc.isDestroyed()) return false; } catch (_) { return false; }
    const url = tab.url;
    const bloccata = this._decisioneBlocco(tab, url);
    const paese = tab._paeseInAttesa;
    tab._paeseInAttesa = null;
    if (bloccata) this._mostraPaginaBloccata(tab, url, bloccata);
    // Riaperta dietro da un altro paese: la prima richiesta parte già da lì (la vista ricreata carica l'indirizzo).
    else if (paese) this.setTabProxy(tab.id, paese.country, { tier: paese.tier, conseguenza: true }).catch(() => {});
    else {
      Promise.resolve(wc.loadURL(url)).catch(() => {});
      this._maybeApplyDomainRule(tab, url);
    }
    return true;
  }

  // Caricata da un'altra strada (un indirizzo nuovo, la vista ricreata): alla coda non tocca più.
  _rinviataPresa(tab) {
    if (!tab || !tab._rinviata) return;
    tab._rinviata = false;
    this.codaRiapertura.togli(tab);
  }

  // Gli eventi del caricamento la riserva li ha già avuti da sola: la scheda parte da dove è arrivata la pagina, con
  // quello che la pagina ha detto di sé intanto (colore, risposta all'Esc).
  _daRiserva(tab, pronta) {
    const wc = tab.view.webContents;
    try {
      // Prima del <title> Chromium dà l'indirizzo come titolo: lì resta quello di ogni scheda nuova.
      const titolo = wc.getTitle();
      if (titolo && titolo !== wc.getURL() && !/^filo:/i.test(titolo)) tab.title = titolo;
      tab.loading = wc.isLoading();
    } catch (_) {}
    Object.assign(tab, pronta.campi);
    let qui = '';
    try { qui = wc.getURL(); } catch (_) {}
    this._misuraStoria(tab, wc, qui);
    if (pronta.icone) this._aggiornaIcona(tab, wc, pronta.icone);
  }

  // Una scheda che c'è, o la riserva che lo diventerà con questo id: quello che la pagina dice di sé vale per tutte e due.
  _perScheda(id) {
    const tab = id ? this.tabs.find((t) => t.id === id) : null;
    if (tab) return tab;
    for (const r of riserveDi(this)) { const c = r.campiPer(id); if (c) return c; }
    return null;
  }

  // La sessione di una partizione come la vede una vista nata lì (null è quella di sempre).
  _sessionePer(partition) {
    try { return partition ? session.fromPartition(partition) : session.defaultSession; } catch (_) { return null; }
  }

  // Chi ha aperto una scheda per seguirne il percorso (l'accesso a Google, #1123) riceve i suoi indirizzi e la sua
  // chiusura, anche attraverso le viste ricreate. `fn(evento, dati)`; null smette.
  sorveglia(id, fn) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return false;
    tab._sorvegliante = typeof fn === 'function' ? fn : null;
    this._persistSession();
    return true;
  }

  // Aperta, chiusa, portata davanti: il filo lo sa da qui, chiunque l'abbia chiesto (#1561).
  _nelFilo(cosa, tab, opzioni = {}) {
    try { require('./services/accaduti')[cosa](tab, { ...opzioni, incognito: this.incognito }); } catch (_) {}
  }

  _avvisaSorvegliante(tab, evento, dati = {}) {
    const fn = tab && tab._sorvegliante;
    if (!fn) return;
    // Chiusa mentre Filo la seguiva: è un passaggio, e l'archivio non la deve riaprire.
    if (evento === 'chiusa') { tab._sorvegliante = null; tab._passaggio = true; }
    try { fn(evento, dati); } catch (_) {}
  }

  // `daPagina`: l'ha chiesta un sito (link, modulo, script), non Filo (barra, home, cronologia, avanti e indietro, le
  // sue pagine). `rimando`: un redirect di una navigazione già avvisata. `inPagina`: stesso documento.
  // `_percorsoVerso`: dove sta andando, prima che la pagina arrivi.
  _seguiPercorso(tab, wc) {
    const avvisa = (e, url, inPagina, principale, rimando) => {
      if (!principale || !url) return;
      tab._percorsoVerso = url;
      const daPagina = /^https?:/i.test(avviataDa(e));
      this._avvisaSorvegliante(tab, 'naviga', { url, daPagina, rimando, inPagina: !!inPagina });
    };
    try {
      wc.on('did-start-navigation', (e, url, inPagina, principale) => avvisa(e, url, inPagina, principale, false));
      wc.on('did-redirect-navigation', (e, url, inPagina, principale) => avvisa(e, url, inPagina, principale, true));
      wc.on('did-fail-load', (_e, code, _desc, url, principale) => {
        if (principale && code !== -3) this._avvisaSorvegliante(tab, 'fallita', { url, code });
      });
    } catch (_) {}
  }

  // Una scheda aperta da Filo per un passaggio (la pagina d'accesso) se ne va senza finire nell'archivio.
  chiudiDiServizio(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return false;
    tab._sorvegliante = null;
    return this._dropTab(tab);
  }

  // `via`: come la si chiude, per i contatori della finestra (#1470). `daSola`: chiusa senza che la persona o la pulizia
  // l'abbiano chiesto (la pagina stessa, un'estensione, un crash).
  // `strada`: da dove parte la chiusura fra le strade delle azioni (#1468), quando `via` non lo dice.
  // `sblocca`: chiude anche una scheda bloccata (#2086); senza, la bloccata resta e l'avviso offre «Sblocca e chiudi».
  closeTab(id, { via = 'altro', daSola = false, strada = '', sblocca = false } = {}) {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const tab = this.tabs[idx];
    if (tab.bloccata && !sblocca) { this._avvisaBloccata(tab); return; }
    ContatoriFinestra.misura('chiusa', tab, via, { incognito: this.incognito });
    const s = strada || STRADA_DELLA_CHIUSURA[via];
    if (s) Strade.misura('azione', 'closeTab', s, { incognito: this.incognito });
    this._smontaScheda(tab, { daSola });
    this.tabs.splice(idx, 1);
    if (this.activeId === id) {
      // Si torna alla PENULTIMA scheda guardata, non a quella a sinistra: è quella che l'utente
      // si aspetta. Se nessuna è mai stata attivata vale l'adiacente.
      const next = this._mostRecentlyActiveTab() || this.tabs[idx] || this.tabs[idx - 1];
      this._chiusaOra = tab;
      if (next) this.activate(next.id);
      else this.openTab('filo://newtab/'); // niente tab → nuovo newtab
      this._chiusaOra = null;
    }
    this._broadcast();
  }

  // Più schede in un colpo, dalla chat (#413): come closeTab per ognuna, con una sola attivazione alla fine, così una
  // scheda che sta per chiudersi non si carica solo per passarci sopra. Le bloccate qui sono già state scelte apposta
  // (CHIUDI_SCHEDE per numero, a costo 2): chi sceglie gli id le toglie dalle chiusure in blocco. Torna gli id chiusi.
  chiudiSchede(ids, { via = 'chat' } = {}) {
    const prese = new Set(Array.isArray(ids) ? ids : []);
    const chiuse = this.tabs.filter((t) => prese.has(t.id));
    if (!chiuse.length) return [];
    const eraAttiva = chiuse.some((t) => t.id === this.activeId);
    const strada = via === 'chat' ? 'chat' : STRADA_DELLA_CHIUSURA[via];
    if (strada) Strade.misura('azione', 'closeTab', strada, { incognito: this.incognito });
    this._segnaGruppo(chiuse);
    for (const tab of chiuse) {
      ContatoriFinestra.misura('chiusa', tab, via, { incognito: this.incognito });
      this._smontaScheda(tab, via === 'chat' ? { motivo: 'filo' } : {});
    }
    this.tabs = this.tabs.filter((t) => !prese.has(t.id));
    if (eraAttiva) {
      const next = this._mostRecentlyActiveTab() || this.tabs[0];
      if (next) this.activate(next.id);
      else this.openTab('filo://newtab/');
    }
    this._broadcast();
    return chiuse.map((t) => t.id);
  }

  // A «chiudile tutte» chiesto in chat (#413) restano le bloccate (#2086), il testo scritto e non inviato e i siti
  // tenuti sempre aperti: la funzione che torna dice 'bloccata', 'testo', 'sempre' o '' (si chiude).
  async motiviPerRestare() {
    await this._caricaSempreAperte();
    return (tab) => {
      if (!tab) return '';
      if (tab.bloccata) return 'bloccata';
      if (tab.formDirty || this._invioNonTenuto(tab)) return 'testo';
      return this._sempreAperta(tab) ? 'sempre' : '';
    };
  }

  // #2086 — blocca o sblocca. Torna lo stato nuovo, o null se la scheda non c'è (o non si blocca: le pagine di servizio).
  bloccaScheda(id, on) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || tab._sorvegliante) return null;
    const v = on === true;
    if (tab.bloccata !== v) {
      tab.bloccata = v;
      this._broadcast();
    }
    return v;
  }

  // Un gesto di chiusura su una bloccata (clic centrale, Ctrl+W, la pagina, un'estensione): resta, e lo si dice.
  _avvisaBloccata(tab) {
    try {
      this.win.webContents.send('shell:toast', {
        text: 'Scheda bloccata',
        opts: { tipo: 'scheda_bloccata', unica: `scheda-bloccata:${tab.id}`, actions: [{ label: 'Sblocca e chiudi', sbloccaEChiudi: tab.id }] },
      });
    } catch (_) {}
  }

  // Quello che ogni chiusura chiesta fa a una scheda prima di toglierla dall'elenco.
  _smontaScheda(tab, { daSola = false, motivo = '' } = {}) {
    const id = tab.id;
    this._recentiSenza(id);
    Strade.misura('chiusa', this, tab);
    this._avvisaSorvegliante(tab, 'chiusa');
    ContatoriHomePagina.misura('proposteVia', tab._proposte);
    this._nelFilo('schedaChiusa', tab);
    EditorDalCampo.schedaChiusa(id);
    try { globalThis.SN_OSSERVA_MAIN?.schedaChiusa(id); } catch (_) {}
    // Se la scheda che se ne va è quella che aveva chiesto il fullscreen al
    // sito (Ctrl+W funziona anche a tutto schermo), lo schermo intero resterebbe
    // acceso con la deroga dell'Esc appesa a una pagina che non esiste più:
    // nessun tasto ne uscirebbe. Spegniamolo insieme a lei (#514).
    if (this.pageFullscreenTabId === id) {
      this.pageFullscreen = false;
      this.pageFullscreenTabId = null;
      this.setContentFullscreen(false);
    }
    // Un'attesa rivolta a questa scheda non ha più nessuno che risponda.
    this.annullaUscitaSchermoIntero();
    // §3.1/§4 — chiudere è archiviare: i metadati si salvano PRIMA di
    // distruggere la vista, o non c'è più niente da leggere.
    this._archiveClosedTab(tab, 'manual', { daSola, motivo, voce: this._ricordaChiusa(tab) });
    ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
    FileDelComputer.revoca(tab._fileConcesso);
    try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
    ChiusuraConCaselle.chiudi(tab.view.webContents);
  }

  // Contatore crescente invece di Date.now(): due attivazioni possono cadere
  // nello stesso millisecondo, e l'ordine deve restare deciso.
  _nextActivationSeq() {
    this._activationSeq = (this._activationSeq || 0) + 1;
    return this._activationSeq;
  }

  _mostRecentlyActiveTab() {
    let best = null;
    for (const t of this.tabs) {
      if (!t.activateSeq) continue;
      if (!best || t.activateSeq > best.activateSeq) best = t;
    }
    return best;
  }

  // #185 — la chat di Filo vive in una scheda interna, quindi «la scheda su cui agire» non
  // può essere l'attiva: se è interna si prende l'ultima pagina web guardata.
  _activeWebTab() {
    const active = this.tabs.find((t) => t.id === this.activeId);
    if (active && !active.isInternal) return active;
    let best = null;
    for (const t of this.tabs) {
      if (t.isInternal || !t.activateSeq) continue;
      if (!best || t.activateSeq > best.activateSeq) best = t;
    }
    return best;
  }

  // insertCSS ignora la CSP del sito. Le chiavi restano sulla scheda per poter tornare
  // indietro; una navigazione le azzera da sé.
  async applyPageStyle(css, tabArg = null) {
    if (!css || typeof css !== 'string') return { ok: false, reason: 'empty-css' };
    const tab = tabArg || this._activeWebTab();
    if (!tab || !tab.view || !tab.view.webContents) return { ok: false, reason: 'no-web-tab' };
    try {
      // La Promise va ATTESA: senza, si memorizzerebbe la promessa al posto
      // della chiave e il ripristino non troverebbe niente da togliere.
      const key = await tab.view.webContents.insertCSS(css);
      (tab._filoStyleKeys || (tab._filoStyleKeys = [])).push(key);
      return { ok: true, key, tabId: tab.id };
    } catch (e) {
      console.warn('[Filo] applyPageStyle fallita', e?.message || e);
      return { ok: false, reason: 'insert-failed' };
    }
  }

  // #185 — se si può cambiare lo stile si deve poter tornare indietro.
  async clearPageStyle(tabArg = null) {
    const tab = tabArg || this._activeWebTab();
    if (!tab || !tab.view || !tab.view.webContents) return { ok: false, reason: 'no-web-tab' };
    const keys = tab._filoStyleKeys || [];
    let removed = 0;
    for (const k of keys) {
      try { await tab.view.webContents.removeInsertedCSS(k); removed += 1; } catch (_) { /* chiave stale dopo reload */ }
    }
    tab._filoStyleKeys = [];
    return { ok: true, removed };
  }

  // L'ordine non tocca il layout delle viste native: conta solo per lo snapshot
  // e per la sessione salvata. Ritorna true se è cambiato.
  // `trascinata: false` per chi sposta da sé (una scheda riaperta al suo posto): i contatori contano solo la persona.
  moveTab(id, toIndex, { trascinata = true } = {}) {
    const from = this.tabs.findIndex((t) => t.id === id);
    if (from < 0) return false;
    let to = Math.round(Number(toIndex));
    if (!Number.isFinite(to)) return false;
    to = Math.max(0, Math.min(this.tabs.length - 1, to));
    if (from === to) return false;
    const [tab] = this.tabs.splice(from, 1);
    this.tabs.splice(to, 0, tab);
    if (trascinata) {
      ContatoriFinestra.misura('trascinata', this, Math.abs(to - from));
      this._spostataAManoAlle = Date.now();
    }
    this._broadcast();
    return true;
  }

  // Resta una scheda vuota: la finestra non si chiude da sé. Le bloccate restano, come a ogni chiusura in blocco (#2086).
  closeAllTabs() {
    const restano = this.tabs.filter((t) => t.bloccata);
    if (restano.length) {
      this.chiudiSchede(this.tabs.filter((t) => !t.bloccata).map((t) => t.id), { via: 'chiudi_tutto' });
      return;
    }
    this._fineGiro({ annulla: true });
    this._segnaGruppo(this.tabs);
    for (const tab of this.tabs) {
      ContatoriFinestra.misura('chiusa', tab, 'chiudi_tutto', { incognito: this.incognito });
      this._avvisaSorvegliante(tab, 'chiusa');
      this._nelFilo('schedaChiusa', tab);
      this._archiveClosedTab(tab, 'manual', { voce: this._ricordaChiusa(tab) }); // §3.1 — anche "chiudi tutto" archivia
      ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
      FileDelComputer.revoca(tab._fileConcesso);
      try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
      ChiusuraConCaselle.chiudi(tab.view.webContents);
    }
    this.tabs = [];
    this.activeId = null;
    this.openTab('filo://newtab/');
  }

  // §3.1 — non bloccante: la chiusura non aspetta l'archivio. NON archivia
  // incognito (§5), pagine interne e nuova scheda: non sono cose da ritrovare.
  // `motivo` e `giro` (#884): chi l'ha chiusa, per ritrovarla in chat («quelle che ha archiviato la pulizia»).
  _archiveClosedTab(tab, reason = 'manual', { daSola = false, voce = null, motivo = '', giro = '' } = {}) {
    try {
      if (!tab || this.incognito || tab._passaggio) return;
      const Archive = globalThis.SN_ARCHIVED_TABS;
      if (!Archive) return;
      const url = this._indirizzoDaRicordare(tab);
      if (!url || tab.isInternal || url.startsWith('filo://')) return;
      // Un file del computer si archivia per tornare (Ctrl+Shift+T dopo un riavvio, «riaprimi il report»), ma il suo
      // contenuto non va al modello che arricchisce l'archivio: lo legge solo chi lo chiede.
      const file = FileDelComputer.inSessioneDiFile(tab.view && tab.view.webContents) && /^file:/i.test(url);
      if (!file && !/^https?:\/\//i.test(url)) return;
      const coOpenUrls = this.tabs
        .filter((t) => t.id !== tab.id && t.url && /^https?:\/\//i.test(t.url))
        .map((t) => t.url);
      const testo = file ? Promise.resolve('') : this._testoAllaChiusura(tab);
      const archiviata = Promise.resolve(
        Archive.archive({
          url,
          title: tab.title || url,
          // I byte che la scheda ha già scaricato con la sua sessione, proxy compreso: l'archivio ne tiene la copia (#1273).
          favicon: tab.favicon || '',
          // Senza, l'icona che la pagina dichiarava: il riordino la chiede quando il sito torna (#1273.11).
          ...(tab.favicon ? {} : { faviconDaChiedere: require('./services/iconeVecchie').dichiarataDa(tab, url) }),
          identityColor: tab.identityColor || null,
          openedAt: tab.openedAt || null,
          closedAt: new Date().toISOString(),
          reason: reason || 'manual',
          ...(daSola ? { chiusaDaSola: true } : {}),
          ...(motivo ? { motivo } : {}),
          ...(giro ? { giro } : {}),
          ...(tab._gruppoChiusura ? { gruppo: tab._gruppoChiusura } : {}),
          ...(ultimoSuono(tab) > 0 ? { audioAt: new Date(ultimoSuono(tab)).toISOString() } : {}),
          ...(file && FileDelComputer.baseDi(tab._fileConcesso, url) ? { fileBase: FileDelComputer.baseDi(tab._fileConcesso, url) } : {}),
          storia: this._storiaDaConservare(tab),
          coOpenUrls,
          scrollPosition: letturaNota(tab),
          // La location si salva, o riaprendo dall'archivio la scheda
          // rinascerebbe diretta invece che dal paese scelto.
          proxy: tab.proxy && tab.proxy.country
            ? { country: tab.proxy.country, tier: tab.proxy.tier || null }
            : null,
        }),
      );
      archiviata.then((entry) => {
        if (voce && this._pilaChiuse().archiviata(voce, entry) && entry) this._contaTornata(entry);
      }).catch(() => {});
      const title = tab.title || '';
      // §3.1/§3.2 — in sottofondo: la chiusura non deve aspettare un LLM.
      Promise.all([archiviata, testo]).then(([entry, content]) => {
        if (!entry || !entry.id || file) return;
        try { globalThis.SN_TAB_ENRICH && globalThis.SN_TAB_ENRICH(entry.id, { title, content: content || '', url }); } catch (_) {}
      }).catch(() => {});
    } catch (_) { /* l'archiviazione non deve mai bloccare la chiusura */ }
  }

  // In archivio va la pagina com'è alla chiusura, anche se carica ancora o lo script l'ha riscritta dopo il caricamento
  // (#1216.1, #1812): la vista si chiude a lettura finita (col tetto di ChiusuraConCaselle); il testo del caricamento
  // resta il ripiego.
  _testoAllaChiusura(tab) {
    const wc = tab.view && tab.view.webContents;
    let url = '';
    try { url = wc && !wc.isDestroyed() ? wc.getURL() || '' : ''; } catch (_) { url = ''; }
    if (!wc || tab.isInternal || !/^https?:\/\//i.test(url)) return Promise.resolve(tab.contentExtract || '');
    ChiusuraConCaselle.segna(wc, true, 'testo', () => {});
    let tetto = null;
    // Una pagina bloccata non risponde mai: l'arricchimento parte lo stesso, col ripiego.
    const scaduto = new Promise((ok) => { tetto = setTimeout(() => ok(null), 3000); });
    return Promise.race([TestoPagina.leggi(wc, TestoPagina.TETTO, { subito: true }), scaduto])
      .then((r) => (r && r.testo) || tab.contentExtract || '', () => tab.contentExtract || '')
      .finally(() => { clearTimeout(tetto); ChiusuraConCaselle.segna(wc, false, 'testo'); });
  }

  // ─── riaprire le schede chiuse (Ctrl/Cmd+Shift+T, #1476) ─────────────────
  _pilaChiuse() {
    if (!this.incognito) return pilaNormale();
    if (!this._pilaIncognito) this._pilaIncognito = SchedeChiuse.crea();
    return this._pilaIncognito;
  }

  // Prima che la scheda esca dalla fila: il suo posto e la sua cronologia servono a riaprirla com'era.
  _ricordaChiusa(tab) {
    if (!tab) return null;
    const indice = SchedeChiuse.posto(this.tabs, tab, (t) => t._inUscita);
    tab._inUscita = true;
    if (tab._gruppoChiusura) tab._gruppoChiusura.posto = indice;
    if (tab._passaggio) return null;
    const url = this._indirizzoDaRicordare(tab);
    let storia = null;
    try { storia = Storia.conserva(tab.storia, this._vociDellaVista(tab), 'stessa', url); } catch (_) {}
    if (!SchedeChiuse.daRicordare(url, storia)) return null;
    let zoom = null;
    try { zoom = tab.view.webContents.getZoomLevel() || null; } catch (_) {}
    return this._pilaChiuse().ricorda({
      url,
      indice,
      storia,
      zoom,
      scroll: letturaNota(tab),
      proxy: tab.proxy && tab.proxy.country ? { country: tab.proxy.country, tier: tab.proxy.tier || null } : null,
      colore: tab.identityColor || null,
      // Titolo e icona: una scheda riaperta dietro, che non si carica finché non la si guarda, si riconosce lo stesso.
      titolo: tab.title || '',
      ...(/^data:image\//.test(tab.favicon || '') ? { icona: tab.favicon } : {}),
      ...(ultimoSuono(tab) > 0 ? { audioAt: ultimoSuono(tab) } : {}),
      ...(tab._gruppoChiusura ? { gruppo: tab._gruppoChiusura } : {}),
      ...(FileDelComputer.baseDi(tab._fileConcesso, url) ? { fileBase: FileDelComputer.baseDi(tab._fileConcesso, url) } : {}),
    });
  }

  // Più schede chiuse da un gesto solo tornano insieme con una pressione (#2376): prima di chiuderle.
  _segnaGruppo(chiuse) {
    if (!Array.isArray(chiuse) || chiuse.length < 2) return;
    const id = randomUUID();
    chiuse.forEach((t, n) => { t._gruppoChiusura = { id, n, posto: -1, seq: t.activateSeq || 0 }; });
  }

  // Riapre una scheda chiusa com'era: indirizzo, scroll, zoom e paese; dalla pila anche posto e cronologia.
  // Una porta sola per la scorciatoia, la barra dei menu e la ricerca del filo (REOPEN_ARCHIVED_TAB).
  // `activate: false` per chi ne riporta più d'una insieme (il «Riapri» della pulizia).
  // `fileDelComputer`: la voce viene dalla pila o dall'archivio, dove un file c'è solo se l'utente l'aveva aperto.
  // `rinvia`: dietro e senza caricarsi finché non la si guarda (le sorelle di un gruppo, #2376), paese compreso.
  async riapri(voce, { activate = true, fileDelComputer = false, rinvia = false } = {}) {
    const url = voce && typeof voce.url === 'string' ? voce.url : '';
    if (!url) return null;
    const prima = new Set(this.tabs.map((t) => t.id));
    // Per il giudizio sui siti la riapertura è di Filo (#814), e ogni sua porta è un comando dell'utente (#814.12).
    const id = this.openTab(url, {
      activate,
      rinvia,
      fileDelComputer,
      fileBase: fileDelComputer && typeof voce.fileBase === 'string' ? voce.fileBase : null,
      restoreScrollPct: typeof voce.scroll === 'number' ? voce.scroll : null,
      restoreZoomLevel: typeof voce.zoom === 'number' && voce.zoom ? voce.zoom : null,
      origine: { tipo: 'filo', gesto: true },
    });
    // Una pagina di Filo già aperta riporta lì (#252): quella scheda non prende posto né cronologia della chiusa.
    const tab = id && !prima.has(id) ? this.tabs.find((t) => t.id === id) : null;
    if (!tab) return id;
    const s = voce.storia;
    if (s && (s.prima.length || s.dopo.length)) tab.storia = { prima: s.prima.slice(), dopo: s.dopo.slice() };
    if (voce.colore) this.setTabIdentityColor(id, voce.colore);
    if (tab._rinviata) {
      if (voce.titolo) tab.title = voce.titolo;
      if (/^data:image\//.test(voce.icona || '')) tab.favicon = voce.icona;
    }
    // Tornata aperta resta la musica che suonava: «rimettimi la musica» riprende lei, non ne riapre una copia (#1686).
    if (voce.audioAt > 0 && !(tab.audioAt >= voce.audioAt)) tab.audioAt = voce.audioAt;
    if (Number.isInteger(voce.indice) && voce.indice >= 0) this.moveTab(id, voce.indice, { trascinata: false });
    // La scheda era instradata da un altro paese: rinasce passando dallo stesso.
    if (voce.proxy && voce.proxy.country) {
      if (tab._rinviata) tab._paeseInAttesa = { country: voce.proxy.country, tier: voce.proxy.tier || undefined };
      else try { await this.setTabProxy(id, voce.proxy.country, { tier: voce.proxy.tier || undefined, conseguenza: true }); } catch (_) {}
    }
    return id;
  }

  // La più recente, poi quella prima; finita la pila di questa sessione si scende nell'archivio delle schede chiuse.
  // `tasto`: il tasto che l'ha chiesta (#1468), per sapere se la scheda riaperta era quella che si voleva.
  // Torna l'id di quella davanti; tutte le strade (tasto, menu, chat, la Z del doppio Ctrl) passano di qui.
  async riapriChiusa({ tasto = '' } = {}) {
    return (await this.riapriChiuse({ tasto })).id;
  }

  // Come `riapriChiusa`, con tutte quelle tornate: un gruppo chiuso da un gesto solo torna intero (#2376). { id, ids }.
  async riapriChiuse({ tasto = '' } = {}) {
    const pila = this._pilaChiuse();
    const dallaPila = pila.prendiGruppo();
    let voci = dallaPila;
    if (!voci.length) {
      const e = await this._chiusaDallArchivio();
      voci = e ? await this._gruppoDallArchivio(e) : [];
    }
    if (!voci.length) {
      try {
        this.win.webContents.send('shell:toast', { text: 'Nessuna scheda chiusa da riaprire', opts: { unica: 'nessuna-chiusa', tipo: 'nessuna_chiusa' } });
      } catch (_) {}
      return { id: null, ids: [] };
    }
    const davanti = SchedeChiuse.davantiFra(voci);
    const ids = [];
    let idDavanti = null;
    // Dalla chiusa per ultima: ognuna rientra al posto che aveva fra quelle rimaste, e la fila torna com'era.
    for (const v of voci) {
      const opts = v === davanti ? {} : { activate: false, rinvia: true };
      const id = dallaPila.length ? await this._riapriDallaPila(v, opts) : await this.riapriDallArchivio(v, opts);
      if (!id) continue;
      ids.push(id);
      if (v === davanti) idDavanti = id;
    }
    // Davanti quella guardata per ultima; se non è tornata, l'ultima riaperta.
    const id = idDavanti || ids[ids.length - 1] || null;
    if (id && id !== this.activeId && this.tabs.some((t) => t.id === id)) this.activate(id);
    if (tasto && id) Strade.misura('attesa', this.tabs.find((t) => t.id === id), tasto, { incognito: this.incognito });
    return { id, ids };
  }

  // Le sorelle d'archivio di `e` chiuse dallo stesso gesto, dalla chiusa per ultima.
  async _gruppoDallArchivio(e) {
    if (!SchedeChiuse.gruppoDi(e)) return [e];
    const A = globalThis.SN_ARCHIVED_TABS;
    try { return this._pilaChiuse().gruppoDallArchivio(await A.listMeta(), e); } catch (_) { return [e]; }
  }

  // Se `riapriChiusa` ridarebbe qualcosa adesso: la voce «Riapri scheda chiusa» è spenta senza (#1695).
  async ciSonoChiuse() {
    return this._pilaChiuse().quante > 0 || !!(await this._chiusaDallArchivio());
  }

  async _chiusaDallArchivio() {
    const A = !this.incognito && globalThis.SN_ARCHIVED_TABS;
    if (!A) return null;
    try { return this._pilaChiuse().dallArchivio(await A.listMeta()); } catch (_) { return null; }
  }

  // ─── «rimettimi la musica» (#1397) ──────────────────────────────────────
  // La scheda chiusa che ha suonato per ultima, dalla pila di questa sessione o dall'archivio: { voce | archivio, at, titolo,
  // url }, o null.
  async ultimaChiusaCheSuonava() {
    const pila = this._pilaChiuse();
    const v = pila.ultimaCheSuonava();
    let e = null;
    const A = !this.incognito && globalThis.SN_ARCHIVED_TABS;
    if (A) {
      try { e = pila.dallArchivio(await A.listMeta(), { suonata: true }); } catch (_) {}
    }
    const ta = e ? Date.parse(e.audioAt) : -Infinity;
    if (v && v.audioAt >= ta) return { voce: v, at: v.audioAt, titolo: v.titolo || '', url: v.url };
    return e ? { archivio: e, at: ta, titolo: e.title || '', url: e.url } : null;
  }

  // Riapre quella scelta da ultimaChiusaCheSuonava, dietro: chi ascolta non perde la pagina che ha davanti.
  async riapriCheSuonava(scelta) {
    if (scelta && scelta.voce) {
      const v = this._pilaChiuse().riprendi(scelta.voce);
      return v ? this._riapriDallaPila(v, { activate: false }) : null;
    }
    if (!scelta || !scelta.archivio) return null;
    return this.riapriDallArchivio(scelta.archivio, { activate: false });
  }

  // La scheda aperta sulla stessa pagina di una chiusa: una chiusa già tornata non si riapre una seconda volta (#1686).
  // «Stessa pagina» è quella dei doppioni del riordino: una regola sola.
  apertaCon(url) {
    const pagina = globalThis.SN_TAB_TRIAGE.normalizeForDedup;
    const p = pagina(url);
    return p ? this.tabs.find((t) => pagina(t.url) === p) || null : null;
  }

  // Fa ripartire l'audio della scheda: la carica se era rinviata e preme play sul lettore fermo, anche dentro un
  // riquadro, finché la pagina non ne mostra uno o scade `tetto`. 'suona', 'nessuno' o 'bloccato' (rifiutato dalla pagina).
  async riprendiAudio(id, { tetto = 12_000 } = {}) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return 'nessuno';
    if (tab._rinviata) this._caricaRinviata(tab);
    const fine = Date.now() + tetto;
    let esito = 'nessuno';
    while (this.tabs.includes(tab)) {
      esito = await premiPlay(tab.view.webContents);
      if (esito !== 'nessuno' || Date.now() >= fine) break;
      await new Promise((r) => setTimeout(r, 600));
    }
    return esito;
  }

  // Ferma ogni lettore che suona nella scheda, anche dentro un riquadro: quanti ne ha fermati.
  async pausaAudio(id) {
    const tab = this.tabs.find((t) => t.id === id);
    let wc = null;
    try { wc = tab && tab.view.webContents; } catch (_) {}
    if (!wc || wc.isDestroyed()) return 0;
    let riquadri = [];
    try { riquadri = wc.mainFrame ? wc.mainFrame.framesInSubtree : []; } catch (_) {}
    let n = 0;
    for (const f of riquadri) {
      if (!riquadroArrivato(f)) continue;
      try { n += Number(await f.executeJavaScript(PREMI_PAUSA_JS, false)) || 0; } catch (_) {}
    }
    return n;
  }

  // #884 — riaperta una scheda chiusa, la sua pagina c'è ancora? 'ok', 'sparita' (404, 410, server in errore, rete)
  // o 'attesa' se dopo `tetto` non si sa ancora.
  esitoRiapertura(id, { tetto = 15_000 } = {}) {
    const tab = this.tabs.find((t) => t.id === id);
    let wc = null;
    try { wc = tab && tab.view.webContents; } catch (_) {}
    if (!wc || wc.isDestroyed()) return Promise.resolve('attesa');
    return new Promise((resolve) => {
      let timer = null;
      const fine = (esito) => {
        clearTimeout(timer);
        try { wc.removeListener('did-navigate', arrivata); wc.removeListener('did-fail-load', fallita); } catch (_) {}
        resolve(esito);
      };
      const arrivata = (_e, url, codice) => {
        if (/^filo:/i.test(String(url || ''))) return;
        const c = Number(codice) || 0;
        fine(c === 404 || c === 410 || c >= 500 ? 'sparita' : 'ok');
      };
      const fallita = (_e, codice, _d, _u, principale) => { if (principale && codice !== -3) fine('sparita'); };
      timer = setTimeout(() => fine('attesa'), tetto);
      wc.on('did-navigate', arrivata);
      wc.on('did-fail-load', fallita);
    });
  }

  // Una scheda d'archivio tornata, da qualunque strada: si conta fra le riaperte, e Ctrl/Cmd+Shift+T non la ridà.
  // Sentinella: tests/tab-browser-shortcuts.spec.mjs.
  tornata(e) {
    if (!e || typeof e.id !== 'string' || this.incognito) return;
    this._pilaChiuse().segnaRiaperta(e.id);
    this._contaTornata(e);
  }

  // Riapre com'era una voce dell'archivio, da ogni porta (Ctrl/Cmd+Shift+T, il filo della home, la chat, la musica).
  // Segnata prima, perché un secondo gesto non la ridia; contata solo se la scheda nasce, altrimenti torna riapribile.
  async riapriDallArchivio(e, opts = {}) {
    if (!e || typeof e.url !== 'string') return null;
    const pila = typeof e.id === 'string' && !this.incognito ? this._pilaChiuse() : null;
    if (pila) pila.segnaRiaperta(e.id);
    let id = null;
    try { id = await this.riapri(SchedeChiuse.daArchivio(e), { ...opts, fileDelComputer: true }); } catch (_) {}
    if (pila && id) this._contaTornata(e);
    else if (pila) pila.annullaRiaperta(e.id);
    return id;
  }

  // Lo stesso per una voce già uscita dalla pila (`prendi`, `riprendi`): se la scheda non nasce, la sua copia
  // nell'archivio torna riapribile.
  async _riapriDallaPila(v, opts = {}) {
    let id = null;
    try { id = await this.riapri(v, { ...opts, fileDelComputer: true }); } catch (_) {}
    if (id && v.voceArchivio) this._contaTornata(v.voceArchivio);
    else if (!id && v.archivio) this._pilaChiuse().annullaRiaperta(v.archivio);
    return id;
  }

  // Chi apre un indirizzo che è quello di una scheda chiusa (la chat, un collegamento del filo della home) la riapre,
  // con la sua cronologia nella scheda `id` appena nata (#2886.3).
  async tornataPerIndirizzo(url, id = null) {
    const A = !this.incognito && globalThis.SN_ARCHIVED_TABS;
    if (!A || !url) return;
    try {
      const e = await A.ultimaPer(url);
      this.tornata(e);
      const tab = e && id ? this.tabs.find((t) => t.id === id) : null;
      const storia = tab ? SchedeChiuse.daArchivio(e).storia : null;
      // Solo su una scheda che non ha ancora una strada sua: una già aperta e usata tiene la propria.
      if (!storia || (tab.storia && (tab.storia.prima.length || tab.storia.dopo.length))) return;
      if (this._vociDellaVista(tab).voci.length <= 1) tab.storia = storia;
    } catch (_) {}
  }

  // Ogni strada che riporta una voce d'archivio passa di qui: il segno sul disco tiene la scelta oltre il riavvio.
  _contaTornata(e) {
    if (e && typeof e.id === 'string') {
      try { Promise.resolve(globalThis.SN_ARCHIVED_TABS?.update(e.id, SchedeChiuse.segnoTornata())).catch(() => {}); } catch (_) {}
    }
    ContatoriFinestra.misura('riapertaDallArchivio', e);
    try { globalThis.SN_CONTATORI_MAIN?.riaperta(e, { incognito: false }); } catch (_) {}
  }

  // Ctrl/Cmd+L: l'indirizzo si scrive nel campo della home, la barra degli indirizzi non c'è. Già sulla home non la
  // ricarica, che butterebbe via quello che c'è scritto: dà il fuoco al campo col testo selezionato, come un browser.
  // Sentinella: tests/tab-browser-shortcuts.spec.mjs.
  // `tasto`: Ctrl/Cmd+L premuto (#1468), per sapere se la home era quella che si voleva. Rende la scheda della home.
  async vaiAScrivereUnIndirizzo(id, { tasto = '' } = {}) {
    const home = await this._vaiAScrivere(id);
    if (tasto && home) Strade.misura('attesa', this.tabs.find((t) => t.id === home), tasto, { incognito: this.incognito });
    return home;
  }

  async _vaiAScrivere(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return this.openTab('filo://newtab/');
    let sullaHome = false;
    if (/^filo:\/\/newtab\//.test(String(tab.url || '')) && !tab.loading) {
      try {
        tab.view.webContents.focus();
        sullaHome = await tab.view.webContents.executeJavaScript(
          "(()=>{const i=document.getElementById('input');if(!i||i.disabled||!i.offsetParent)return false;i.focus();i.select();return true;})()",
          false,
        ) === true;
      } catch (_) {}
    }
    if (sullaHome) return tab.id;
    // Il testo scritto e non inviato vive solo in quella pagina, e Indietro non lo rimette: la home si apre accanto.
    if (this._testoNonInviato(tab)) return this.openTab('filo://newtab/');
    this.navigate(tab.id, 'filo://newtab/');
    return tab.id;
  }

  // Lo stato vive sulla SCHEDA, non sul WebContents: deve sopravvivere a una
  // ricreazione della vista.
  setMuted(id, muted) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab.muted = !!muted;
    try { tab.view.webContents.setAudioMuted(tab.muted); } catch (_) {}
    this._broadcast();
  }

  toggleMute(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    this.setMuted(id, !tab.muted);
  }

  // ─── proxy per-tab ("Apri da un altro paese", vedi proxy-per-tab-spec.md) ──

  // «Apri da un altro paese» esiste solo con un fornitore: ogni porta della
  // funzione (chat, regole, livello 2 del riconoscimento) chiede qui (#771).
  async proxyAvailable() {
    return ProxyTab.isConfigured(await this._readSettings());
  }

  // Instrada la tab attraverso un endpoint nel paese richiesto. La tab viene
  // ricreata nella partition dedicata proxy:<tabId> (cookie jar separato dal
  // resto del browser) con il proxy applicato alla sua session; la scelta vive
  // finché vive la tab. `tier` è 'datacenter' (default) o 'residential'.
  // Instradata entra nel filo da qui, com'è andata, chiunque l'abbia chiesto (#1561): il menu della scheda, la proposta
  // sulla pagina bloccata, Filo da sé (`daSola`). Non con `conseguenza`: una regola per sito, una scheda riaperta com'era.
  async setTabProxy(id, country, { tier, daSola, conseguenza = false } = {}) {
    const r = await this._instradaScheda(id, country, { tier });
    if (!conseguenza && !(r && r.error === 'no_tab')) {
      const esito = r && r.ok ? { eseguita: true } : { eseguita: false, errore: (r && r.error) || 'non riuscito' };
      const paese = (r && r.country) || (typeof country === 'string' ? country : undefined);
      try { require('./services/accaduti').azioneDalPunto('PROXY_TAB', paese ? { country: paese } : {}, esito, { incognito: this.incognito, daSola }); } catch (_) {}
    }
    return r;
  }

  async _instradaScheda(id, country, { tier } = {}) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return { ok: false, error: 'no_tab' };
    let settings = null;
    try { settings = await this._readSettings(); } catch (_) {}
    // Senza paese vale l'ultima location usata. Un paese esplicito ma non
    // valido è un ERRORE: mai instradare in silenzio verso un altro.
    const p = (settings && settings.proxy) || {};
    const code = country
      ? ProxyTab.normalizeCountry(country)
      : (ProxyTab.normalizeCountry(p.lastCountry) || ProxyTab.normalizeCountry(p.defaultCountry) || 'us');
    if (!code) return { ok: false, error: 'bad_country' };
    const resolved = await ProxyTab.resolveSentito(code, { tier, settings });
    // Ogni instradamento, da qualunque strada (blocco per paese, proposta, menu, chat, regola del sito): riuscito o no (#1469).
    const conta = (ok) => this._contaNavigazione((N) => N.proxy(code, resolved ? resolved.tier : tier, ok));
    if (!resolved) { conta(false); return { ok: false, error: 'not_configured' }; }
    const partition = `proxy:${tab.id}`;
    // Sessione effimera (niente 'persist:'). setProxy va ATTESO prima di creare
    // la vista, o le prime richieste partono dirette.
    // Le protezioni le dà il punto di nascita; da una finestra incognito segue le impostazioni dell'incognito.
    const crea = () => session.fromPartition(partition);
    const ses = this.incognito ? Sessioni.diIncognito(crea, this.partition) : crea();
    // Senza filo:// qui la pagina d'errore non si carica e un proxy muto lascia la scheda vuota.
    if (!ses.protocol.isProtocolHandled('filo')) registerFiloProtocolForSession(ses);
    try {
      await ses.setProxy({
        proxyRules: resolved.proxyRules,
        ...(resolved.bypassRules ? { proxyBypassRules: resolved.bypassRules } : {}),
      });
    } catch (e) {
      conta(false);
      return { ok: false, error: 'proxy_failed' };
    }
    await ProxyTab.registraRete(partition, ses, resolved);
    tab.proxy = { country: code, tier: resolved.tier };
    // La ricreazione applica anche l'anti-leak WebRTC. Vale pure per il cambio
    // paese: stessa partizione, proxy aggiornato, ricarica dal nuovo endpoint.
    this._recreateView(tab, tab.url || 'filo://newtab/');
    try { globalThis.SN_STORAGE?.updateSettings?.({ proxy: { lastCountry: code } }); } catch (_) {}
    conta(true);
    return { ok: true, country: code, tier: resolved.tier };
  }

  clearTabProxy(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return { ok: false, error: 'no_tab' };
    if (!tab.proxy) return { ok: true };
    try { require('./services/accaduti').azioneDalPunto('RIMUOVI_PROXY', { country: tab.proxy.country }, { eseguita: true }, { incognito: this.incognito }); } catch (_) {}
    tab.proxy = null;
    ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
    this._recreateView(tab, tab.url || 'filo://newtab/');
    return { ok: true };
  }

  // #152 — ritorna quante schede ha riportato in diretta.
  clearAllProxies() {
    let n = 0;
    for (const t of this.tabs) {
      if (t.proxy) { this.clearTabProxy(t.id); n += 1; }
    }
    return n;
  }

  // In caso d'errore si tiene la copia precedente: meglio regole vecchie che
  // nessuna regola.
  async loadProxyRules() {
    try {
      const FM = globalThis.SN_FILO_MEMORY;
      this._proxyRules = (FM && (await FM.listProxyRules())) || {};
    } catch (_) {
      this._proxyRules = this._proxyRules || {};
    }
    return this._proxyRules;
  }

  // SINCRONO: lo chiama will-navigate, dove non si può attendere lo storage.
  _ruleForUrl(url) {
    return ProxyTab.regolaPer(url, this._proxyRules);
  }

  // NON blocca la navigazione: senza un fornitore configurato la pagina resta diretta, mai
  // una scheda appesa per un proxy che non c'è. Incognito escluso: niente persistenza.
  _maybeApplyDomainRule(tab, url) {
    if (!tab || this.incognito) return false;
    const rule = this._ruleForUrl(url);
    if (!rule || !rule.country) return false;
    const code = ProxyTab.normalizeCountry(rule.country);
    if (!code) return false;
    if (tab.proxy && tab.proxy.country === code) return false; // già a posto
    tab.url = url; // setTabProxy ricrea la view su tab.url attraverso l'endpoint
    this.setTabProxy(tab.id, code, { tier: rule.tier || undefined, conseguenza: true }).catch(() => {});
    return true;
  }

  // `domain` si riduce al dominio registrabile, la STESSA chiave che usa il
  // confronto in navigazione: con un'altra la regola non scatterebbe mai.
  async setDomainProxyRule(country, { domain } = {}) {
    // Una regola che non potrà mai instradare niente è una promessa falsa.
    if (!(await this.proxyAvailable())) return { ok: false, error: 'not_configured' };
    const code = ProxyTab.normalizeCountry(country);
    if (!code) return { ok: false, error: 'bad_country' };
    const src = String(domain || '');
    const dom = src ? Cookies.registrableOf(/:\/\//.test(src) ? src : `https://${src}`) : null;
    if (!dom) return { ok: false, error: 'no_domain' };
    const FM = globalThis.SN_FILO_MEMORY;
    if (FM) await FM.setProxyRule(dom, { country: code });
    await this.loadProxyRules();
    // Subito anche alle schede già aperte: una regola che vale solo la prossima
    // volta sembra non aver funzionato.
    for (const t of this.tabs) {
      if (t.isInternal || !/^https?:\/\//i.test(t.url || '')) continue;
      if (Sito.voceSalvata(t.url, [dom]) !== dom) continue;
      if (t.proxy && t.proxy.country === code) continue;
      try { await this.setTabProxy(t.id, code, { conseguenza: true }); } catch (_) {}
    }
    return { ok: true, domain: dom, country: code };
  }

  // Non tocca le schede già instradate: toglie solo l'automatismo futuro.
  async removeDomainProxyRule({ domain } = {}) {
    const src = String(domain || '');
    const url = /:\/\//.test(src) ? src : `https://${src}`;
    const dom = src ? (Sito.voceSalvata(url, Object.keys(this._proxyRules || {})) || Cookies.registrableOf(url)) : null;
    if (!dom) return { ok: false, error: 'no_domain' };
    const FM = globalThis.SN_FILO_MEMORY;
    if (FM) await FM.removeProxyRule(dom);
    await this.loadProxyRules();
    return { ok: true, domain: dom };
  }


  async _readSettings() {
    try { return await globalThis.SN_STORAGE?.getSettings?.(); } catch (_) { return null; }
  }

  async _autoArchiveTick() {
    if (this.incognito || this._triageRunning) return;
    const s = await this._readSettings();
    const aa = s && s.autoArchive;
    if (!aa || !aa.enabled || !aa.onIdle) return;
    const hours = Number(aa.idleHours) > 0 ? Number(aa.idleHours) : 6;
    if (Date.now() - this._lastAppInteractionAt < hours * 3600 * 1000) return;
    await this.runAutoTriage({ trigger: 'idle' });
    // Senza questo il giro ripartirebbe subito, all'infinito.
    this._lastAppInteractionAt = Date.now();
  }

  // Mai chiuse dalla pulizia, qualunque cosa decida il modello: l'attiva, quella con audio,
  // quella di un sito tenuto sempre aperto, quella con testo scritto e non inviato (#824, spec §2.1), la bloccata (#2086).
  _intoccabileDalTriage(tab) {
    return tab.id === this.activeId || !!tab.bloccata || this._sempreAperta(tab) || this._qualcosaDaPerdere(tab);
  }

  _testoNonInviato(tab) {
    return !!tab.formDirty || this._invioNonTenuto(tab);
  }

  // Una ricarica decisa da Filo, non chiesta, non tocca una scheda così: il passaggio di «Resta connesso» e la
  // ricarica dopo la finestrella d'accesso la saltano (#759.2, #1629).
  _qualcosaDaPerdere(tab) {
    return !!tab && (!!tab.audible || this._testoNonInviato(tab));
  }

  // Un modulo col testo dell'utente mandato cambiando pagina: se il sito risponde con un errore, non
  // risponde o chiede di accedere, il testo vive solo nella pagina di prima (Indietro lo rimette).
  _dopoInvio(tab, url, httpResponseCode) {
    const NE = globalThis.SN_NET_ERROR;
    const paginaErrore = !!(NE && NE.isErrorPageUrl && NE.isErrorPageUrl(url));
    if (tab._invioPagina && Date.now() - tab._invioPagina < INVIO_PAGINA_MS) {
      tab._invioRespinto = {
        codice: Number(httpResponseCode) || 0, fallito: !!tab._invioFallito, accesso: null, caricata: false,
        pwPrima: !!tab._invioPwPrima, prima: tab._invioDa || null,
      };
    } else if (paginaErrore && tab._invioRespinto && tab._invioFallito) {
      // La pagina d'errore di Filo arriva con una navigazione sua, dopo quella fallita.
      tab._invioRespinto.fallito = true;
    } else {
      tab._invioRespinto = null;
    }
    tab._invioPagina = 0;
    tab._invioFallito = false;
    tab._invioPwPrima = false;
    tab._invioDa = null;
    // I riquadri se ne vanno col documento, e con loro le pagine di prima dei loro invii.
    tab._inviiRiquadri = null;
    tab._respintiRiquadri = null;
  }

  _invioNonTenuto(tab) {
    if (tab._respintiRiquadri && [...tab._respintiRiquadri.values()].some(invioRespinto)) return true;
    return invioRespinto(tab._invioRespinto);
  }

  // Un modulo col testo dell'utente mandato da un riquadro (anche di un altro sito): la risposta cambia pagina al
  // riquadro, e la si riconosce dal riquadro o dall'indirizzo del modulo (#824.4).
  _invioDaRiquadro(tab, azione, frame, { pwPrima = false, titolo = '' } = {}) {
    const url = senzaAncora(indirizzoCanonico(azione));
    if (!/^https?:\/\//i.test(url)) return;
    let nodo = null;
    let dove = '';
    try { nodo = frame.frameTreeNodeId ?? null; } catch (_) {}
    try { dove = new URL(frame.url).pathname; } catch (_) {}
    const adesso = Date.now();
    const inv = (tab._inviiRiquadri || []).filter((x) => adesso - x.at < INVIO_PAGINA_MS && !(x.url === url && x.nodo === nodo));
    inv.push({ at: adesso, url, nodo, pwPrima: pwPrima === true, prima: { dove, titolo: String(titolo || '') } });
    tab._inviiRiquadri = inv.slice(-10);
  }

  // Un errore, la rete caduta o la pagina d'accesso tengono il testo solo nella pagina di prima del riquadro (Indietro lo
  // rimette); un'altra pagina del riquadro, o il riquadro tolto, lo portano via. L'accesso lo legge _ricontrollaModuli.
  _rispostaDelRiquadro(tab, nodo, url, codice, fallito = false) {
    const u = senzaAncora(url);
    const adesso = Date.now();
    const inv = (tab._inviiRiquadri || []).filter((x) => adesso - x.at < INVIO_PAGINA_MS);
    const i = inv.findIndex((x) => (nodo != null && x.nodo === nodo) || x.url === u);
    const respinti = tab._respintiRiquadri || new Map();
    if (i >= 0) {
      const [x] = inv.splice(i, 1);
      const k = nodo != null ? nodo : x.nodo;
      respinti.set(k, { url: u, codice, fallito, accesso: null, pwPrima: !!x.pwPrima, prima: x.prima || null });
    } else if (nodo != null && respinti.has(nodo) && respinti.get(nodo).url !== u && !/^chrome-error:/i.test(String(url || ''))) {
      respinti.delete(nodo);
    }
    tab._inviiRiquadri = inv.length ? inv : null;
    tab._respintiRiquadri = respinti.size ? respinti : null;
  }

  // La pulizia decide da cosa c'è nei campi adesso, non da cosa c'era: ogni scheda
  // lo riconferma frame per frame (un campo svuotato dopo l'invio, un riquadro
  // sparito, un editor che ha messo il testo dopo l'ultimo segnale).
  async _ricontrollaModuli() {
    let chiesto = false;
    for (const tab of this.tabs) {
      let frames = [];
      try { frames = tab.view.webContents.mainFrame.framesInSubtree || []; } catch (_) {}
      // Senza l'elenco dei frame non si toglie niente: nel dubbio la scheda resta protetta.
      if (!frames.length) continue;
      const vivi = new Set(frames.map(chiaveFrame));
      for (const k of [...(tab._moduli || [])]) if (!vivi.has(k)) tab._moduli.delete(k);
      for (const k of [...(tab._impronte ? tab._impronte.keys() : [])]) if (!vivi.has(k)) tab._impronte.delete(k);
      tab.formDirty = !!(tab._moduli && tab._moduli.size);
      if (tab._respintiRiquadri) {
        const nodi = new Set(frames.map((f) => { try { return f.frameTreeNodeId; } catch (_) { return null; } }));
        for (const k of [...tab._respintiRiquadri.keys()]) if (k != null && !nodi.has(k)) tab._respintiRiquadri.delete(k);
        if (!tab._respintiRiquadri.size) tab._respintiRiquadri = null;
      }
      // Il sito che a sessione scaduta rimanda all'accesso risponde come a un invio riuscito: nella pagina e nei riquadri.
      const inv = tab._invioRespinto;
      if (inv && inv.accesso === null && !invioRespinto(inv)) {
        const p = await leggiAccesso(tab.view.webContents.mainFrame);
        if (p) inv.accesso = accessoNuovo(inv, p);
      }
      for (const [nodo, r] of tab._respintiRiquadri || []) {
        if (r.accesso !== null || invioRespinto(r)) continue;
        const f = frames.find((x) => { try { return x.frameTreeNodeId === nodo; } catch (_) { return false; } });
        const p = f ? await leggiAccesso(f) : null;
        if (p) r.accesso = accessoNuovo(r, p);
      }
      // Le impronte del documento di prima: la pagina nuova può mostrare il testo mandato al server.
      const impronte = tab._improntePrima || [];
      spingiAllaScheda(tab.view.webContents, { type: globalThis.SN_MSG?.MSG?.FORM_RECHECK || 'form_recheck', impronte }, { inVista: tab.id === this.activeId });
      chiesto = true;
    }
    if (chiesto) await new Promise((r) => setTimeout(r, 400));
  }

  // Candidati archiviabili: schede web + pagine interne EFFIMERE (home/nuova
  // scheda, impostazioni). Prima erano esclusi TUTTI i filo:// interni, quindi
  // il riordino poteva chiudere un sito (es. YouTube) ma mai le impostazioni
  // aperte o le home duplicate. (Incognito è escluso a monte.)
  _triageCandidates(trigger, dal) {
    return this.tabs.filter((t) => this._delGiro(t, trigger, dal));
  }

  // Vale alla partenza e di nuovo alla risposta del modello (#349.2): una scheda chiusa, o ripresa in mano da `dal`
  // (alla riapertura: da quando Filo si è riaperto), è del lavoro di adesso, e la pulizia non la tocca né la conta.
  _delGiro(t, trigger, dal) {
    if (!this.tabs.includes(t) || this._intoccabileDalTriage(t)) return false;
    if (t.lastInteractionAt >= dal) return false;
    // La pulizia decisa della riapertura è per la sessione di prima: una scheda nata dopo non è sua (#349).
    if (trigger === 'reopen' && !t._dallaSessione) return false;
    const T = globalThis.SN_TAB_TRIAGE;
    if (T) return T.isTriageableUrl(t.url);
    return !t.isInternal && /^https?:\/\//i.test(t.url || '');
  }

  // «Tieni sempre aperto X» (#823): la regola la applica Filo, qualunque cosa risponda il modello.
  async _caricaSempreAperte() {
    try {
      const FM = globalThis.SN_FILO_MEMORY;
      this._sempreAperte = FM ? Object.keys(await FM.listKeepOpen()) : [];
    } catch (_) {
      this._sempreAperte = this._sempreAperte || [];
    }
  }

  _sempreAperta(tab) {
    const T = globalThis.SN_TAB_TRIAGE;
    return !!(T && tab && T.voceTenuta(tab.url, this._sempreAperte));
  }

  async _gatherTriageInput(cands) {
    // Senza la regola non si sa: nel dubbio ogni pagina vale delicata, come negli altri lavori automatici (#1004).
    let fuori = () => 'campi';
    let guasto = true;
    try { fuori = await globalThis.SN_DELICATE.filtro(); guasto = false; } catch (_) {}
    // Di una pagina delicata il testo non si legge nemmeno: al modello arriva solo il tipo (#1004).
    const delicate = cands.map((t) => fuori(t.url));
    for (const d of delicate) {
      if (d) ContatoriSicurezza.misura('paginaDelicata', guasto ? 'filtro_guasto' : d, 'riordino_schede', { incognito: !!this.incognito });
    }
    const estratti = await Promise.all(cands.map((t, i) => (delicate[i] || t._rinviata ? '' : leggiEstratto(t))));
    const now = Date.now();
    const minutiDa = (ms) => (Number.isFinite(ms) && ms > 0 ? Math.max(0, Math.round((now - ms) / 60000)) : null);
    const out = [];
    for (const [i, t] of cands.entries()) {
      const delicata = delicate[i];
      const contentExtract = typeof estratti[i] === 'string' ? estratti[i] : '';
      out.push({
        url: t.url,
        title: t.title,
        ageMin: minutiDa(Date.parse(t.openedAt)),
        // Mai toccata da quando c'è: inattiva da quando è arrivata la sua pagina (#1618).
        idleMin: minutiDa(t.lastInteractionAt || Date.parse(t.paginaDal) || Date.parse(t.openedAt)),
        scrollPct: letturaNota(t),
        mediaPct: visioneNota(t),
        formDirty: !!t.formDirty,
        audible: !!t.audible,
        coOpenUrls: this.tabs
          .filter((x) => x.id !== t.id && /^https?:\/\//i.test(x.url || ''))
          .map((x) => x.url).slice(0, 20),
        contentExtract,
        delicata,
      });
    }
    return out;
  }

  // I DUPLICATI esatti si chiudono per regola, mai chiedendolo all'LLM: non serve giudizio e
  // deve funzionare anche senza modello. All'LLM restano i casi di giudizio.
  // `da`: 'chat' quando l'ha chiesto la chat, per i contatori della finestra (#1470).
  async runAutoTriage({ trigger = 'idle', da = '' } = {}) {
    // In incognito il riordino non parte: chi l'ha chiesto lo sa, invece di leggere «nessuna da archiviare».
    if (this.incognito) return { archived: 0, incognito: true };
    // Chi chiede il riordino mentre ne gira già uno non ha ottenuto niente:
    // rispondergli «nessuna scheda da archiviare» è la frase di un riordino
    // riuscito, e i due casi si confondono.
    if (this._triageRunning) {
      ContatoriFinestra.misura('giroRiordino', trigger, { giaInCorso: true });
      return { archived: 0, giaInCorso: true };
    }
    this._triageRunning = true;
    // Un ordine scelto a mano mentre il giro aspettava (alla riapertura: da quando Filo si è riaperto) vince sul colore (#349).
    const dal = trigger === 'reopen' && this._riapertaAlle ? this._riapertaAlle : Date.now();
    const opzioni = () => ({ via: da === 'chat' ? 'chat' : 'riordino_automatico', riordina: !(this._spostataAManoAlle >= dal), giro: trigger });
    try {
      await this._ricontrollaModuli();
      await this._caricaSempreAperte();
      const cands = this._triageCandidates(trigger, dal);
      // Un giro si conta coi suoi numeri, mai con le schede (#1467): quante candidate, archiviate, duplicate.
      const contaGiro = (archiviate, duplicati, giudizioMancato) => {
        try {
          globalThis.SN_CONTATORI_MAIN?.attivita('pulizia', { trigger, candidate: cands.length, archiviate, duplicati, giudizioMancato }, { incognito: !!this.incognito });
        } catch (_) {}
      };
      if (!cands.length) {
        ContatoriFinestra.misura('giroRiordino', trigger, {});
        contaGiro(0, 0, false);
        // Niente da giudicare non vuol dire niente da fare: alla riapertura la barra si riordina comunque (#349).
        return this._esitoTriage(this.applyTriageDecisions([], [], opzioni()), { trigger, valutate: 0 });
      }
      // 1) LLM per il giudizio. I duplicati li decide la regola, alla risposta.
      // Il giudizio può non arrivare (crediti finiti, chiave sbagliata, rete
      // giù): chi ha chiesto il riordino deve saperlo, o legge lo stesso esito
      // di un riordino riuscito in cui non c'era niente da chiudere.
      const decide = globalThis.SN_TAB_TRIAGE_DECIDE;
      let decisions = [];
      let giudizioMancato = true;
      let errore = null;
      if (typeof decide === 'function') {
        let tetto = null;
        try {
          const giudizio = (async () => {
            const input = await this._gatherTriageInput(cands);
            const r = await decide({ tabs: input, trigger });
            if (!Array.isArray(r && r.decisions)) throw erroreDiPulizia('Il modello ha risposto senza dire quali schede tenere. Riprova, o scegli un altro modello per «Gestione schede» in Opzioni → Modelli per azione.', 'ALTRO_MODELLO');
            return r.decisions;
          })();
          giudizio.catch(() => {});
          const scaduto = new Promise((_, no) => {
            tetto = setTimeout(() => no(erroreDiPulizia('Il modello non ha risposto in tempo. Riprova più tardi.')), GIUDIZIO_TETTO_MS);
            tetto.unref?.();
          });
          decisions = await Promise.race([giudizio, scaduto]);
          giudizioMancato = false;
        } catch (e) {
          decisions = [];
          errore = e;
        } finally {
          clearTimeout(tetto);
        }
      }
      this._dichiaraGiudizio(giudizioMancato, errore, trigger);

      // Il modello ha giudicato la barra di quando è partito il giro: si applica solo a chi ne è ancora parte.
      const ancora = cands.map((t) => this._delGiro(t, trigger, dal));
      // 2) Duplicati esatti, sulla barra di adesso: l'esemplare da tenere può essere stato chiuso o ripreso nell'attesa.
      const T = globalThis.SN_TAB_TRIAGE;
      let dupIdx = new Set();
      if (T) {
        const activeUrl = (this.tabs.find((t) => t.id === this.activeId) || {}).url || '';
        const vive = cands.map((t, i) => ({ t, i })).filter(({ i }) => ancora[i]);
        const dup = T.findDuplicateIndices(
          vive.map(({ t }) => ({
            url: t.url,
            formDirty: !!t.formDirty,
            lastInteractionAt: t.lastInteractionAt || 0,
          })),
          activeUrl,
        );
        for (const j of dup) dupIdx.add(vive[j].i);
      }

      // I duplicati vincono sempre su un "tieni" dell'LLM.
      const byIndex = new Map();
      for (const d of decisions) {
        if (d && typeof d.i === 'number' && ancora[d.i]) byIndex.set(d.i, d);
      }
      for (const i of dupIdx) {
        byIndex.set(i, { i, action: 'archive', reason: 'duplicato' });
      }
      const esito = this.applyTriageDecisions(cands, [...byIndex.values()], opzioni());
      ContatoriFinestra.misura('giroRiordino', trigger, { duplicati: esito.duplicati, modello: esito.archived - esito.duplicati, giudizioMancato });
      contaGiro(esito.archived, dupIdx.size, giudizioMancato);
      const motivo = giudizioMancato ? percheGiudizioMancato(errore).perche : '';
      const conGiudizio = giudizioMancato ? { ...esito, giudizioMancato: true, ...(motivo ? { motivo } : {}) } : esito;
      return this._esitoTriage(conGiudizio, { trigger, valutate: cands.length });
    } finally {
      this._triageRunning = false;
    }
  }

  // Una pulizia partita da sola senza il giudizio del modello lo dice (#1618): l'avviso resta finché non lo si chiude,
  // perché il giro dell'inattività parte quando l'utente non c'è, e torna solo se cambia il motivo. Quella chiesta a
  // mano lo dice già a chi l'ha chiesta.
  _dichiaraGiudizio(mancato, errore, trigger) {
    if (!mancato) { this._giudizioMancatoDetto = null; return; }
    console.warn(`[Filo] pulizia delle schede (${trigger}) senza giudizio del modello:`, errore ? (errore.message || errore) : 'nessuna funzione di giudizio');
    if (trigger === 'manual') return;
    const { perche, pagina } = percheGiudizioMancato(errore);
    if (this._giudizioMancatoDetto === perche) return;
    this._giudizioMancatoDetto = perche;
    const testo = `La pulizia automatica non è riuscita a valutare le schede.${perche ? ` ${perche}` : ''}`;
    const actions = pagina ? [{ label: pagina.label, openUrl: pagina.url }] : [];
    try { this.win.webContents.send('shell:toast', { text: testo, opts: { durationSec: 0, unica: 'pulizia-schede-mancata', tipo: 'riordino_mancato', actions } }); } catch (_) {}
  }

  // §2.3 — l'avviso del giro, se ne va mostrato uno (la regola sta in SN_TAB_TRIAGE.testoEsito).
  _esitoTriage(esito, { trigger, valutate }) {
    // Il giudizio mancato di un giro automatico lo dice già _dichiaraGiudizio (#1618): qui solo se c'è da offrire «Riapri».
    if (esito.giudizioMancato && trigger !== 'manual' && !esito.archived) return esito;
    const T = globalThis.SN_TAB_TRIAGE;
    const testo = T && T.testoEsito ? T.testoEsito({
      trigger,
      valutate,
      archiviate: esito.archived,
      riordinate: !!esito.reordered,
      ordineTuo: !!esito.ordineTuo,
      giudizioMancato: !!esito.giudizioMancato,
    }) : '';
    if (testo) this._showTriageToast(testo, esito.archived ? esito.pulizia : null);
    return esito;
  }

  // Applica le decisioni LLM: archivia+chiude le tab marcate 'archive', poi
  // riordina cromaticamente i superstiti (§1.3). `cands` è l'elenco indicizzato passato all'LLM.
  applyTriageDecisions(cands, decisions, { via = 'riordino_automatico', riordina = true, giro = '' } = {}) {
    const byIndex = new Map();
    for (const d of (decisions || [])) {
      if (d && typeof d.i === 'number') byIndex.set(d.i, d);
    }
    const toArchive = [];
    cands.forEach((tab, i) => {
      const d = byIndex.get(i);
      if (!d || d.action !== 'archive') return;
      // Chi la chiama ha già tolto, alla risposta, le schede chiuse o riprese nell'attesa (_delGiro).
      toArchive.push({ tab, reason: d.reason || 'auto' });
    });

    // Il «Riapri» dell'avviso le riporta dalla voce della pila, come Ctrl/Cmd+Shift+T: cronologia, zoom, e niente
    // doppione da una riapertura dopo. `riserva` per quelle che la pila non tiene (una home vuota).
    const riapribili = [];
    this._segnaGruppo(toArchive.map((x) => x.tab));
    for (const { tab, reason } of toArchive) {
      this._recentiSenza(tab.id);
      ContatoriFinestra.misura('chiusa', tab, via, { incognito: this.incognito });
      // Prima della voce: una scheda che Filo seguiva diventa un passaggio, e non si riapre.
      this._avvisaSorvegliante(tab, 'chiusa');
      const voce = this._ricordaChiusa(tab);
      if (!tab._passaggio && typeof tab.url === 'string' && tab.url) {
        riapribili.push({
          voce,
          riserva: {
            url: tab.url,
            scroll: letturaNota(tab),
            proxy: tab.proxy && tab.proxy.country ? { country: tab.proxy.country, tier: tab.proxy.tier || null } : null,
            colore: tab.identityColor || null,
          },
        });
      }
      this._archiveClosedTab(tab, reason, { voce, giro: via === 'chat' ? 'chat' : giro });
      ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
      FileDelComputer.revoca(tab._fileConcesso);
      const idx = this.tabs.findIndex((t) => t.id === tab.id);
      if (idx >= 0) {
        // Solo se c'è ancora: chiusa mentre il modello decideva, l'ha già detto chi l'ha chiusa.
        this._nelFilo('schedaChiusa', tab, { come: 'archiviata', daSola: 'automazione' });
        try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
        ChiusuraConCaselle.chiudi(tab.view.webContents);
        this.tabs.splice(idx, 1);
      }
    }

    if (!this.tabs.length) this.openTab('filo://newtab/');
    else if (!this.tabs.some((t) => t.id === this.activeId)) this.activate(this.tabs[0].id);

    let pulizia = null;
    if (riapribili.length) {
      pulizia = (this._ultimaPulizia ? this._ultimaPulizia.id : 0) + 1;
      this._ultimaPulizia = { id: pulizia, schede: riapribili, riordina, alle: Date.now() };
    }

    // §1.3 — a OGNI giro, non solo quando si è archiviato qualcosa: all'apertura
    // la barra dev'essere riordinata comunque.
    const reordered = riordina && this.reorderTabsByColor();
    if (reordered) ContatoriFinestra.misura('riordinatoPerColore', this);
    if (toArchive.length || reordered) this._broadcast();
    return { archived: toArchive.length, duplicati: toArchive.filter((x) => x.reason === 'duplicato').length, reordered, ordineTuo: !riordina, pulizia };
  }

  // «Riapri» dall'avviso della pulizia: solo l'ultima, e senza doppioni di una già riaperta dal filo della home.
  async riapriPulizia(id) {
    const p = this._ultimaPulizia;
    if (!p || p.id !== id) return { ok: false, error: 'scaduta' };
    this._ultimaPulizia = null;
    const T = globalThis.SN_TAB_TRIAGE;
    const chiave = (u) => (T ? T.normalizeForDedup(u) : String(u || ''));
    const aperte = new Set(this.tabs.map((t) => chiave(t.url)));
    let riaperte = 0;
    const pila = this._pilaChiuse();
    for (const { voce, riserva } of p.schede) {
      if (aperte.has(chiave(riserva.url))) continue;
      // Già riaperta da un'altra porta (Ctrl/Cmd+Shift+T, il filo della home) e poi richiusa: non torna due volte.
      if (voce && voce.riaperta) continue;
      const presa = voce ? pila.riprendi(voce) : null;
      if (presa && presa.voceArchivio) this._contaTornata(presa.voceArchivio);
      // Riaperte insieme, dietro: ognuna si carica quando la si guarda (#2376).
      const nuova = await this.riapri(presa || riserva, { activate: false, fileDelComputer: true, rinvia: true });
      if (!nuova) continue;
      riaperte += 1;
      aperte.add(chiave(riserva.url));
    }
    // Come il giro che le ha chiuse: un ordine scelto a mano non si rimescola.
    const riordina = p.riordina !== false && !(this._spostataAManoAlle >= p.alle);
    if ((riordina && this.reorderTabsByColor()) || riaperte) this._broadcast();
    return { ok: true, riaperte };
  }

  // §1.3 — riordina la striscia per colore con la stessa regola della Cronologia (compareRainbow).
  // Ritorna true se l'ordine è effettivamente cambiato (per decidere se
  // ribroadcastare alla shell).
  reorderTabsByColor() {
    const before = this.tabs;
    // #1561.5 — una scheda che non ha ancora detto il suo colore prende quello di una dello stesso sito, o della stessa
    // pagina di Filo: due home aperte una dopo l'altra non si scambiano di posto. «Nessun colore» detto resta in coda.
    const noti = new Map();
    for (const t of before) {
      const k = chiaveColore(t.url);
      if (k && t.identityColor && !noti.has(k)) noti.set(k, t.identityColor);
    }
    const colore = (t) => t.identityColor || (!t._identitaNota && noti.get(chiaveColore(t.url))) || null;
    // Le bloccate restano al loro posto (#2086): si riordinano le altre, negli spazi che lasciano.
    const withIdx = before.map((t, i) => ({ t, i, c: colore(t) })).filter((x) => !x.t.bloccata);
    withIdx.sort((a, b) => compareRainbow(a.c, b.c) || a.i - b.i);
    const sciolte = withIdx.map((x) => x.t);
    const next = before.map((t) => (t.bloccata ? t : sciolte.shift()));
    const changed = next.some((t, i) => t !== before[i]);
    this.tabs = next;
    return changed;
  }

  // Riordino chiesto a mano: come §1.3 ma senza chiudere NIENTE. Ritorna
  // { reordered } così la dashboard può dire cos'è successo.
  reorderTabs() {
    const reordered = this.reorderTabsByColor();
    if (reordered) this._broadcast();
    return { reordered };
  }

  _showTriageToast(text, pulizia = null) {
    const actions = pulizia ? [{ label: 'Riapri', riapriPulizia: pulizia }] : undefined;
    try {
      this.win.webContents.send('shell:toast', { text, opts: { tipo: 'riordino_schede', unica: 'riordino-schede', actions } });
    } catch (_) {}
  }

  // §1.1 — solo se cambia davvero: i campioni arrivano di continuo durante lo
  // scroll e ridisegnerebbero la barra ogni volta.
  setTabColor(id, color) {
    const tab = this._perScheda(id);
    if (!tab) return;
    const next = color || null;
    if (tab.color === next) return;
    tab.color = next;
    if (this.tabs.includes(tab)) this._broadcast();
  }

  // L'icona la scarica il main con la sessione di questa scheda: la barra riceve solo byte già scaricati (#1083).
  // Fino all'arrivo resta quella di prima: un'icona che cambia nella stessa pagina (un contatore) non lampeggia.
  _aggiornaIcona(tab, wc, candidati) {
    const lista = (Array.isArray(candidati) ? candidati : []).filter((u) => typeof u === 'string' && u);
    const giro = (tab._giroIcona || 0) + 1;
    tab._giroIcona = giro;
    const vivo = () => tab._giroIcona === giro && !!tab.view && tab.view.webContents === wc && !wc.isDestroyed();
    let pagina = '';
    try { pagina = wc.getURL() || ''; } catch (_) {}
    // Se l'icona non arriva, una voce nata dalla scheda chiusa o salvata la chiede a questi indirizzi (iconeVecchie.js).
    tab._iconeDichiarate = { pagina, lista };
    const interna = /^filo:/i.test(pagina);
    IconaScheda.iconaPer(wc.session, lista, { interna, vivo, pagina }).then(({ dato }) => {
      if (!vivo()) return;
      try { tab._origineIcona = origineDi(wc.getURL()); } catch (_) {}
      if (tab.favicon === dato) return;
      const prima = tab.favicon;
      tab.favicon = dato;
      this._broadcast();
      // La aspetta una riga della chat disegnata mentre la scheda si apriva (#848); un'icona che poi cambia (un contatore) no.
      if (dato && !prima) this._annunciaIcona(wc, dato);
    }, () => {});
  }

  _annunciaIcona(wc, dato) {
    try {
      const sito = require('./services/iconeSiti').sitoDi(wc.getURL());
      if (sito) require('./services/handlers').annunciaIconaScheda(this.win, sito.nome, dato);
    } catch (_) {}
  }

  // §1.2 — a differenza del colore campionato non cambia con lo scroll né si azzera a ogni
  // navigazione: vale finché la scheda resta sul dominio, e si calcola una volta per host.
  setTabIdentityColor(id, color) {
    const tab = this._perScheda(id);
    if (!tab) return;
    const next = color || null;
    const host = hostOf(tab.url);
    if (next && host) this._identityColorCache.set(host, next);
    // Anche «nessun colore» è una risposta: il riordino della riapertura aspetta di averla da ogni pagina.
    tab._identitaNota = true;
    for (const avvisa of [...(this._attesaColori || [])]) avvisa();
    if (tab.identityColor === next) return;
    tab.identityColor = next;
    if (this.tabs.includes(tab)) this._broadcast();
  }

  // Il riordino ordina per colore del sito (#349): parte quando ogni pagina web caricata ha detto il suo, o al tetto.
  _coloriPronti(tetto = COLORI_TETTO_MS) {
    const pronti = () => this.tabs.every((t) => t._identitaNota || t._rinviata || !/^https?:\/\//i.test(t.url || ''));
    if (pronti()) return Promise.resolve(true);
    return new Promise((resolve) => {
      let timer = null;
      const fine = (ok) => {
        clearTimeout(timer);
        this._attesaColori = this._attesaColori.filter((f) => f !== controlla);
        resolve(ok);
      };
      const controlla = () => { if (pronti()) fine(true); };
      timer = setTimeout(() => fine(false), tetto);
      this._attesaColori = [...(this._attesaColori || []), controlla];
    });
  }

  // Copia anche zoom e scroll, non solo l'URL: "duplica" deve dare una scheda
  // uguale a com'era. Ritorna l'id della nuova, o null.
  async duplicateTab(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return null;
    let zoomLevel = null;
    try { zoomLevel = tab.view.webContents.getZoomLevel(); } catch (_) {}
    // Si chiede la posizione ESATTA alla pagina: il valore già tracciato è
    // arrotondato, e serve solo come ripiego se non risponde. Con una lettura ancora in sospeso la pagina è in cima o
    // non c'è ancora: vale quella.
    let scrollPct = letturaNota(tab);
    if (!tab._rinviata && letturaInSospeso(tab) == null) try {
      const exact = await tab.view.webContents.executeJavaScript(
        '(()=>{try{const d=document.documentElement;const max=(d.scrollHeight||0)-window.innerHeight;return max>0?Math.max(0,Math.min(100,(window.scrollY||d.scrollTop||0)/max*100)):0;}catch(e){return null;}})()',
        false,
      );
      if (typeof exact === 'number') scrollPct = exact;
    } catch (_) {}
    return this.openTab(tab.url || 'filo://newtab/', {
      activate: true,
      restoreScrollPct: scrollPct,
      restoreZoomLevel: zoomLevel,
      // #252 — qui la deduplica va saltata: chi duplica vuole una copia, non un
      // ritorno all'originale.
      allowDuplicate: true,
      // Accanto all'originale, come in ogni browser: in fondo alla fila la si cerca (#2975).
      dopoDi: tab.id,
      // La copia eredita l'«Apri comunque» della scheda, non ne concede uno nuovo:
      // la copia di una pagina «Sito bloccato» è ancora quella pagina (#590).
      apriComunque: this._siteAllowedIn(tab, tab.url),
      permessoRichieste: this._siteAllowedIn(tab, tab.url) && !!tab._permessoRichieste,
      bloccoInPagina: true,
      // La copia di un file del computer, aperto dall'utente, ha la sua sessione e legge quello che leggeva lui.
      fileDelComputer: FileDelComputer.inSessioneDiFile(tab.view && tab.view.webContents),
      fileCome: tab._fileConcesso || null,
    });
  }

  // Apre l'assistente SU quella scheda, col contesto di dove è stato chiamato. Stesso canale
  // delle scorciatoie: una strada sola, che vale anche sulle pagine interne.
  openHelp(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    if (this.activeId !== id) this.activate(id);
    if (this.avvisoSito.coperta() === tab) {
      require('./services/interruttoreAiuto').seAcceso(this.win, () => this._sbScelta(tab, 'chiedi'));
      return;
    }
    try {
      tab.view.webContents.send('shortcut:triggered', {
        command: 'open-help-sidebar',
        context: { source: 'tab', url: tab.url, title: tab.title },
      });
    } catch (_) {}
  }

  activate(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    const cambiata = this.activeId !== id;
    const prima = cambiata ? (this.tabs.find((t) => t.id === this.activeId) || this._chiusaOra || null) : null;
    if (cambiata) this.anteprime.congeda(this.tabs.find((t) => t.id === this.activeId));
    this.anteprime.mostrata(tab);
    this.activeId = id;
    if (this._editorSotto === id) this._editorSotto = null;
    if (cambiata && !this._restoring) this._nelFilo('schedaDavanti', tab);
    // Prima di renderla visibile: la home che torna dall'editor deve saperlo al suo primo fotogramma (#2389).
    if (cambiata) EditorDalCampo.schedaDavanti(prima, tab);
    if (tab._senzaReteInAttesa) this._senzaRete(tab, tab._senzaReteInAttesa);
    Strade.misura('inVista', this, tab, tab.url, { incognito: this.incognito });
    // §2.1 — una scheda che diventa attiva è "usata adesso". Approssimazione
    // grossolana: il content script la raffina con gli eventi veri.
    const now = Date.now();
    tab.lastActiveAt = now;
    tab.lastInteractionAt = now;
    tab.activateSeq = this._nextActivationSeq(); // ordine MRU per la chiusura tab
    this._lastAppInteractionAt = now; // attivare una tab = usare Filo (§2.1)
    for (const t of this.tabs) {
      t.view.setVisible?.(this._visibile(t));
    }
    this.layout();
    // Dopo layout(): la pagina si carica con le misure della scheda davanti.
    if (tab._rinviata && !this.codaRiapertura.subito(tab)) this._caricaRinviata(tab);
    this._tastieraAllaSchedaAttiva();
    if (tab._listaTimer) this._seguiLista(tab, { ora: true });
    if (cambiata) this._avvisaSchermoPieno();
    // Scelta dalla barra la scheda non prende il fuoco: gli avvisi fuori politica in coda glieli si offre (#1478.1).
    if (cambiata && !this._restoring) { try { globalThis.SN_AVVISI_FUORI_POLITICA?.riproponi(); } catch (_) {} }
    this._broadcast();
  }

  // #1526 — chi si è preso lo schermo pieno lo dice la pillola: il frame che l'ha chiesto, letto adesso dal gestore
  // dei permessi, mai il titolo.
  _schermoPienoChiesto(tab) {
    let pagina = '';
    try { pagina = tab.view.webContents.getURL(); } catch (_) { pagina = ''; }
    const da = tab._schermoPienoDa;
    tab._schermoPienoDa = null;
    const chiede = da && Date.now() - da.alle < 10_000 ? da.url : '';
    tab._schermoPienoParti = partiDellAvviso(pagina || tab.url, chiede, tastoEsc());
  }

  // La frase per la scheda davanti finché lo schermo pieno l'ha chiesto un sito, o null. Un'altra scheda (anche una
  // che la pagina ha aperto col suo clic) sta a schermo pieno senza averlo chiesto: si nomina da sé, Filo escluso.
  _partiSchermoPieno(tab) {
    if (!tab || !this.pageFullscreen || !this.contentFullscreen || tab.id !== this.activeId) return null;
    if (tab.id === this.pageFullscreenTabId) return tab._schermoPienoParti || null;
    let url = '';
    try { url = tab.view.webContents.getURL(); } catch (_) { url = ''; }
    url = url || tab.url || '';
    if (/^filo:/i.test(url)) return null;
    tab._schermoPienoParti = partiDellAvviso(url, '', tastoEsc());
    return tab._schermoPienoParti;
  }

  _avvisaSchermoPieno() {
    const parti = this._partiSchermoPieno(this.tabs.find((t) => t.id === this.activeId));
    if (parti) this.schermoPieno.mostra(parti);
    else this.schermoPieno.nascondi();
  }

  // Col puntatore sul bordo alto la pillola torna, o se è già lì riparte il suo tempo.
  _ricompariSchermoPieno(tab) {
    const parti = this._partiSchermoPieno(tab);
    if (parti) this.schermoPieno.ricompari(parti);
  }

  // La scheda davanti che non l'ha chiesto va altrove (quella aperta dalla pagina nasce vuota e poi carica il suo
  // sito): se cambia chi si nomina, la pillola lo dice.
  _schermoPienoNavigata(tab) {
    const prima = JSON.stringify(tab._schermoPienoParti || null);
    const parti = this._partiSchermoPieno(tab);
    if (parti && JSON.stringify(parti) !== prima) this.schermoPieno.mostra(parti);
  }

  // La scheda davanti prende la tastiera se questa era su una scheda che non si
  // vede più, o su niente perché la view chiusa se l'è portata via: senza, dopo
  // Ctrl+W, Alt+cifra o Alt+S i tasti non arrivano a nessuno finché non si
  // clicca (#838). La barra che ha la tastiera la tiene; Filo dietro non la ruba.
  // Una scheda coperta dall'avviso del sito pericoloso dà la tastiera all'avviso, mai alla pagina (#813.5).
  // Quello che l'utente vede sotto le viste posate sulla pagina (barra, avvisi): l'avviso del sito quando copre la
  // scheda, sennò la scheda. I gesti del loro vuoto vanno qui, mai alla pagina che l'avviso nasconde.
  vistaSottoIlVuoto() {
    const tab = this.tabs.find((t) => t.id === this.activeId);
    if (!tab) return null;
    return this._copertaDa(tab) || (this.riquadri ? this.riquadri.vistaSopra(tab.view.webContents) : null) || tab.view || null;
  }

  // La vista che nasconde la pagina all'utente (la conferma aperta, l'avviso del sito pericoloso), o null. I riquadri di
  // Filo sopra la pagina non la nascondono: la pagina resta lei, con i suoi comandi e il suo Aiuto (#1509.3).
  _copertaDa(tab) {
    const domanda = this.conferme && this.conferme.mostrata ? this.conferme.vista : null;
    const avviso = this.avvisoSito && this.avvisoSito.coperta() === tab && this.avvisoSito.webContents() ? this.avvisoSito.vista : null;
    return domanda || avviso || null;
  }

  paginaScoperta(tab) {
    return !!tab && !this._copertaDa(tab);
  }

  // Dalla fila delle schede la tastiera non si toglie (chi ci ha cliccato la vuole lì), salvo `ancheDallaShell`: il
  // giro di Ctrl+Tab partito da una pagina, che l'aveva portata lì solo per vedere il rilascio di Ctrl.
  _tastieraAllaSchedaAttiva({ ancheDallaShell = false } = {}) {
    const tab = this.tabs.find((t) => t.id === this.activeId);
    if (!tab || this.win.isDestroyed() || !this.win.isFocused()) return;
    const avviso = this.avvisoSito.coperta() === tab ? this.avvisoSito.webContents() : null;
    const dest = avviso || this.riquadri.tastieraPer(tab.view.webContents) || tab.view.webContents;
    const col = require('electron').webContents.getFocusedWebContents();
    if ((col === this.win.webContents && !ancheDallaShell) || col === dest) return;
    try { dest.focus(); } catch (_) {}
  }

  // §2.1 — segnali di attività del content script (input, scroll, form sporco), arrivano a ogni clic e
  // scorrimento. Servono solo al main (triage, archivio): niente broadcast né salvataggio di sessione (#1089).
  setTabActivity(id, activity, frame = null) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || !activity || typeof activity !== 'object') return;
    // Solo un gesto dell'utente dice «Filo è in uso»: scorrimenti e moduli ricontrollati arrivano anche da soli (#1618).
    if (Number.isFinite(activity.lastInteractionAt) && activity.lastInteractionAt > 0) {
      const adesso = Date.now();
      tab.lastInteractionAt = Math.min(activity.lastInteractionAt, adesso);
      this._lastAppInteractionAt = adesso;
      tab._scrollIgnoto = false;
      tab._letturaSalvata = null;
    }
    if (typeof activity.scrollPct === 'number') tab.scrollPct = Math.max(0, Math.min(100, Math.round(activity.scrollPct)));
    const visto = letturaValida(activity.mediaPct);
    if (visto != null) { tab.mediaPct = visto; tab._mediaPer = tab.url; }
    if (typeof activity.formDirty === 'boolean') {
      // Una voce per frame: il «niente» della pagina non cancella il testo di un riquadro.
      if (!tab._moduli) tab._moduli = new Set();
      const k = frame ? chiaveFrame(frame) : '';
      if (activity.formDirty) tab._moduli.add(k); else tab._moduli.delete(k);
      tab.formDirty = tab._moduli.size > 0;
    }
    if (activity.invioPagina === true) {
      tab._invioPagina = Date.now();
      tab._invioFallito = false;
      tab._invioPwPrima = activity.pwPrima === true;
      let dove = '';
      try { dove = new URL(tab.url).pathname; } catch (_) {}
      tab._invioDa = { dove, titolo: String(tab.title || '') };
    }
    if (typeof activity.invioRiquadro === 'string' && activity.invioRiquadro && frame) {
      this._invioDaRiquadro(tab, activity.invioRiquadro, frame, { pwPrima: activity.pwPrima === true, titolo: activity.titoloPrima });
    }
    if (typeof activity.collegamento === 'string' && activity.collegamento && frame && tab.formDirty) {
      // Il testo arrivato al server su un collegamento sempre aperto si legge come il corpo di una richiesta riuscita.
      let sito = null;
      try { sito = Cookies.registrableOf(frame.url); } catch (_) {}
      const corpo = Buffer.from(activity.collegamento, 'utf8').subarray(0, LIMITE_CORPO);
      if (sito) accodaRicevuta({ tab, w: this.win, sito, url: '', corpo });
    }
    if (typeof activity.collegamentoRespinto === 'string' && activity.collegamentoRespinto && frame) {
      let sito = null;
      try { sito = Cookies.registrableOf(frame.url); } catch (_) {}
      const corpo = Buffer.from(activity.collegamentoRespinto, 'utf8').subarray(0, LIMITE_CORPO);
      if (sito) accodaRicevuta({ tab, w: this.win, sito, url: '', corpo, respinto: true });
    }
    if (Array.isArray(activity.impronte)) {
      if (!tab._impronte) tab._impronte = new Map();
      const imp = activity.impronte.filter((x) => typeof x === 'string' && x.length <= 32).slice(0, 50);
      tab._impronte.set(frame ? chiaveFrame(frame) : '', imp);
    }
  }

  // Un clic o un tasto vero sulla barra della finestra appena prima: vale per la pagina che la barra apre (#814.12).
  gestoSullaBarra() {
    return Date.now() - (this._gestoBarraAlle || 0) < Permessi.GESTO_MS;
  }

  // `origine`: come in openTab, per il giudizio sui siti; senza, la pagina d'arrivo non porta un clic.
  navigate(id, url, { origine = null } = {}) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab._gestoFiloAt = Date.now();
    // Un indirizzo nuovo chiesto mentre «Riprova» era in volo: il suo esito non è più quello della pagina d'errore.
    tab._riprova = null;
    const target = normalizeUrl(url);
    // SICUREZZA (#248) — come openTab: un loadURL programmatico non emette will-navigate, e qui
    // convergono TUTTI gli handler IPC che rinavigano una scheda. mailto/tel/sms vanno all'OS.
    if (isWebUnsafeNav(target)) {
      fermaNavigazione(target, { win: this.win });
      return;
    }
    if (this._maybeBlockNavigation(tab, target)) return;
    this._rinviataPresa(tab);
    if (origine) tab._sbOrigine = origine;
    // La WebContentsView va RICREATA (non basta un loadURL) quando cambia la
    // partizione (privacy, fra siti diversi) oppure quando si attraversa il
    // confine di fiducia interno↔esterno: il preload e contextIsolation sono
    // fissati alla creazione della view e un loadURL non li rivaluta, quindi
    // riusare la view caricherebbe il contenuto col preload sbagliato.
    const caduta = this._caduta(tab);
    Permessi.navigazioneDiFilo(tab.view.webContents);
    if (caduta || this._needsRecreate(tab, target)) {
      this._recreateView(tab, target, { nuova: true });
    } else {
      tab.view.webContents.loadURL(target);
    }
    AzioniContate.scheda(tab.view.webContents);
    // #152 — DOPO il caricamento normale, mai prima: senza fornitore resta la
    // connessione diretta già caricata, invece di una scheda appesa.
    this._maybeApplyDomainRule(tab, target);
  }

  _needsRepartition(tab, url) {
    const next = this._partitionForTab(tab, url) || null;
    if (next === (tab.partition || null)) return false;
    // Un passaggio di «Resta connesso» rinviato: lo stesso sito resta nel jar di prima fino al cambio di pagina, così
    // un modulo inviato arriva intero (tabs/tabRestaConnesso.js, _passaggioDopoCambio).
    return !(tab._passaggioRinviato && tab._passaggioRinviato.partition === next);
  }

  // Confine di FIDUCIA: una pagina filo:// nasce col preload privilegiato e il preload non
  // cambia con un loadURL — navigarci un sito esterno gli darebbe chiavi e dati.
  _crossesTrustBoundary(tab, url) {
    const nextInternal = String(url || '').startsWith('filo://');
    return nextInternal !== !!tab.isInternal;
  }

  _needsRecreate(tab, url) {
    return this._crossesTrustBoundary(tab, url) || this._needsRepartition(tab, url);
  }

  // Ricrea la WebContentsView di `tab` nella partizione corretta per `url`,
  // preservando id/posizione/stato attivo. Necessario in privacy ai cambi di
  // sito: la partizione non è modificabile dopo la creazione della view.
  // La cronologia è per-WebContents: le voci della vista vecchia restano nella
  // scheda (tab.storia, src/main/tabs/storia.js), e Indietro e Avanti ci arrivano.
  // `opts.loadUrl` (#327): URL da caricare al posto di `url` — la view resta
  // configurata (preload/partition/isInternal) per `url`. Usato dal recupero
  // crash per mostrare la pagina d'errore in una view pronta a ritentare il sito.
  _recreateView(tab, url, opts = {}) {
    this._rinviataPresa(tab);
    tab._passaggioRinviato = null;
    const wasActive = tab.id === this.activeId;
    if (opts.storia) this._fileDallaStoria(tab, url);
    const partition = this._partitionForTab(tab, url);
    // La pagina che la vista vecchia mostrava: se il primo salto della nuova si ferma sulla lista, si torna lì.
    let prima = '';
    try { prima = opts.ritorno ? '' : (tab.view.webContents.getURL() || this._inArrivo(tab).url || ''); } catch (_) {}
    if (!opts.storia) {
      const modo = opts.ritorno ? 'ritorno' : opts.nuova ? 'nuova' : 'stessa';
      tab.storia = Storia.conserva(tab.storia, this._vociDellaVista(tab), modo, url);
    }
    try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
    const vecchia = tab.view.webContents;
    ChiusuraConCaselle.chiudi(vecchia);
    const view = this._makeView(url, partition, { suppressAutoplay: tab.suppressAutoplay });
    Permessi.passaScheda(vecchia, view.webContents);
    tab.view = view;
    // Rinata su una voce della cronologia: la pagina riprende l'ora in cui era arrivata allora (#826.1).
    tab._arrivoStorico = opts.storia ? view.webContents : null;
    tab._vistaNuova = { wc: view.webContents, prima: /^(https?|filo):/i.test(prima) ? prima : '', meta: { url, titolo: opts.titolo || '' } };
    // La pagina lasciata non c'è più: fino alla risposta la scheda si chiama col sito verso cui va, come alla nascita.
    if (opts.nuova && !opts.loadUrl && /^https?:\/\//i.test(url)) { tab.title = titoloInAttesa(url); tab._titoloInAttesa = true; }
    tab.partition = partition;
    tab.isInternal = url.startsWith('filo://');
    tab.partitionSite = tab.isInternal ? null : Cookies.registrableOf(url);
    this._wireEvents(tab);
    this._applySecurity(tab);
    // Il silenzio è una scelta dell'utente sulla SCHEDA: la vista nuova nasce
    // con l'audio acceso e va rimessa com'era.
    try { view.webContents.setAudioMuted(!!tab.muted); } catch (_) {}
    this.win.contentView.addChildView(view);
    if (wasActive) this.activeId = tab.id;
    // Anche ricreando una scheda NON attiva: senza layout la vista nuova tiene
    // i bounds di default e si disegna sopra quella attiva.
    this.layout();
    // Proxy e ritorno in Italia ricaricano l'indirizzo della scheda senza will-navigate (#590).
    const bloccata = !opts.loadUrl && this._decisioneBlocco(tab, url);
    if (bloccata) this._mostraPaginaBloccata(tab, url, bloccata);
    else view.webContents.loadURL(opts.loadUrl || url);
    // Visibilità coerente con lo stato attivo: solo la scheda attiva è visibile,
    // le altre (inclusa la view appena ricreata se non attiva) restano nascoste.
    for (const t of this.tabs) t.view.setVisible?.(this._visibile(t));
    if (wasActive) this._tastieraAllaSchedaAttiva();
    this._broadcast();
  }

  // La voce della cronologia a `passo` da quella attuale: la storia della scheda
  // è un cambio d'indirizzo come gli altri, e passa dalla lista (#590).
  _vocePassoStoria(tab, passo) {
    try {
      const h = tab.view.webContents.navigationHistory;
      const voce = h.getEntryAtIndex(h.getActiveIndex() + passo);
      return (voce && voce.url) || '';
    } catch (_) { return ''; }
  }

  // Sulla vista caduta ogni gesto la fa rinascere verso dove chiede, e la rimessa in piedi, che parte solo se la vista è
  // ancora quella caduta, lo lascia stare (#1868). Indirizzo, Ricarica, Indietro, Avanti ed elenco passano di qui.
  _caduta(tab) {
    try { return tab.view.webContents.isCrashed(); } catch (_) { return false; }
  }

  _passoDallaCaduta(tab, passo) {
    const salto = Storia.daCaduta(tab.storia, this._vociDellaVista(tab), passo);
    if (!salto) return false;
    if (passo && this._maybeBlockNavigation(tab, salto.meta.url)) return true;
    tab.storia = salto.storia;
    this._recreateView(tab, salto.meta.url, { storia: true, titolo: salto.meta.titolo });
    AzioniContate.scheda(tab.view.webContents);
    return true;
  }

  goBack(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab._gestoFiloAt = Date.now();
    if (!canGoBack(tab.view.webContents)) { this._vaiFuori(tab, 'indietro', 0); return; }
    if (this._caduta(tab) && this._passoDallaCaduta(tab, -1)) return;
    const meta = this._vocePassoStoria(tab, -1);
    if (meta && this._maybeBlockNavigation(tab, meta)) return;
    tab._passoStoria = true;
    AzioniContate.scheda(tab.view.webContents);
    if (tab.view.webContents.navigationHistory?.canGoBack()) {
      tab.view.webContents.navigationHistory.goBack();
    } else if (tab.view.webContents.canGoBack?.()) {
      tab.view.webContents.goBack();
    }
  }

  // Indietro/avanti della scheda che l'utente sta guardando. Tutte le porte
  // passano di qui (scorciatoia, barra dei menu, tasti laterali del mouse,
  // scorrimento a due dita su Mac) così "la scheda corrente" e il "non c'è dove
  // andare" hanno una definizione sola (#685).
  navigaCronologia(verso, id) {
    const target = id || this.activeId;
    if (!target) return;
    if (verso === 'avanti') this.goForward(target);
    else this.goBack(target);
  }

  // Cmd+freccia su Mac dalle viste di Filo senza un preload che lo rimandi (la barra in alto, la
  // barra laterale): diventa indietro/avanti solo se lì non si scrive. true = ha navigato.
  async _navigaSeNonScrive(wc, verso, id) {
    try {
      if (await require('./menu').staScrivendo(wc)) return false;
    } catch (_) { return false; }
    this.navigaCronologia(verso, id);
    this._cronologiaDaTasto(verso);
    return true;
  }

  // Indietro e avanti da tastiera (#1468): il tasto del browser e la sua strada.
  _cronologiaDaTasto(verso) {
    Strade.misura('tastoNome', 'alt_freccia', { incognito: this.incognito });
    Strade.misura('cronologia', verso, 'alt_freccia', { incognito: this.incognito });
  }

  // Cmd+freccia che la pagina non ha usato (src/preload/cmd-freccia.js). Vale solo
  // per un tasto vero appena visto passare dal main su quella scheda: è lui che sa
  // se siamo su Mac, e una pagina non deve poter navigare da sé con questo messaggio.
  cmdFrecciaNonUsata(wc, verso) {
    const visto = wc && wc._filoCmdFreccia;
    if (!visto || visto.verso !== verso || Date.now() - visto.t > 3000) return;
    wc._filoCmdFreccia = null;
    const tab = this.tabs.find((t) => t.view && t.view.webContents === wc);
    if (!tab) return;
    this._cronologiaDaTasto(verso);
    this.navigaCronologia(verso, tab.id);
  }

  // ─── Ctrl+Tab (#590.14; per uso recente, #2376) ──────────────────────────
  impostaCtrlTab(v) {
    this._ctrlTab = globalThis.SN_CONST.ctrlTab(v);
    if (this._ctrlTab.modo !== 'recenti') this._fineGiro({ annulla: true });
  }

  _modoCtrlTab() {
    return (this._ctrlTab || globalThis.SN_CONST.ctrlTab(null));
  }

  // Da ogni vista che ha la tastiera (pagina, fila delle schede, barra laterale, riquadri). true = il tasto è preso;
  // 'visto' (solo dalla fila delle schede, `dallaShell`) = fatto, ma lasciato passare: vedi _passoRecenti.
  _tastoCtrlTab(input, tab, { dallaShell = false } = {}) {
    const g = this._giroRecenti;
    if (g.aperto) {
      // Ctrl lasciato porta alla scelta, e così un altro tasto (Ctrl+W chiude la scelta, come nel pannello di Firefox; un
      // tasto senza Ctrl vuol dire che il rilascio s'è perso). Esc annulla.
      if (input.type === 'keyUp' && input.key === 'Control') { this._fineGiro(); return false; }
      if (input.type === 'keyDown' && input.key === 'Escape') { this._fineGiro({ annulla: true }); return true; }
      if (input.type === 'keyDown' && !['Control', 'Shift', 'Tab'].includes(input.key)) this._fineGiro();
    }
    if (input.type !== 'keyDown') return false;
    const T = globalThis.SN_TASTI;
    const qui = this.tabs.indexOf(tab);
    const inBarra = T.indiceSchedaInBarra(input, qui, this.tabs.length);
    const verso = T.versoCtrlTab(input);
    // Un'azione di Filo che l'utente ci aveva messo prima resta sua.
    if ((inBarra == null && !verso) || T.azioneFiloDaTasto(input)) return false;
    const { modo } = this._modoCtrlTab();
    // Spento, Ctrl+Tab resta alla pagina; Ctrl+PagSu e Ctrl+PagGiù seguono sempre la barra.
    if (inBarra == null && modo === 'spento') return false;
    const incognito = !!this.win._filoIncognito;
    if (inBarra != null || modo === 'barra') {
      const vicina = this.tabs[inBarra != null ? inBarra : T.indiceSchedaVicina(input, qui, this.tabs.length)];
      if (vicina && vicina !== tab) AzioniContate.azione('switch-tab-next-prev', () => this.activate(vicina.id), { incognito });
      return true;
    }
    this._passoRecenti(verso, { dallaShell });
    return dallaShell ? 'visto' : true;
  }

  // Un Tab con Ctrl giù: il primo apre il giro (l'elenco aspetta che Ctrl resti giù), i seguenti scorrono l'elenco.
  // Chromium, preso un tasto, non fa più vedere alla stessa vista nessun rilascio fino al tasto dopo: il rilascio di Ctrl
  // si perderebbe. Per questo la tastiera passa alla fila delle schede, dove i Tab del giro passano senza essere presi
  // (la fila non ne fa niente) e il rilascio arriva; alla fine torna alla scheda davanti.
  _passoRecenti(verso, { dallaShell = false } = {}) {
    const g = this._giroRecenti;
    const primo = !g.aperto;
    const ids = primo ? SchedeRecenti.perUso(this.tabs, this.activeId).map((t) => t.id) : null;
    if (g.passo(ids, verso) == null) return;
    if (!dallaShell) {
      this._giroDallaPagina = true;
      try { this.win.webContents.focus(); } catch (_) {}
    }
    if (!primo) {
      if (ElencoRecenti.aperto(this.win)) ElencoRecenti.scegli(this.win, g.indice);
      else this._mostraElenco();
      return;
    }
    ElencoRecenti.prepara(this.win);
    clearTimeout(this._timerElenco);
    this._timerElenco = setTimeout(() => { if (g.aperto) this._mostraElenco(); }, this._modoCtrlTab().elencoMs);
  }

  _mostraElenco() {
    clearTimeout(this._timerElenco);
    const g = this._giroRecenti;
    if (!g.aperto) return;
    const voci = g.lista.map((id) => {
      const t = this.tabs.find((x) => x.id === id) || {};
      let indirizzo = '';
      try { if (/^https?:/i.test(t.url || '')) indirizzo = new URL(t.url).hostname.replace(/^www\./i, ''); } catch (_) {}
      return { titolo: t.title || t.url || '', indirizzo, icona: t.favicon || '' };
    });
    ElencoRecenti.mostra(this.win, voci, g.indice, { scegli: (i) => { g.punta(i); this._fineGiro(); } });
  }

  // Chiude il giro: porta davanti la scheda scelta, o con `annulla` resta dov'era.
  _fineGiro({ annulla = false } = {}) {
    clearTimeout(this._timerElenco);
    const g = this._giroRecenti;
    if (!g || !g.aperto) return;
    const id = g.chiudi({ annulla });
    ElencoRecenti.nascondi(this.win);
    const dallaPagina = this._giroDallaPagina;
    this._giroDallaPagina = false;
    if (id && id !== this.activeId && this.tabs.some((t) => t.id === id)) {
      AzioniContate.azione('switch-tab-next-prev', () => this.activate(id), { incognito: !!this.win._filoIncognito });
    }
    // Partito da una pagina, la tastiera torna alla scheda davanti, nuova o quella di prima; a finestra lasciata, quando
    // ci si torna.
    if (!dallaPagina) return;
    if (this.win.isFocused()) this._tastieraAllaSchedaAttiva({ ancheDallaShell: true });
    else this.win.once('focus', () => { if (!this._giroRecenti.aperto) this._tastieraAllaSchedaAttiva({ ancheDallaShell: true }); });
  }

  // Una scheda chiusa durante il giro esce dall'elenco.
  _recentiSenza(id) {
    const g = this._giroRecenti;
    if (!g || !g.aperto) return;
    g.togli(id);
    if (!g.aperto) { clearTimeout(this._timerElenco); ElencoRecenti.nascondi(this.win); } else if (ElencoRecenti.aperto(this.win)) this._mostraElenco();
  }

  // I tasti del browser (#404, #685) da qualunque vista della finestra abbia il fuoco: la scheda, e la barra
  // laterale aperta da tastiera (#871 giro 9). `tab` è la scheda su cui agire. true = preso.
  tastoDelBrowser(input, tab) {
    if (!input || !tab) return false;
    // La tastiera può restare un attimo su una scheda di dietro che si carica (#871.5): i tasti valgono per quella davanti.
    if (tab.id !== this.activeId && this.tabs.includes(tab)) tab = this.tabs.find((t) => t.id === this.activeId) || tab;
    // I tasti di chi arriva da un altro browser, per nome (#1468): anche quelli che Filo non usa.
    if (input.type === 'keyDown') Strade.misura('tasto', input, { incognito: this.incognito });
    // Ctrl+Tab, Ctrl+Shift+Tab (#590.14, per uso recente #2376) e Ctrl+PagSu/PagGiù, compreso il rilascio di Ctrl.
    if (this._tastoCtrlTab(input, tab)) return true;
    // Il tasto che ha chiuso un giro vale per la scheda scelta.
    if (tab.id !== this.activeId) tab = this.tabs.find((t) => t.id === this.activeId) || tab;
    // Salto alla N-esima scheda: Alt+cifra su Windows/Linux, Cmd+cifra su
    // Mac (lì Opzione+cifra scrive un simbolo, e prendercela impediva di
    // digitarlo). Quale combinazione sia, e come si chiama nell'elenco delle
    // scorciatoie, lo decide un posto solo: src/shared/tasti.js.
    // Intercettiamo qui (per-webContents) invece che con un globalShortcut
    // OS-wide, così la combinazione resta disponibile alle altre app.
    if (input.type === 'keyDown') {
      // Il numero di schede serve alla regola: su Mac la cifra 9 è "l'ultima
      // scheda", perché lo 0 lì è lo zoom e non può essere anche la decima.
      const idx = indiceSaltoScheda(input, undefined, this.tabs.length);
      if (idx != null) {
        const target = this.tabs[idx];
        if (target) {
          AzioniContate.azione('switch-tab-by-number', () => this.activate(target.id), { incognito: !!this.win._filoIncognito });
          return true;
        }
      }
    }
    // Indietro e avanti (#685). Qui, nel main, e non nel content script:
    // `before-input-event` arriva PRIMA che il documento veda il tasto, così
    // la combinazione vale anche con un campo di testo a fuoco e anche sulle
    // pagine dove i content script non girano (le filo:// e quelle bloccate).
    // Quale combinazione sia lo decide src/shared/tasti.js: su Mac è Cmd+[ e
    // Cmd+], perché lì Opzione+freccia muove il cursore.
    if (input.type === 'keyDown') {
      const verso = comandoNavigazione(input);
      if (verso) {
        Strade.misura('cronologia', verso, 'alt_freccia', { incognito: this.incognito });
        AzioniContate.azione('navigate-back-forward', () => this.navigaCronologia(verso, tab.id), { incognito: !!this.win._filoIncognito });
        return true;
      }
    }
    // #404 — Ctrl/Cmd+T/W/L/R "da browser". La shell (src/renderer/shell.js)
    // le gestisce nel keydown della barra, ma quel keydown NON riceve eventi
    // quando il focus è dentro una pagina (WebContentsView): risultato, le
    // scorciatoie erano morte proprio mentre si naviga un sito — il caso più
    // comune. Come per il salto di scheda qui sopra, le intercettiamo per-webContents
    // così valgono anche dalle pagine. In un browser questi tasti sono
    // riservati alla shell e vincono SEMPRE sulla pagina: preventDefault li
    // toglie al contenuto (niente doppio reload su Ctrl+R, ecc.). Escludiamo
    // Alt per non catturare AltGr (Ctrl+Alt su Windows), che sui layout
    // europei serve a digitare caratteri mentre si scrive nella pagina.
    // `tab` è la scheda davanti, quella che l'utente sta guardando.
    if (input.type === 'keyDown' && (input.control || input.meta) && !input.alt) {
      const k = String(input.key || '').toLowerCase();
      const conta = (azione, fn) => { AzioniContate.azione(azione, fn, { incognito: !!this.win._filoIncognito }); return true; };
      // Con Shift riapre l'ultima scheda chiusa, come in ogni browser (#1476); tenuto premuto non svuota l'archivio.
      const strada = (azione) => Strade.misura('azione', azione, 'scorciatoia', { incognito: this.incognito });
      if (k === 't' && input.shift) return input.isAutoRepeat || conta('reopen-closed-tab', () => this.riapriChiusa({ tasto: 'ctrl_shift_t' }).catch(() => {}));
      if (k === 't') { strada('newTab'); return conta('new-tab', () => this.openTab('filo://newtab/')); }
      if (k === 'w') return conta('close-tab', () => this.closeTab(tab.id, { via: 'ctrl_w' }));
      if (k === 'l') return conta('address-bar', () => this.vaiAScrivereUnIndirizzo(tab.id, { tasto: 'ctrl_l' }).catch(() => {}));
      if (k === 'r') { strada('reload'); return conta('reload', () => this.reload(tab.id)); }
    }
    return false;
  }
  // Le pagine dietro (o davanti) nella cronologia della scheda, dalla più vicina: il tasto destro su
  // Indietro e Avanti della barra laterale le elenca, e sceglierne una ci torna con vaiAllaVoce.
  vociCronologia(verso, id) {
    const tab = this.tabs.find((t) => t.id === (id || this.activeId));
    const h = tab && tab.view.webContents.navigationHistory;
    if (!h || typeof h.getEntryAtIndex !== 'function') return [];
    const attiva = h.getActiveIndex();
    const passo = verso === 'avanti' ? 1 : -1;
    const out = [];
    for (let i = attiva + passo; i >= 0 && i < h.length(); i += passo) {
      const e = h.getEntryAtIndex(i);
      if (e) out.push({ indice: i, titolo: String(e.title || ''), url: String(e.url || '') });
    }
    return [...out, ...Storia.elenco(tab.storia, verso, h.length())];
  }

  vaiAllaVoce(id, indice) {
    const tab = this.tabs.find((t) => t.id === id);
    const h = tab && tab.view.webContents.navigationHistory;
    const i = Math.round(Number(indice));
    if (!h || !Number.isFinite(i) || i === h.getActiveIndex()) return;
    tab._gestoFiloAt = Date.now();
    const f = Storia.fuori(i, h.length());
    if (f) { this._vaiFuori(tab, f.verso, f.k); return; }
    if (this._caduta(tab)) {
      const vista = this._vociDellaVista(tab);
      const dove = vista.indici.indexOf(i);
      if (dove >= 0 && this._passoDallaCaduta(tab, dove - vista.attiva)) return;
    }
    tab._passoStoria = true;
    h.goToIndex(i);
  }

  // ── la cronologia oltre la vista (src/main/tabs/storia.js) ──
  _urlUtente(raw, wc = null) {
    const NE = globalThis.SN_NET_ERROR;
    return (NE && NE.targetOf(raw)) || fileDellErrore(raw, wc) || raw;
  }

  // La pagina che la vista appena nata sta ancora caricando: fino al primo commit la sua cronologia è vuota.
  _inArrivo(tab) {
    const n = tab && tab._vistaNuova;
    return (n && tab.view && n.wc === tab.view.webContents && n.meta) || { url: '' };
  }

  // Chiusa prima che risponda, una scheda partita verso un sito si ricorda e si archivia su quel sito, non sulla
  // pagina lasciata, che la vista nuova non mostra più (#2934.1).
  _indirizzoDaRicordare(tab) {
    const inArrivo = this._inArrivo(tab).url;
    if (inArrivo) return inArrivo;
    return typeof tab.url === 'string' ? tab.url : '';
  }

  _vociDellaVista(tab) {
    const inArrivo = this._inArrivo(tab);
    try {
      const h = tab.view.webContents.navigationHistory;
      const entries = [];
      for (let i = 0; i < h.length(); i++) entries.push(h.getEntryAtIndex(i) || {});
      return Storia.vociDellaVista(entries, h.getActiveIndex(), (u) => this._urlUtente(u, tab.view.webContents), inArrivo);
    } catch (_) { return Storia.vociDellaVista([], 0, (u) => u, inArrivo); }
  }

  // La cronologia intera della scheda per chi la tiene oltre la sessione: archivio e sessione salvata (#2886.3).
  _storiaDaConservare(tab) {
    try { return Storia.perConservare(Storia.conserva(tab.storia, this._vociDellaVista(tab), 'stessa', String(tab.url || ''))); } catch (_) { return null; }
  }

  // Indietro e Avanti hanno dove andare: nella vista, o nella cronologia che la scheda ha tenuto da quelle di prima.
  puoTornare(tab, verso, wc = tab && tab.view && tab.view.webContents) {
    if (!tab || !wc) return false;
    let inVista = false;
    try { inVista = verso === 'avanti' ? canGoFwd(wc) : canGoBack(wc); } catch (_) {}
    const s = tab.storia;
    return inVista || !!(s && (verso === 'avanti' ? s.dopo : s.prima).length);
  }

  _vaiFuori(tab, verso, k) {
    const salto = Storia.salta(tab.storia, this._vociDellaVista(tab).voci, verso, k);
    if (!salto) return false;
    if (this._maybeBlockNavigation(tab, salto.meta.url)) return true;
    tab.storia = salto.storia;
    this._recreateView(tab, salto.meta.url, { storia: true, titolo: salto.meta.titolo });
    return true;
  }

  // Ogni cambio di voce della vista in primo piano passa di qui, e una regola sola (Storia.movimento) ne dà i due esiti:
  // una pagina nuova toglie il davanti tenuto fuori dalla vista, e l'ora d'arrivo della pagina segue lo stesso passo
  // (#1717.1). Passo è anche quello chiesto da Filo (Indietro, Avanti, l'elenco) o la vista rinata su una voce.
  // `documento`: arriva un documento nuovo; altrimenti la pagina resta quella arrivata allora (pushState, ancora).
  _misuraStoria(tab, wc, url, { documento = false } = {}) {
    let ora = null;
    let vista = null;
    try {
      vista = this._vociDellaVista(tab);
      ora = { wc, ...this._statiDellaVista(wc), zeroVoce: vista.indici[0] === 0 };
    } catch (_) { return; }
    const prima = tab._misuraStoria && tab._misuraStoria.wc === wc ? tab._misuraStoria : null;
    const passo = tab._passoStoria || tab._arrivoStorico === wc;
    const mossa = Storia.movimento(prima, ora, passo);
    if (mossa === 'nuova' && tab.storia && tab.storia.dopo.length) tab.storia = { prima: tab.storia.prima, dopo: [] };
    // La voce scartata da Chromium porta via la sua ora, e quelle dopo scendono di un posto con le loro voci.
    if (!passo && prima && prima.zeroVoce && Storia.scartata(prima, ora)) {
      tab._arrivo = Arrivo.scala(tab._arrivo, (tab.storia && tab.storia.prima.length) || 0);
    }
    tab._misuraStoria = ora;
    tab._passoStoria = false;
    if (tab._arrivoStorico === wc) tab._arrivoStorico = null;
    let pos = null;
    try { pos = Storia.posizione(tab.storia, vista, ora.a); } catch (_) {}
    segnaPagina(tab, url, { inPagina: !documento, storico: mossa === 'storia', pos });
  }

  // Lo stato che Chromium tiene per ogni voce distingue il ritorno di una voce da una voce nuova allo stesso indirizzo,
  // e la voce che scarta oltre il suo tetto di 50 (#1717.1).
  _statiDellaVista(wc) {
    const h = wc.navigationHistory;
    const n = h.length();
    const a = h.getActiveIndex();
    const voce = (i) => (i >= 0 && i < n ? h.getEntryAtIndex(i) : null) || {};
    const stato = (i) => String(voce(i).pageState || '');
    return { n, a, url: String(voce(a).url || ''), avanti: String(voce(a + 1).url || ''), stato: stato(a), statoAvanti: stato(a + 1), statoZero: stato(0), statoUno: stato(1) };
  }

  // Lo stato di una voce che si lascia arriva a Chromium anche dopo l'arrivo della pagina seguente: si rilegge alla
  // partenza del passo dopo, quando c'è.
  _rileggiStatiStoria(tab, wc) {
    const prima = tab._misuraStoria;
    if (!prima || prima.wc !== wc) return;
    try {
      const s = this._statiDellaVista(wc);
      if (s.n === prima.n && s.a === prima.a) tab._misuraStoria = { ...prima, avanti: s.avanti, statoAvanti: s.statoAvanti, statoUno: s.statoUno };
    } catch (_) {}
  }

  goForward(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab._gestoFiloAt = Date.now();
    if (!canGoFwd(tab.view.webContents)) { this._vaiFuori(tab, 'avanti', 0); return; }
    if (this._caduta(tab) && this._passoDallaCaduta(tab, 1)) return;
    const meta = this._vocePassoStoria(tab, 1);
    if (meta && this._maybeBlockNavigation(tab, meta)) return;
    tab._passoStoria = true;
    AzioniContate.scheda(tab.view.webContents);
    if (tab.view.webContents.navigationHistory?.canGoForward()) {
      tab.view.webContents.navigationHistory.goForward();
    } else if (tab.view.webContents.canGoForward?.()) {
      tab.view.webContents.goForward();
    }
  }

  reload(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab._gestoFiloAt = Date.now();
    // Una scheda ancora in coda non ha niente da ricaricare: chi lo chiede la vuole adesso.
    if (tab._rinviata) {
      if (!this.codaRiapertura.subito(tab)) this._caricaRinviata(tab);
      return;
    }
    if (this._caduta(tab) && this._passoDallaCaduta(tab, 0)) return;
    // #327 — parità di cammini: ricaricare una scheda che mostra la pagina
    // d'errore deve RITENTARE il sito fallito (come il bottone "Riprova"),
    // non ricaricare la pagina d'errore stessa.
    const NE = globalThis.SN_NET_ERROR;
    let current = '';
    try { current = tab.view.webContents.getURL() || ''; } catch (_) {}
    const target = NE && NE.targetOf(current);
    // La pagina «Sito bloccato» ricaricata resta sé stessa finché il sito è in lista (#590).
    if (NE && NE.isBlockedPageUrl(current) && this._decisioneBlocco(tab, target)) {
      try { tab.view.webContents.reload(); } catch (_) {}
      return;
    }
    if (this._maybeBlockNavigation(tab, target || current)) return;
    AzioniContate.scheda(tab.view.webContents);
    // Chi ricarica accetta di perdere il testo: il passaggio di «Resta connesso» rinviato si fa adesso.
    if (!target && tab._passaggioRinviato) {
      this._passaggioDopoCambio(tab, { chiesta: true });
      return;
    }
    if (target) {
      this._segnaRiprova(tab, current);
      try { tab.view.webContents.loadURL(target); } catch (_) {}
      return;
    }
    const file = fileDellErrore(current, tab.view.webContents);
    if (file) {
      try { tab.view.webContents.loadURL(file); } catch (_) {}
      return;
    }
    tab.view.webContents.reload();
  }

  // Le WebContentsView native si compongono SEMPRE sopra l'HTML della shell e ignorano lo
  // z-index: un pannello che sborda finirebbe sotto, quindi la vista si nasconde.
  setActiveVisible(visible) {
    const tab = this.tabs.find((t) => t.id === this.activeId);
    if (tab) tab.view.setVisible?.(visible);
    // Con la scheda davanti nascosta, una di dietro allargata per la sua anteprima si vedrebbe.
    this._attivaNascosta = !visible;
    if (visible) this.anteprime.riprendi(); else this.anteprime.interrompi();
    this.avvisoSito.nascondi(!visible);
    this.riquadri.posa();
    this.schermoPieno.posa();
    this.propostaEmail.posa();
    this.strato.posa();
  }

  // Solo la scheda davanti si vede; una aperta dietro resta «visibile» a 0×0 finché non ha l'anteprima (#430).
  _visibile(t) {
    return t.id === this.activeId || this.anteprime.tieneSveglia(t) || t.id === this._editorSotto;
  }

  // #2389 — l'editor che nasce dal campo si disegna sotto la scheda davanti, a misura piena: quando viene davanti è
  // già pronto, senza lampo né salto. Regia: services/editorDalCampo.js.
  arrivoSotto(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || id === this.activeId) return false;
    this._editorSotto = id;
    try { this.win.contentView.addChildView(tab.view, 0); } catch (_) {}
    try { tab.view.setVisible?.(true); } catch (_) {}
    this.layout();
    return true;
  }

  fineArrivo(id) {
    if (this._editorSotto !== id) return;
    this._editorSotto = null;
    for (const t of this.tabs) t.view.setVisible?.(this._visibile(t));
    this.layout();
  }


  // Altezza di chrome riservata in alto: 0 a tutto schermo (vedi _corniceSalita), solo la fila di tab
  // se in chrome compatto (barra indirizzi nascosta), altrimenti l'intera shell.
  // A questo si somma l'eventuale topInset dei dropdown.
  _altezzaCornice() {
    if (this._corniceSalita()) return 0;
    return (this.chromeCompact ? this.tabRowHeight : this.shellHeight) + this.topInset;
  }

  // Il posto della pagina: sotto la cornice, a destra della barra laterale bloccata che la spinge (#1431).
  // Chi si allinea alla pagina legge i bounds della sua vista, non ricalcola.
  _areaPagina() {
    const [w, h] = this.win.getContentSize();
    const top = this._altezzaCornice();
    const x = Math.min(Math.max(0, w - 1), this.barra ? this.barra.spazio() : 0);
    return { x, y: top, width: Math.max(0, w - x), height: Math.max(0, h - top) };
  }

  layout() {
    const [w, h] = this.win.getContentSize();
    for (const tab of this.tabs) {
      if (tab.id === this.activeId) {
        const b = this._areaPagina();
        tab.view.setBounds(b);
        if (process.env.FILO_SMOKE) {
          console.log(`[layout] tab ${tab.id.slice(0, 6)} active bounds`, JSON.stringify(b), 'win', w, 'x', h);
        }
      } else if (this.anteprime.inCattura(tab) || tab.id === this._editorSotto) {
        tab.view.setBounds(this._areaPagina());
      } else {
        tab.view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
      }
    }
    for (const r of riserveDi(this)) r.posa();
    // L'ordine conta: l'avviso del sito sta sopra la scheda, gli avvisi della barra sopra di lui.
    this.avvisoSito.posa();
    this.riquadri.posa();
    this.avvisi.posa();
    this.schermoPieno.posa();
    this.propostaEmail.posa();
    this.conferme.posa();
    this.barra.posa();
    this.strato.posa();
  }

  // ─── zoom da tastiera quando il focus è sulla barra di Filo ────────────
  // Sulla scheda Ctrl +/-/0 li prende tabs/tabZoom.js; appena l'utente clicca
  // una scheda il focus passa alla barra e i tasti arrivano qui (#404). Vanno
  // alla scheda attiva dalla stessa porta, così l'opt-out dell'editor resta uno.
  _wireShellZoomKeys() {
    const shellWc = this.win && this.win.webContents;
    if (!shellWc || typeof shellWc.on !== 'function') return;
    shellWc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || !globalThis.SN_ZOOM || !globalThis.SN_ZOOM.tastoZoom(input)) return;
      event.preventDefault();
      const active = this.tabs.find((t) => t.id === this.activeId);
      if (active) zoomDaTasto(active.view.webContents, input);
    });
    // Stessa asimmetria per indietro/avanti: appena si clicca una scheda il
    // fuoco lascia la pagina e da lì il tasto non passava da nessuna parte.
    shellWc.on('before-input-event', (event, input) => {
      // Ctrl+Tab e il rilascio di Ctrl dalla fila delle schede passano dalla stessa porta della pagina (#2376).
      // Col fuoco sulla barra i tasti del browser li fa la shell (src/renderer/shell.js): qui si contano e basta (#1468).
      if (input.type === 'keyDown') Strade.misura('tasto', input, { incognito: this.incognito });
      const attiva = this.tabs.find((t) => t.id === this.activeId);
      const giroAperto = this._giroRecenti.aperto;
      const ct = attiva ? this._tastoCtrlTab(input, attiva, { dallaShell: true }) : false;
      if (ct === true) event.preventDefault();
      if (ct || input.type !== 'keyDown') return;
      // Un tasto che ha chiuso il giro (Ctrl+W con Ctrl ancora giù) vale per la scheda scelta: lo fa il main, perché la
      // fila delle schede saprebbe della scheda nuova solo dopo il tasto.
      const scelta = giroAperto && this.tabs.find((t) => t.id === this.activeId);
      if (scelta && scelta !== attiva && this.tastoDelBrowser(input, scelta)) { event.preventDefault(); return; }
      const verso = comandoNavigazione(input);
      if (verso) {
        event.preventDefault();
        Strade.misura('cronologia', verso, 'alt_freccia', { incognito: this.incognito });
        this.navigaCronologia(verso);
        return;
      }
      const fuoriDalCampo = comandoNavigazioneFuoriDalCampo(input);
      if (fuoriDalCampo) this._navigaSeNonScrive(shellWc, fuoriDalCampo);
    });
  }

  // Zoom della scheda attiva chiesto da fuori la tastiera (oggi: la chat).
  // Passa dalla STESSA porta dei tasti, così la memoria per sito e l'opt-out
  // delle pagine che zoomano da sé restano di chi già li tiene. Il preload
  // risponde con la percentuale che ha davvero applicato: chi chiede un valore
  // fuori scala deve poterlo dire all'utente invece di tacere il taglio.
  // Il cambio applicato diventa un evento del filo nel contesto di chi l'ha chiesto (#867).
  async applicaZoom(spec, bersaglio = null) {
    const tab = bersaglio || this.tabs.find((t) => t.id === this.activeId);
    const esito = await this._chiediZoom(tab, spec);
    if (esito && typeof esito.prima === 'number' && typeof esito.percentuale === 'number') {
      if (esito.prima !== esito.percentuale) this._zoomCambiato(tab, esito.percentuale);
      try {
        require('./services/registroCambi').registraZoom(
          { host: ospiteDelloZoom(tab.url), prima: esito.prima, dopo: esito.percentuale },
          { incognito: !!this.incognito },
        );
      } catch (_) {}
    }
    return esito;
  }

  // Lo zoom ritrovato entrando in un sito (#1473): Filo l'ha rimesso da sé, e riportarlo al 100% prima di averlo toccato
  // lo disfa. Una pagina dello stesso sito nella stessa scheda è la stessa visita.
  _zoomDellaVisita(tab, wc, url) {
    const ospite = ospiteDelSito(url);
    const livello = this._zoomDelSito(wc, ospite);
    const prima = tab._ospiteVisita;
    tab._ospiteVisita = ospite;
    if (ospite && ospite === prima) return;
    tab._zoomRicordato = false;
    if (!ospite || !(Math.abs(livello) > 0.005)) return;
    tab._zoomRicordato = true;
    ContatoriHomePagina.misura('fatto', 'zoom_ricordato', { incognito: !!this.incognito });
  }
  // Ogni documento di un sito si apre al livello che Filo ricorda per lui, anche in una scheda nuova (#2767): lo zoom
  // del webFrame vale per la sola scheda, e la memoria per sito di Chromium non si accende. Ritorna il livello di adesso.
  _zoomDelSito(wc, ospite) {
    let ora = 0;
    try { ora = wc.getZoomLevel() || 0; } catch (_) { ora = 0; }
    const ricordato = ospite ? this._zoomPerSito.livello(ospite) : null;
    if (ricordato == null || Math.abs(ricordato - ora) < 1e-6) return ora;
    try { wc.send('filo:zoom-ricordato', ricordato); } catch (_) {}
    return ricordato;
  }
  // Il livello che l'utente ha dato a una scheda di un sito: lo ricorda la memoria, e le altre schede aperte su quel
  // sito con la stessa memoria lo seguono subito, come in Chrome (#2815.2): rimaste indietro, ci saltavano di colpo al
  // primo collegamento seguito. Il livello rimesso dalla memoria non è un ritrovato: lì l'ha scelto l'utente adesso.
  _zoomDatoAlSito(origine, livello) {
    let url = '';
    try { url = origine.getURL(); } catch (_) {}
    const ospite = ospiteDelSito(url);
    const n = Number(livello);
    if (!ospite || !Number.isFinite(n)) return;
    const Z = globalThis.SN_ZOOM;
    this._zoomPerSito.ricorda(ospite, Z ? Z.limita(n) : n);
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (!tm || tm._zoomPerSito !== this._zoomPerSito || !Array.isArray(tm.tabs)) continue;
      for (const t of tm.tabs) {
        const wc = t && t.view && t.view.webContents;
        if (!wc || wc === origine || wc.isDestroyed()) continue;
        let qui = '';
        try { qui = wc.getURL(); } catch (_) {}
        if (ospiteDelSito(qui) !== ospite) continue;
        t._zoomRicordato = false;
        tm._zoomDelSito(wc, ospite);
      }
    }
  }
  // «Rimetti com'era» uno zoom senza schede del sito aperte: si rimette la memoria, da cui il sito ripartirà (#2815.2).
  // Un sito che la memoria non conosce si riapre al 100%. true = adesso il sito riparte da `percentuale`.
  zoomRicordatoSulSito(host, percentuale) {
    const Z = globalThis.SN_ZOOM;
    const voluta = Math.round(Number(percentuale));
    if (!Z || !host || !Number.isFinite(voluta)) return false;
    const ricordato = this._zoomPerSito.livello(host);
    const ora = Z.percentuale(ricordato || 0);
    if (ora === voluta) return true;
    // Solo un host che la memoria conosce: ci arriva soltanto da ospiteDelSito, quindi è un sito.
    if (ricordato == null) return false;
    this._zoomPerSito.ricorda(host, Z.limita(Z.livello(voluta)));
    try {
      require('./services/registroCambi').registraZoom({ host, prima: ora, dopo: voluta }, { incognito: !!this.incognito });
    } catch (_) {}
    return true;
  }
  _zoomCambiato(tab, dopo) {
    if (!tab || !tab._zoomRicordato) return;
    tab._zoomRicordato = false;
    if (Math.round(Number(dopo)) === 100) ContatoriHomePagina.misura('disfatto', 'zoom_ricordato', { incognito: !!this.incognito });
  }

  // «Rimetti com'era» uno zoom: sulla scheda di quel sito che si vede, o su un'altra dello stesso sito.
  async zoomSulSito(host, percentuale) {
    const stessi = this.tabs.filter((t) => t.view && ospiteDelloZoom(t.url) === host);
    if (!stessi.length) return false;
    const tab = stessi.find((t) => t.id === this.activeId) || stessi[0];
    const esito = await this.applicaZoom({ percentuale }, tab);
    return !!(esito && !esito.muto);
  }

  _chiediZoom(active, spec) {
    if (!active || !active.view) return Promise.resolve(null);
    // Nessuna risposta è diverso da «non c'è nessuna scheda», e chi riferisce all'utente deve poterlo dire.
    return chiediAllaPagina(active.view.webContents, { canale: 'filo:zoom-key', eco: 'filo:zoom-applicato', dati: spec, attesaMs: 2000 })
      .then((r) => r || { muto: true });
  }


  _wireEvents(tab) {
    const wc = tab.view.webContents;
    // Tasti dello zoom e gesti dei riquadri: li tiene il main, non la pagina (#686.1).
    installZoom(wc);
    this._registraPermessoRichieste(tab);
    try { wc.once('destroyed', () => this.visite.chiusa(wc)); } catch (_) {}
    this._seguiPercorso(tab, wc);
    const update = (patch) => {
      Object.assign(tab, patch);
      this._broadcast();
    };
    // Una pagina di Filo che scala il proprio contenuto (l'editor scala il
    // foglio) dichiara qui a quanto sta: il livello della finestra per lei
    // resta 100%, e senza questo Filo riferirebbe in chat il numero sbagliato
    // (#686). Il canale è quello della singola scheda: muore con lei.
    try {
      wc.ipc.on('filo:zoom-proprio', (_e, perc) => {
        const n = Math.round(Number(perc));
        tab.zoomProprio = Number.isFinite(n) && n > 0 ? n : null;
      });
    } catch (_) {}
    // Una raffica di tasti o di rotella finita: un evento del filo (#867). Solo dal frame principale,
    // e solo numeri dentro i limiti dello zoom.
    try {
      wc.ipc.on('filo:zoom-registra', (e, d) => {
        if (e.senderFrame && wc.mainFrame && e.senderFrame !== wc.mainFrame) return;
        const Z = globalThis.SN_ZOOM;
        const dentro = (x) => Number.isFinite(Number(x)) && (!Z || (Number(x) >= Z.MIN_PERCENTUALE - 1 && Number(x) <= Z.MAX_PERCENTUALE + 1));
        if (!d || !dentro(d.prima) || !dentro(d.dopo)) return;
        const R = require('./services/registroCambi');
        R.con({ via: 'interfaccia', dove: 'zoom' }, () => R.registraZoom(
          { host: ospiteDelloZoom(tab.url), prima: d.prima, dopo: d.dopo },
          { incognito: !!this.incognito },
        ));
        // Una raffica di zoom è un'azione contata (#1461): dal menu, dai tasti o dalla rotella, a effetto immediato.
        AzioniContate.azione('page-zoom', () => {}, { incognito: !!this.incognito });
        this._zoomCambiato(tab, d.dopo);
      });
    } catch (_) {}
    // Il livello che il preload ha appena scritto, da qualunque strada (tasti, rotella, chat, tasto destro, annulla):
    // è quello del sito, per le altre schede e per quelle nuove. Solo dal frame principale.
    try {
      wc.ipc.on('filo:zoom-livello', (e, livello) => {
        if (e.senderFrame && wc.mainFrame && e.senderFrame !== wc.mainFrame) return;
        this._zoomDatoAlSito(wc, livello);
      });
    } catch (_) {}
    // In modalità "contenuto a tutto schermo" la pagina copre la barra, quindi
    // Esc deve riportare la shell. Intercettiamo il tasto prima che la pagina lo
    // gestisca (vale anche per i siti esterni, senza dipendere dai content script).
    // Fullscreen richiesto dalla pagina (pulsante "schermo intero" di un player
    // video, requestFullscreen()): Electron emette enter/leave-html-full-screen.
    // Senza questi handler la view restava confinata sotto la barra e il video
    // non copriva davvero lo schermo. Riusiamo la stessa modalità del menu
    // (view a tutta finestra + fullscreen OS), marcandola come page-initiated.
    // Qui la richiesta è già passata: chi non doveva ottenerla si ferma prima,
    // nel gestore dei permessi della sessione (#514, `installaPermessi`). Non
    // si rifiuta da qui perché quando questo evento arriva la finestra è già a
    // tutto schermo e la modalità è già stata adottata.
    wc.on('enter-html-full-screen', () => {      this.pageFullscreen = true;
      this.pageFullscreenTabId = tab.id;
      // Dentro lo schermo intero di Filo un video si prende tutto lo schermo: le schede scese tornano su.
      this.schedeInAlto.nascondi();
      this.setContentFullscreen(true);
      this._schermoPienoChiesto(tab);
      // Davanti può già esserci la scheda che la pagina ha aperto con lo stesso clic: la pillola è per chi si vede.
      this._avvisaSchermoPieno();
    });
    wc.on('leave-html-full-screen', () => {      // Solo la scheda che l'aveva chiesto spegne la modalità: l'uscita di una pagina appena
      // rifiutata non deve portarsi via lo schermo intero acceso dall'utente.
      if (!this.pageFullscreen || this.pageFullscreenTabId !== tab.id) return;
      this.pageFullscreen = false;
      this.pageFullscreenTabId = null;
      this.setContentFullscreen(false);
    });
    collegaScorciatoie(wc, () => this.win);
    wc.on('input-event', (_e, input) => { if (input.type === 'mouseDown') this._fineGiro({ annulla: true }); });
    this._sbGuardiaTastiera(tab, wc);
    // Una scheda di dietro che si carica si prende la tastiera da sola (#871.5): torna a quella davanti.
    wc.on('focus', () => setImmediate(() => {
      if (tab.id !== this.activeId && tab.view.webContents === wc && this.tabs.includes(tab)) this._tastieraAllaSchedaAttiva();
    }));
    this._sbSeguiPuntatore(tab, wc);
    this.riquadri.segui(wc);
    wc.on('did-frame-navigate', (_e, _url, _codice, _testo, _principale, processId, routingId) => EscAiPezziDiFilo.dimentica(wc, processId, routingId));
    wc.on('before-input-event', (event, input) => {
      // #514 — si segna qui perché questo evento arriva PRIMA che il documento
      // veda il tasto, ed è dentro quel giro che la pagina chiede lo schermo.
      tab._ultimoInputEsc = String(input.key || '') === 'Escape' || String(input.code || '') === 'Escape';
      Strade.misura('inputScheda', tab, input);
      if (staRegistrandoTasti(wc)) return;
      if (this.strato.tasto(input)) {
        event.preventDefault();
        return;
      }
      // La barra laterale prima di tutto: il suo tasto, e l'Esc che la chiude prima della modalità.
      if (this.barra.tasto(input)) {
        event.preventDefault();
        return;
      }
      // Con l'email proposta sotto un campo, frecce, Invio ed Esc scelgono o la chiudono prima della pagina e della modalità.
      if (this.propostaEmail.tasto(wc, input)) {
        event.preventDefault();
        return;
      }
      // Un riquadro di Filo aperto sopra la pagina si chiude prima della modalità, come quando stava nel documento.
      if (this.riquadri.tasto(wc, input)) {
        event.preventDefault();
        return;
      }
      // Fuori dallo schermo intero solo con un menu o un riquadro di Filo aperto: senza, l'Esc resta della pagina, subito
      // e coi suoi tasti (#1715.1, #1715.2). Sullo schermo pieno del video l'Esc che Filo non usa è l'uscita, come per
      // il browser che se lo prende.
      if (EscAiPezziDiFilo.tasto(wc, input, (w, mod) => {
        if (this.schermoPienoDi(w)) this.setContentFullscreen(false);
        else EscAiPezziDiFilo.allaPagina(w, mod);
      }, { soloConPezzi: !this.contentFullscreen })) {
        event.preventDefault();
        return;
      }
      if (input.type === 'keyDown' && input.key === 'Escape') {
        if (this.handleFullscreenEscape(tab.id)) {
          event.preventDefault();
          return;
        }
      }
      if (this.tastoDelBrowser(input, tab)) { event.preventDefault(); return; }
      // Cmd+freccia resta alla pagina: se non la usa, la rimanda il suo preload (`cmdFrecciaNonUsata`).
      if (input.type === 'keyDown') {
        const fuoriDalCampo = comandoNavigazioneFuoriDalCampo(input);
        if (fuoriDalCampo) wc._filoCmdFreccia = { verso: fuoriDalCampo, t: Date.now() };
      }
    });
    // Navigazione main-frame iniziata dalla pagina (click su link,
    // window.location). Due casi richiedono di RICREARE la view invece di
    // lasciarla navigare in-place, perché preload/partizione sono fissati alla
    // creazione del WebContents:
    //   1) SICUREZZA — confine di fiducia interno↔esterno: una pagina interna
    //      che naviga verso il web (o viceversa) non deve riusare il preload
    //      privilegiato. Ricreiamo con il preload corretto per la destinazione.
    //   2) Privacy — sito diverso in modalità privacy: serve un'altra partizione.
    // Best-effort: i redirect lato server a metà caricamento possono sfuggire a
    // will-navigate; la rete di sicurezza è il gate d'origine in
    // internal-preload.js, che non espone le API se l'origine non è filo:.
    // Un invito chiesto da un riquadro della pagina (un pulsante che lo apre in un iframe nascosto) segue la regola della pagina intera (#664).
    wc.on('will-frame-navigate', (event) => fermaInvitoNelRiquadro(event, { win: this.win, wc }));
    wc.on('will-frame-navigate', (event) => this._sbRiquadro(tab, wc, event));
    // Un collegamento al web dentro la cornice di una pagina del computer: la CSP (frame-src file:) ferma il salto prima
    // di will-frame-navigate, quindi col clic il sito si apre in una scheda normale dall'inizio del salto, come dalla
    // pagina principale (#1905.12, #2886.2), e la cornice torna dov'era. Solo da una cornice che mostra già un file: una
    // che nasce col sito dentro resta chiusa, senza spendere il clic dell'utente.
    wc.on('did-start-navigation', (event) => {
      const url = String((event && event.url) || '');
      if (!event || event.isMainFrame !== false || event.isSameDocument || !WEB.test(url) || !FileDelComputer.inSessioneDiFile(wc)) return;
      let da = '';
      try { da = String((event.frame && event.frame.url) || ''); } catch (_) {}
      if (!/^file:/i.test(da)) return;
      let voci = 0;
      try { voci = wc.navigationHistory.length(); } catch (_) {}
      tab._corniceVersoIlWeb = { url, voci, alle: Date.now() };
      this._webDaFile(tab, url, { gesto: Permessi.perUnaFinestra(wc, url) });
    });
    wc.on('did-fail-load', (_e, codice, _d, url, principale) => {
      const c = tab._corniceVersoIlWeb;
      if (principale || !c || c.url !== url || codice !== -30 || Date.now() - c.alle > 10000) return;
      tab._corniceVersoIlWeb = null;
      // La pagina d'errore della cornice è una voce in più della cronologia: si toglie tornando indietro di una.
      try { if (wc.navigationHistory.length() > c.voci && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); } catch (_) {}
    });
    // Un riquadro che arriva al sito passando da un rimando del server (il contatore di clic di un annuncio) si giudica a ogni tappa.
    wc.on('will-redirect', (event) => { if (event && event.isMainFrame === false) this._sbRiquadro(tab, wc, event); });
    wc.on('will-navigate', (event, url) => {
      const fraFile = this._fileDaFile(tab, url);
      // «Riprova» della pagina «File non trovato» di questa scheda torna al suo file (#1905.3).
      const riprovaFile = FileDelComputer.riprovaDellErrore(String(wc.getURL() || ''), url, wc);
      if (riprovaFile) {
        event.preventDefault();
        try { wc.loadURL(riprovaFile); } catch (_) {}
        return;
      }
      // Una pagina del computer resta senza rete: il web si apre in una scheda normale, solo col clic (#1905.12).
      if (!fraFile && FileDelComputer.inSessioneDiFile(wc) && WEB.test(String(url || ''))) {
        event.preventDefault();
        // Il clic come per le finestre (lo dice il preload, la pagina non lo finge), e una scheda per clic.
        this._webDaFile(tab, url, { gesto: Permessi.perUnaFinestra(wc, url) });
        return;
      }
      // SICUREZZA: niente schemi non-web in cima. mailto/tel/sms non sono
      // pagine e vanno consegnati al sistema invece di fallire.
      if (!fraFile && (isWebUnsafeNav(url) || this._versoFiloDaFuori(tab, url))) {
        event.preventDefault();
        if (tab.isInternal === false) this._esternoDallaPagina(wc, tab.id, url, undefined, { navigazione: true });
        else fermaNavigazione(url, { win: this.win, wc });
        return;
      }
      // «Apri comunque» della pagina «Sito bloccato» che il main ha messo in questa scheda (#590).
      if (this._apriComunqueDallaPagina(tab, url, event)) this._concediApriComunque(tab, url);
      else if (this._riprovaDallaPagina(tab, wc, url, event)) this._segnaRiprova(tab, wc.getURL());
      // #170.3 — link o window.location verso un sito della lista: fermato.
      if (this._fermaSaltoDellaScheda(tab, url)) {
        event.preventDefault();
        return;
      }
      // #965 — un link da avviso non si apre prima dell'avviso, che compare qui, sulla pagina da cui parte.
      if (this._sbPrimaDelClic(tab, url, (segna) => { segna(tab); this._sbRifaiDallaPagina(tab, 'SN_RIFAI_INVIO', url, () => this.navigate(tab.id, url)); })) {
        event.preventDefault();
        return;
      }
      // #985 — un rinvio fatto dalla pagina da sola (senza un clic, né un modulo appena inviato) verso un sito che nessun
      // elenco conosce resta coperto finché il modello decide.
      const salto = (tab._catDaSito && !tab._userInputAt) || !Permessi.gestoRecente(wc);
      if (this._catSaltoDaCoprire(tab, wc, url, salto && Date.now() - (tab._invioPagina || 0) > INVIO_RECENTE_MS, event)) return;
      // Un collegamento da una pagina di Filo a un'altra (#1468).
      const da = String(wc.getURL() || '');
      const paginaDi = (u) => (globalThis.SN_CONTATORI_STRADE ? globalThis.SN_CONTATORI_STRADE.paginaDi(u) : '');
      if (/^filo:/i.test(da) && /^filo:/i.test(String(url || '')) && paginaDi(url) !== paginaDi(da)) {
        Strade.misura('pagina', url, 'collegamento_interno', { finestra: this, incognito: this.incognito });
      }
      if (this._needsRecreate(tab, url)) {
        event.preventDefault();
        this._sbOrigineDelSalto(tab, wc, event);
        this._recreateView(tab, url, { nuova: true });
      }
      // #152 — niente preventDefault: la navigazione prosegue e l'instradamento
      // arriva dopo, così senza proxy configurato la pagina resta diretta.
      this._maybeApplyDomainRule(tab, url);
    });
    // SICUREZZA (#309) — will-navigate NON scatta sui redirect lato server: senza questa
    // guardia un sito potrebbe rimbalzare la scheda verso uno schema non-web.
    wc.on('will-redirect', (event, url) => {
      if (isWebUnsafeNav(url) || this._versoFiloDaFuori(tab, url)) {
        event.preventDefault();
        if (tab.isInternal === false) this._esternoDallaPagina(wc, tab.id, url, undefined, { navigazione: true });
        else fermaNavigazione(url, { win: this.win, wc });
        // Una scheda nata per un collegamento che rimbalza sull'invito o sulla posta resterebbe bianca (#664 giro 2).
        if (event.isMainFrame !== false && !tab._everNavigated && !tab.isInternal) setImmediate(() => this._dropTab(tab));
        return;
      }
      // #590 — un redirect è un cambio d'indirizzo come gli altri: senza, un
      // accorciatore o un redirect aperto porta a un sito della lista.
      if (event.isMainFrame === false) return;
      // La home nuda, l'unica pagina di Filo concessa a un rinvio (#1506), arriva in una vista di Filo come da un collegamento.
      if (this._crossesTrustBoundary(tab, url)) {
        event.preventDefault();
        this._recreateView(tab, url, { nuova: true });
        return;
      }
      const fermata = this._fermaSaltoDellaScheda(tab, url);
      // #985 — un rinvio di una navigazione decisa dal sito verso un altro sito sconosciuto resta coperto.
      if (!fermata && !tab.isInternal && this._catRinvioDaCoprire(tab, wc, url, event)) return;
      if (!fermata) return;
      event.preventDefault();
      // Una scheda nata per quell'indirizzo resterebbe bianca e senza storia.
      if (!tab._everNavigated && !tab.isInternal) {
        setImmediate(() => this._dropTab(tab));
      } else if (tab._vistaNuova && tab._vistaNuova.wc === wc) {
        // Una vista appena ricreata (privacy fra siti, pagina di Filo → web) non ha niente dietro:
        // torna la pagina di prima, com'è quando la vista resta la stessa.
        const prima = tab._vistaNuova.prima;
        setImmediate(() => {
          if (!this.tabs.includes(tab) || tab.view.webContents !== wc) return;
          if (prima) this._recreateView(tab, prima, { ritorno: true });
          else this._mostraPaginaBloccata(tab, url, fermata);
        });
      }
    });
    if (process.env.NODE_ENV !== 'production') {
      wc.on('console-message', ({ level, message, lineNumber, sourceId }) => {
        const tag = { warning: 'warn', error: 'error', info: 'log' }[level] || level || 'log';
        const src = sourceId ? ` (${sourceId}:${lineNumber})` : '';
        console.log(`[tab:${tab.id.slice(0, 6)}:${tag}] ${message}${src}`);
      });
    }
    // #327 — senza questo una navigazione fallita lascia la scheda bianca su chrome-error://:
    // si carica la pagina d'errore interna. -3 (ERR_ABORTED) si ignora, è uno stop voluto.
    wc.on('did-fail-load', (_e, code, desc, failedUrl, isMainFrame, pid, rid) => {
      if (process.env.NODE_ENV !== 'production') {
        console.error(`[tab:${tab.id.slice(0, 6)}] did-fail-load`, code, desc, failedUrl);
      }
      // Fallito l'invio di un modulo, non un collegamento seguito dopo dalla pagina che gli ha risposto.
      if (isMainFrame && code !== -3 && (tab._invioPagina || (tab._invioRespinto && !tab._invioRespinto.caricata))) tab._invioFallito = true;
      if (!isMainFrame && code !== -3 && (tab._inviiRiquadri || tab._respintiRiquadri)) this._rispostaDelRiquadro(tab, nodoDi(pid, rid), failedUrl, 0, true);
      const NE = globalThis.SN_NET_ERROR;
      if (!NE) return;
      const failed = failedUrl || tab.url || '';
      // Un file del computer che non si carica: collegamento a un file che non c'è, ricarica dopo averlo spostato,
      // sessione riaperta. Una pagina bianca non dice niente (#1905.3).
      if (isMainFrame && code !== -3 && /^file:/i.test(failed) && FileDelComputer.inSessioneDiFile(wc)) {
        tab.url = failed;
        const c = FileDelComputer.motivoDelFileNonCaricato(failed);
        try { if (!wc.isDestroyed()) wc.loadURL(NE.buildUrl(failed, NE.FILE_CODE, c)); } catch (_) {}
        return;
      }
      if (!NE.shouldShowErrorPage({ code, failedUrl: failed, isMainFrame })) {
        // Fermato (Esc) o diventato uno scaricamento: quel «Riprova» non ha un esito da contare.
        if (isMainFrame && tab._riprova && tab._riprova.wc === wc) tab._riprova = null;
        return;
      }
      // Per l'utente la scheda resta SUL sito fallito: la pagina d'errore è la
      // faccia del fallimento, non una destinazione.
      tab.url = failed;
      this._erroreVisto(`rete:${Math.trunc(Number(code)) || 0}`);
      this._contaNavigazione((N) => N.navFallita(code, !!tab.proxy));
      this._esitoRiprova(tab, wc, false);
      const mostra = (senzaRete) => {
        try {
          if (wc.isDestroyed()) return;
          wc.loadURL(NE.buildUrl(failed, code, desc, { altroPaese: !!tab.proxy, senzaRete }));
          if (senzaRete) ErroreSenzaRete.riapriAlRitorno(wc, failed);
        } catch (_) {}
      };
      // Un nome non trovato può essere un refuso o Internet che non arriva: prima di dire «refuso» si chiede alla rete.
      if (tab.proxy || !ErroreSenzaRete.daControllare(code)) { mostra(false); return; }
      const mio = {};
      tab._nomeNonTrovato = mio;
      ErroreSenzaRete.senzaRete(failed).then((sr) => {
        // Nel frattempo la scheda è andata altrove: la pagina d'errore la coprirebbe.
        if (tab._nomeNonTrovato !== mio) return;
        tab._nomeNonTrovato = null;
        mostra(sr);
      });
    });
    wc.on('did-start-navigation', (details) => {
      if (!tab._nomeNonTrovato || !details || details.isMainFrame === false || details.isSameDocument) return;
      if (!/^chrome-error:/i.test(String(details.url || ''))) tab._nomeNonTrovato = null;
    });
    // L'esito di «Riprova» lo dà solo il viaggio verso il sito ritentato: Indietro, Avanti o un'altra pagina lo annullano.
    wc.on('did-start-navigation', (details) => {
      const r = tab._riprova;
      if (!r || r.wc !== wc || !details || details.isMainFrame === false || details.isSameDocument) return;
      if (indirizzoCanonico(details.url) !== r.verso) tab._riprova = null;
    });
    wc.on('did-start-navigation', (details) => {
      if (details && details.isMainFrame !== false && !details.isSameDocument && tab.view && tab.view.webContents === wc) this._rileggiStatiStoria(tab, wc);
    });
    this._seguiUscitaDalSito(tab, wc);
    // #576.2 — a ogni pagina il foglio dei riquadri nascosti si rifà per il suo sito: quello di prima può restare attaccato.
    wc.on('did-navigate', () => this._riquadriNascosti(tab, { rifai: true }));
    wc.on('did-navigate', (_e, url) => {
      if (tab._riprova &&!(globalThis.SN_NET_ERROR && globalThis.SN_NET_ERROR.isErrorPageUrl(url))) this._esitoRiprova(tab, wc, true);
    });
    wc.on('did-finish-load', () => { if (tab._invioRespinto) tab._invioRespinto.caricata = true; });
    // #327 — renderer morto (crash/oom): stessa scheda bianca, stessa cura.
    // loadURL su un webContents col renderer morto ne rilancia uno nuovo.
    wc.on('render-process-gone', (_e, details) => {
      if (process.env.NODE_ENV !== 'production') {
        console.error(`[tab:${tab.id.slice(0, 6)}] render-process-gone`, details);
      }
      // Il pannello Aiuto è morto con la pagina (#1432).
      if (tab.view && tab.view.webContents === wc) {
        tab.aiuto = null;
        tab.pannelloApp = null;
        RisposteInAttesa.dimentica(tab);
        try { this.barra.aggiornaNav(); } catch (_) {}
      }
      const NE = globalThis.SN_NET_ERROR;
      const reason = (details && details.reason) || '';
      // clean-exit è una chiusura nostra, non un crash.
      if (!NE || reason === 'clean-exit') return;
      const current = tab.url || '';
      if (!NE.isRetriableTarget(current) || NE.isErrorPageUrl(current)) return;
      if (!recuperaScheda(tab, { motivo: reason, incognito: !!this.incognito })) return;
      // Si RICREA la vista: un loadURL sul processo appena morto fa crashare anche il renderer
      // nuovo quando c'è un preload, e si entra in un giro senza fine.
      setTimeout(() => {
        try {
          if (!this.tabs.some((t) => t.id === tab.id)) return; // scheda chiusa nel frattempo
          // Rinata intanto per un gesto fatto dopo il crollo (_passoDallaCaduta): quella navigazione vince.
          if (tab.view.webContents !== wc) return;
          this._recreateView(tab, current, { loadUrl: NE.buildUrl(current, NE.CRASH_CODE, reason) });
        } catch (_) {}
      }, 300);
    });
    // Gli stili si rimettono a OGNI dom-ready: non sopravvivono a una navigazione di documento.
    // Si guarda l'URL CORRENTE, non `tab.isInternal`, che è fissato alla creazione.
    wc.on('dom-ready', () => {
      // #514 — qui NON si annuncia lo schermo intero: arriverebbe prima che il content script
      // abbia un orecchio. È la pagina a chiederlo appena è pronta.
      let current = '';
      try { current = wc.getURL() || ''; } catch (_) {}
      if (current.startsWith('filo://')) return; // pagine interne: CSS via <link>
      // cssOrigin 'user' più !important è l'unica combinazione che batte le
      // regole d'autore della pagina.
      try { wc.insertCSS(PAGE_SELECTION_CSS, { cssOrigin: 'user' }); } catch (_) {}
      try { wc.insertCSS(getContentScriptCss()); } catch (_) {}
    });

    // I riquadri si guardano da quando nascono: uno che non finisce mai di caricarsi mostra già il modulo (#813.1).
    wc.on('did-start-navigation', (details) => this._sbInizioNavigazione(tab, wc, details));
    wc.on('did-redirect-navigation', (_e, url, _inPagina, principale) => this._sbReindirizzata(tab, url, principale));
    wc.on('did-navigate-in-page', (_e, url, principale) => { if (principale === true && tab.view.webContents === wc) this._sbInPagina(tab, url); });
    wc.on('did-start-navigation', (details) => this._catInizioNavigazione(tab, wc, details));
    wc.on('did-frame-navigate', (_e, _url, _code, _text, isMainFrame) => this._sbOnFrameLoad(tab, isMainFrame));
    wc.on('did-frame-finish-load', (_e, isMainFrame) => this._sbOnFrameLoad(tab, isMainFrame));

    // §3.1 — ripristino scroll alla riapertura da archivio: a caricamento finito
    // riportiamo la pagina alla percentuale registrata, una sola volta. Best-effort
    // (la pagina potrebbe avere altezza diversa o caricare contenuti lazy).
    wc.on('did-finish-load', () => {
      if (typeof tab.restoreZoomLevel === 'number') {
        let qui = '';
        try { qui = wc.getURL(); } catch (_) {}
        const z = ZoomPerSito.livelloDaRimettere(this._zoomPerSito, qui, tab.restoreZoomLevel);
        tab.restoreZoomLevel = null;
        // Dal preload, come ogni zoom: `wc.setZoomLevel` accenderebbe la memoria di Chromium e muoverebbe le altre schede del sito.
        if (z != null) try { wc.send('filo:zoom-ricordato', z); } catch (_) {}
      }
      if (typeof tab.restoreScrollPct !== 'number') return;
      const pct = Math.max(0, Math.min(100, tab.restoreScrollPct));
      tab.restoreScrollPct = null; // applica una volta sola
      let caricata = '';
      try { caricata = wc.getURL(); } catch (_) {}
      // Il documento lo controlla anche la pagina: sotto carico lo script arriva quando la scheda ha già quello dopo,
      // e il suo indirizzo qui non è ancora cambiato (#2944).
      const js = `(()=>{try{if(location.href!==${JSON.stringify(caricata)})return;const d=document.documentElement;const max=(d.scrollHeight||0)-window.innerHeight;if(max>0)window.scrollTo(0,max*${pct}/100);}catch(e){}})()`;
      // Un'altra pagina, arrivata prima del caricamento o prima del secondo tentativo, non salta al punto di questa (#349.4).
      const run = () => { if (sullaPaginaNata(tab)) try { wc.executeJavaScript(js, false).catch(() => {}); } catch (_) {} };
      run();
      setTimeout(run, 500); // riprova dopo l'eventuale layout/lazy-load
    });
    // Blocco geografico per regola, sul testo visibile. Il secondo campione ritardato serve ai
    // messaggi che i lettori video disegnano dopo il load.
    // #985 — una pagina aperta dall'utente che nessun elenco conosce: vista subito, giudicata appena c'è il suo testo.
    wc.on('dom-ready', () => this._catGiudicaDopo(tab, wc));
    wc.on('did-finish-load', () => {
      this._geoTextCheck(tab);
      setTimeout(() => this._geoTextCheck(tab, { nuova: true }), 2000);
      this._accessoDopoCarico(tab);
    });

    // #327 — l'URL che l'utente vede: con la pagina d'errore davanti, la scheda
    // è ancora "sul" sito fallito per titolo, sessione salvata e ricarica.
    const userUrl = (raw) => this._urlUtente(raw, wc);
    wc.on('did-start-loading', () => {
      // La lettura del testo qui non si azzera: parte anche per un riquadro caricato dopo la pagina (#1812.1). Un
      // documento nuovo la azzera in did-navigate, un indirizzo nuovo nella stessa pagina la rifà da sé.
      update({ loading: true });
    });
    wc.on('did-stop-loading', () => {
      update({
        loading: false,
        url: userUrl(wc.getURL()),
        canBack: this.puoTornare(tab, 'indietro', wc),
        canFwd: this.puoTornare(tab, 'avanti', wc),
      });
      if (tab.view && tab.view.webContents === wc) {
        this.anteprime.caricata(tab);
        this.codaRiapertura.caricata(tab);
        if (tab._sessioneVista) { const vista = tab._sessioneVista; tab._sessioneVista = null; vista(); }
        Strade.misura('caricata', tab);
      }
      if (!this._catVisitaInAttesa(wc)) this.visite.caricata(wc);
      TrascrizioneYoutube.precarica(wc, wc.getURL());
      // §3.2 — l'estratto per l'archivio e il triage: la stessa lettura del blocco geografico, se è già partita.
      if (tab.view && tab.view.webContents === wc) TestoPagina.delCaricamento(tab).catch(() => {});
    });
    wc.on('page-title-updated', (_e, grezzo) => {
      let qui = '';
      try { qui = wc.getURL() || ''; } catch (_) {}
      const title = /^file:/i.test(qui) ? FileDelComputer.titoloDelFile(grezzo, qui) : grezzo;
      if (title && tab.view && tab.view.webContents === wc) tab._titoloInAttesa = false;
      update({ title: title || tab.title });
      this.visite.titolo(wc, title);
    });
    wc.on('page-favicon-updated', (_e, favicons) => this._aggiornaIcona(tab, wc, favicons));
    wc.on('did-navigate', (_e, url, httpResponseCode) => {
      const urlPrima = tab.url;
      // Le proposte sul documento di prima se ne vanno con lui (#1473), prima che quello nuovo ne faccia.
      ContatoriHomePagina.misura('proposteVia', tab._proposte);
      this._catSeguiNavigazione(tab, wc, url);
      this._zoomDellaVisita(tab, wc, url);
      // #412 — questa scheda ha committato una vera navigazione main-frame:
      // NON è più il "contenitore vuoto" di un download (una scheda aperta da un
      // link Scarica target=_blank che diventa subito scaricamento non committa
      // MAI, quindi resta a about:blank). Il flag protegge dal chiuderla per
      // sbaglio se poi parte un download da una pagina che ha già contenuto.
      tab._everNavigated = true;
      if (this.pageFullscreen && tab.id !== this.pageFullscreenTabId && tab.view && tab.view.webContents === wc) this._schermoPienoNavigata(tab);
      // Documento nuovo: il pannello Aiuto e le risposte da leggere erano di quello vecchio (#1432).
      if (tab.view && tab.view.webContents === wc) { tab.aiuto = null; tab.pannelloApp = null; RisposteInAttesa.dimentica(tab); }
      // L'icona in volo era del documento di prima; quella mostrata vale ancora solo sullo stesso sito.
      tab._giroIcona = (tab._giroIcona || 0) + 1;
      if (origineDi(url) !== tab._origineIcona) tab.favicon = '';
      // Testo e titolo letti sono della pagina di prima: sotto l'indirizzo nuovo partirebbero col suo nome (#1004).
      // Una pagina senza titolo non lo cambia mai: vale quello del documento nuovo, cioè l'indirizzo, come negli altri browser.
      tab.contentExtract = '';
      tab._letturaTesto = null;
      if (/^https?:\/\//i.test(url || '')) {
        let nuovo = '';
        try { nuovo = wc.getTitle() || ''; } catch (_) {}
        tab.title = nuovo || userUrl(url);
        tab._titoloInAttesa = false;
      } else if (/^file:/i.test(url || '') && tab.view && tab.view.webContents === wc) {
        let nuovo = '';
        try { nuovo = wc.getTitle() || ''; } catch (_) {}
        tab.title = FileDelComputer.titoloDelFile(nuovo, url);
        tab._titoloInAttesa = false;
      }
      // Prima della misura: la storia che conta è quella senza la voce gemella.
      this._sostituisciVoceGemella(wc, url);
      if (tab.view && tab.view.webContents === wc) { this.anteprime.navigata(tab); this._misuraStoria(tab, wc, url, { documento: true }); }
      if (tab._vistaNuova && tab._vistaNuova.wc === wc) tab._vistaNuova = null;
      // #590 — una navigazione già partita quando il suo sito è entrato in lista arriva lo stesso: si ferma qui.
      const bloccata = /^https?:\/\//i.test(url) && this._decisioneBlocco(tab, url);
      if (bloccata) {
        this._esitoApertura(tab, bloccata);
        this._mostraPaginaBloccata(tab, url, bloccata);
        return;
      }
      this._assestaEsito(tab);
      this.visite.navigata(wc, tab.id, url, { gesto: gestoPerIlFilo(tab), chiave: tab });
      // La pagina davanti è cambiata; una scheda riaperta col tasto ora la usa chi l'ha chiesta (#1468).
      if (tab.view && tab.view.webContents === wc) {
        Strade.misura('navigata', tab);
        if (tab.id === this.activeId) Strade.misura('inVista', this, tab, url, { incognito: this.incognito });
      }
      // Documento nuovo: lo zoom che la pagina vecchia dichiarava di sé non
      // vale più (#686).
      tab.zoomProprio = null;
      // Documento nuovo: chi rispondeva era quello vecchio. Il nuovo si
      // ripresenterà da solo appena montato (MSG.FULLSCREEN_STATE); fino ad
      // allora vale l'attesa corta, quella di chi non risponde.
      tab._rispondeAllEsc = false;
      // I riquadri del documento vecchio se ne sono andati con lui: una
      // risposta in attesa non arriverà mai, l'uscita parte adesso.
      if (this._escUscitaTimer) {
        this.annullaUscitaSchermoIntero();
        if (this.contentFullscreen) this.setContentFullscreen(false);
      }
      // #441 — una pagina-ponte avvia il file entro pochi secondi da qui: oltre
      // quella finestra la scheda non è più un ponte.
      tab._navigatedAt = Date.now();
      // Il colore campionato (§1.1) muore con la pagina; quello identità (§1.2)
      // dipende dal DOMINIO, quindi su un host già visto si riapplica subito.
      const cachedIdentity = this._identityColorCache.get(hostOf(url)) || null;
      tab._identitaNota = !!cachedIdentity;
      tab._moduli = null;
      this._dopoInvio(tab, url, httpResponseCode);
      tab._improntePrima = [...(tab._impronte ? tab._impronte.values() : [])].flat().slice(-50);
      tab._impronte = null;
      update({
        url: userUrl(url),
        color: null,
        identityColor: cachedIdentity,
        // Il testo scritto nel documento vecchio è stato inviato o è già perso:
        // senza, una ricerca fatta una volta proteggerebbe la scheda per sempre (#824).
        formDirty: false,
        canBack: this.puoTornare(tab, 'indietro', wc),
        canFwd: this.puoTornare(tab, 'avanti', wc),
      });
      // Si ricontrolla l'URL FINALE, dopo i redirect: quello di partenza può
      // essere innocuo. Non blocca mai la navigazione.
      this._sbOnNavigate(tab, url);
      this._cookieOnNavigate(tab, url);
      this._accessoDaNavigazione(tab, urlPrima, url);
      this._passaggioDopoCambio(tab);
      // Geo-block livello 1 (deterministico): nuova navigazione → il segnale
      // precedente decade; HTTP 451 è conclusivo, altrimenti vale l'eventuale
      // redirect "di blocco" memorizzato durante questa navigazione.
      const redirectHit = tab._geoRedirectHit || null;
      tab._geoRedirectHit = null;
      tab.geoBlock = null;
      // Serve al livello 2 per la coda ambigua (403, pagina vuota). 0 = ignoto.
      tab._lastStatus = Number(httpResponseCode) || 0;
      if (!/^filo:\/\//i.test(url || '')) {
        if (GeoBlock.matchStatus(httpResponseCode)) {
          this._geoBlockDetected(tab, url, GeoBlock.SOURCES.HTTP_451, 'http_451');
        } else if (redirectHit) {
          this._geoBlockDetected(tab, url, GeoBlock.SOURCES.REDIRECT, redirectHit.detail);
        }
      }
    });
    // Un riquadro che cambia documento si porta via il testo che c'era (#824).
    wc.on('did-frame-navigate', (_e, frameUrl, code, _text, isMainFrame, pid, rid) => {
      if (isMainFrame) return;
      if (tab._inviiRiquadri || tab._respintiRiquadri) this._rispostaDelRiquadro(tab, nodoDi(pid, rid), frameUrl, Number(code) || 0);
      const k = `${pid}:${rid}`;
      const imp = tab._impronte && tab._impronte.get(k);
      if (imp) { tab._improntePrima = [...(tab._improntePrima || []), ...imp].slice(-50); tab._impronte.delete(k); }
      if (!tab._moduli || !tab._moduli.delete(k)) return;
      if (!tab._moduli.size && tab.formDirty) update({ formDirty: false });
    });
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (isMainFrame === true && tab.view && tab.view.webContents === wc) this._misuraStoria(tab, wc, url);
      update({ url: userUrl(url), canBack: this.puoTornare(tab, 'indietro', wc), canFwd: this.puoTornare(tab, 'avanti', wc) });
      if (isMainFrame === true && tab.view && tab.view.webContents === wc) this.anteprime.navigata(tab, { inPagina: true });
      if (isMainFrame === true) this.visite.navigata(wc, tab.id, url, { inPagina: true, gesto: gestoPerIlFilo(tab), chiave: tab });
      if (isMainFrame === true) this._accessoDopoCarico(tab);
      // YouTube passa da un video all'altro senza ricaricare: anche qui la pagina del video nuovo è pronta.
      if (isMainFrame === true) TrascrizioneYoutube.precarica(wc, url);
    });
    // #441 — l'utente ha toccato DAVVERO questa scheda? Serve a non chiudere
    // come "pagina-ponte" una scheda con cui ha interagito. Il segnale arriva
    // dal main (non dal content script, che manda un campione di attività anche
    // senza input e non è iniettato ovunque). Il semplice passaggio del mouse
    // NON conta: muovere il cursore sopra una scheda non è usarla.
    // Il bordo in alto a schermo intero sopra un riquadro di un altro sito: `input-event` vede solo il principale.
    wc.on('before-mouse-event', (_e, input) => this.schedeInAlto.dalRiquadro(wc, input));
    wc.on('input-event', (_e, input) => {
      const type = (input && input.type) || '';
      this.barra.inputDa(wc, input);
      this.schedeInAlto.dallaPagina(wc, input);
      if (this.pageFullscreen && tab.id === this.activeId && this.schermoPieno.sulBordoAlto(input)) this._ricompariSchermoPieno(tab);
      if (!type || HOVER_INPUT_TYPES.has(type)) return;
      tab._userInputAt = Date.now();
      // #514 — qui passa l'input VERO, che la pagina non può fabbricare: è il
      // posto dove il conto delle rivendicazioni dell'Esc riparte da zero.
      const esc = String(input.key || '') === 'Escape' || String(input.code || '') === 'Escape';
      // Un clic è un gesto con cui una pagina può legittimamente prendersi lo
      // schermo; l'Esc no.
      tab._ultimoInputEsc = esc;
      if (!esc) this.azzeraRivendicazioniEsc();
    });
    // Redirect verso un URL «di blocco»: si memorizza e diventa segnale al did-navigate. Firma
    // difensiva: le versioni vecchie di Electron passano i dettagli come argomenti posizionali.
    wc.on('did-redirect-navigation', (e, url, _inPlace, isMainFrame) => {
      const target = typeof url === 'string' ? url : (e && e.url) || '';
      const main = typeof isMainFrame === 'boolean' ? isMainFrame : !(e && e.isMainFrame === false);
      if (!main || !target || tab._geoRedirectHit) return;
      const hit = GeoBlock.matchRedirectUrl(target);
      if (hit) tab._geoRedirectHit = { url: target, detail: hit };
    });

    // §2.1 — una scheda che suona NON si archivia mai. La forma dell'evento cambia da una
    // versione di Electron all'altra: audibleFromEvent le normalizza tutte.
    wc.on('audio-state-changed', (e, arg) => {
      const audible = audibleFromEvent(e, arg);
      // Quando ha suonato un lettore della pagina: «rimettimi la musica» riprende questa, anche chiusa o dopo un riavvio
      // (#1397). Un suono di notifica o un video muto non contano: serve un lettore in corsa che si sente.
      const cambia = tab.audible !== audible;
      tab.audible = audible;
      aggiornaSuono(tab);
      if (cambia) this._broadcast();
    });
    wc.on('media-started-playing', () => { tab._mediaInCorso = true; aggiornaSuono(tab); });
    wc.on('media-paused', () => { tab._mediaInCorso = false; aggiornaSuono(tab); });

    // #151 — un video via proxy brucia GB in fretta: dopo un po' una nota discreta, una volta
    // per sessione. Soglia e regola in geoBlockRules.shouldNoteVideoData; qui solo l'accumulo.
    wc.on('media-started-playing', () => {
      if (!tab.proxy || this._proxyVideoNoted) return;
      if (!tab._proxyMedia) tab._proxyMedia = { accumulatedMs: 0, playingSince: 0, timer: null };
      const m = tab._proxyMedia;
      if (m.playingSince) return; // già in riproduzione
      m.playingSince = Date.now();
      const remaining = Math.max(0, GeoBlockRules.VIDEO_DATA_NOTE_MS - m.accumulatedMs);
      m.timer = setTimeout(() => {
        const playingMs = m.accumulatedMs + (m.playingSince ? Date.now() - m.playingSince : 0);
        if (GeoBlockRules.shouldNoteVideoData({ proxied: !!tab.proxy, playingMs, alreadyNoted: this._proxyVideoNoted })) {
          this._proxyVideoNoted = true;
          this._geoToast('Le tab aperte da un altro paese consumano più dati — occhio ai video lunghi');
        }
      }, remaining);
      if (m.timer.unref) m.timer.unref();
    });
    wc.on('media-paused', () => {
      const m = tab._proxyMedia;
      if (!m) return;
      if (m.playingSince) { m.accumulatedMs += Date.now() - m.playingSince; m.playingSince = 0; }
      if (m.timer) { clearTimeout(m.timer); m.timer = null; }
    });

    // Si registra lo stato per il verdetto, ma il comportamento resta quello
    // sicuro: callback(false) rifiuta la connessione.
    wc.on('certificate-error', (event, url, error, _cert, callback) => {
      // Un certificato rotto che il verdetto non riceve lascia passare il sito senza dirlo: i contatori lo vedono (#1474).
      let esito = 'fallito';
      try {
        const SB = globalThis.SN_SAFEBROWSE;
        const norm = SB && SB.normalize(url);
        if (norm && norm.host) { SB.recordCert(norm.host, mapCertError(error)); esito = 'ok'; }
      } catch (_) {}
      ContatoriSicurezza.misura('controllo', 'cert', esito, null, { incognito: !!this.incognito });
      try { callback(false); } catch (_) {}
    });

    MenuDiRiserva.segui(wc);
    // Spellcheck nativo: Electron è l'unico a conoscere i suggerimenti
    // ortografici della parola sotto lo zigzag rosso. Li spingiamo al
    // content script perché li mostri nel menu di correzione custom.
    wc.on('context-menu', (_e, params) => {
      if (this.strato.acceso) this.strato.segnaClic(wc, params);
      // «Nascondi questo riquadro» da un riquadro incorporato toglie quello che sta in questo punto (#1813.1).
      try { wc._filoTastoDestro = { nodo: params.frame ? params.frame.frameTreeNodeId : null, x: params.x, y: params.y, alle: Date.now() }; } catch (_) {}
      // #405 — il menu lo costruisce il content script DEL FRAME cliccato, e `wc.send` raggiunge
      // solo il principale: nei campi dentro un riquadro i suggerimenti cadrebbero nel vuoto.
      const target = params.frame && !params.frame.detached ? params.frame : wc;
      if (params.misspelledWord) {
        try {
          target.send('filo:broadcast', {
            type: '_spell:native',
            word: params.misspelledWord,
            suggestions: (params.dictionarySuggestions || []).slice(0, 5),
          });
        } catch (_) {}
      }
    });

    // Apertura nuove tab: tutto resta dentro Filo come nuovo tab. Col blocco dei popup attivo passa solo ciò che segue
    // un gesto vero dell'utente, uno per gesto e di chi l'ha ricevuto (#737.1), qualunque forma chieda la pagina.
    wc.setWindowOpenHandler((details) => {
      const { url, disposition, referrer } = details;
      // La voce del menu di Filo che apre questa scheda, da una pagina web o da una di Filo (#1461.1).
      const azioneMisurata = Permessi.azioneDellApertura(wc, url);
      // Da una pagina di Filo l'indirizzo l'ha scelto quasi sempre un modello: passa dalla porta delle uscite (#810).
      if (tab.isInternal && typeof globalThis.SN_USCITA_DA_FILO === 'function') {
        const gesto = Permessi.gestoRecente(wc);
        // «localhost:3000» scritto da un modello è la pagina, come dalla barra (#1318): la porta giudica quella.
        const indirizzo = indirizzoDaCaricare(url);
        globalThis.SN_USCITA_DA_FILO(indirizzo, wc, () => {
          this.apriDaCollegamento(indirizzo, { sfondo: disposition === 'background-tab', daScheda: this.tabs.includes(tab) ? tab : null, gesto, azioneMisurata });
        }).catch(() => {});
        return { action: 'deny' };
      }
      // Come per i salti: da una pagina del computer il web solo col clic, in una scheda normale (#1905.12).
      if (FileDelComputer.inSessioneDiFile(wc) && WEB.test(String(url || ''))) {
        this._webDaFile(tab, url, { gesto: Permessi.perUnaFinestra(wc, url, referrer), sfondo: disposition === 'background-tab' });
        return { action: 'deny' };
      }
      if (this._fileDaFile(tab, url)) {
        // Senza un clic la pagina non apre schede, come i siti: «Apri» sull'avviso la apre (openBlockedPopup).
        if (this.security.blockPopups && !Permessi.perUnaFinestra(wc, url, referrer)) this._notifyPopupBlocked(tab.id, url, wc);
        else this._apriFileDaFile(tab, url, { activate: disposition !== 'background-tab' });
        return { action: 'deny' };
      }
      // SICUREZZA: nega l'apertura (window.open / target=_blank) verso schemi
      // non-web — stessa difesa di will-navigate (file:// → leak NTLM, ecc.).
      // mailto:/tel:/sms: vengono consegnati all'OS invece di essere ignorati.
      if (isWebUnsafeNav(url) || this._versoFiloDaFuori(tab, url)) {
        if (tab.isInternal === false) this._esternoDallaPagina(wc, tab.id, url, referrer);
        else fermaNavigazione(url, { win: this.win, wc });
        return { action: 'deny' };
      }
      // #209 — i popup di login ("Continua con Google" e simili) NON sono
      // pubblicità: vanno consentiti come VERA finestra popup (action 'allow'),
      // così la relazione opener↔popup che l'OAuth usa per restituire l'esito
      // resta intatta. Una nuova scheda (deny+openTab) la spezzerebbe.
      //
      // #209 (giro successivo) — 'allow' da solo NON basta: senza
      // overrideBrowserWindowOptions Electron crea il popup con un
      // BrowserWindow "nudo", senza ALCUN preload (il preload non è fra le
      // security webPreferences ereditate dall'opener). Il popup nasce quindi
      // SENZA page-preload.js: né l'esenzione anti-fingerprint per i login
      // (services/fingerprint.js → isIdentityProviderHref) né nessun altro
      // pezzo di quel preload raggiungono MAI la pagina di Google/Microsoft/…
      // dentro il popup — solo la scheda opener (claude.ai) lo aveva. Diamo al
      // popup le stesse webPreferences di una scheda esterna normale (vedi
      // _makeView) così il preload gira anche lì, e la stessa partizione che
      // avrebbe una scheda aperta su quella URL (Cookies.MODES.PRIVACY →
      // partizione per-sito; altrimenti null = sessione condivisa), per non
      // spezzare un eventuale login Google già presente in Filo.
      const accesso = tab.isInternal === false && isAuthPopup(url);
      // Si legge prima che la finestra la spenda (perUnaFinestra).
      const scelta = tab.isInternal === false && Permessi.sceltaDallUtente(wc, url);
      // Anche la finestra di un accesso vero nasce da un clic su «Accedi con…»: l'indirizzo lo sceglie la pagina.
      const riaperta = accesso && this._riaperturaDiAccesso(tab, url);
      // Una finestra senza barra dell'indirizzo la apre solo il clic, anche a blocco spento: da sola la pagina
      // fingerebbe l'accesso di un altro sito (#1066), e la sua richiesta segue la strada delle altre.
      const gesto = riaperta || (tab.isInternal === false && (this.security.blockPopups || accesso)
        && Permessi.perUnaFinestra(wc, url, referrer));
      // #1276.2 — un sito a cui l'utente ha consentito le finestre le apre anche da solo.
      const consentito = tab.isInternal === false && require('./services/eccezioniSiti').popupConsentito(wc.getURL());
      if (tab.isInternal === false && this.security.blockPopups && !gesto && !consentito) {
        // «Apri» sull'avviso la fa ripartire dalla pagina, perché l'accesso possa tornarle l'esito.
        if (accesso) tab._accessoBloccato = { url, nome: details.frameName || '', misure: details.features || '', pagina: wc.getURL() };
        this._notifyPopupBlocked(tab.id, url, wc);
        return { action: 'deny' };
      }
      // #170.3 — la lista dei siti bloccati la applica openTab; un «Apri comunque»
      // dato qui vale anche per le schede che apre sullo stesso sito.
      // #376 — parità con qualsiasi browser: Ctrl+click / click centrale su un
      // link ("aprilo dietro, io continuo a leggere qui") arriva con
      // disposition 'background-tab' e NON deve rubare il primo piano. Prima
      // ogni apertura veniva attivata, quindi l'utente veniva strappato dalla
      // pagina che stava leggendo — lo stesso attrito della musica che passava
      // davanti da sola.
      // Il clic può essere sull'interfaccia di Filo («Apri in nuova tab») o in un riquadro, che `gestoRecente` non vede.
      const daGesto = Permessi.gestoRecente(wc) || scelta || gesto === true;
      const opzioni = {
        activate: disposition !== 'background-tab',
        openedByLink: true,
        apriComunque: this._siteAllowedIn(tab, url),
        permessoRichieste: this._siteAllowedIn(tab, url) && !!tab._permessoRichieste,
        daGesto,
        azioneMisurata,
        // `daSito`: l'indirizzo l'ha scelto la pagina, non un collegamento cliccato dall'utente (#985).
        origine: tab.isInternal ? { tipo: 'filo', gesto: daGesto } : { tipo: 'link', da: tab._urlNavigato || wc.getURL(), gesto: daGesto || scelta, daScheda: tab.id, daSito: !scelta },
      };
      // Un blob: aperto dalla pagina si giudica come lei (src/main/tabs/tabSafebrowse.js).
      const daLei = (aperta) => {
        const nuova = this.tabs.find((t) => t.id === aperta);
        if (nuova) nuova._sbApertaDa = tab._urlNavigato;
      };
      // #965 — un link da avviso non si apre prima dell'avviso, sulla pagina da cui parte; confermato, in una scheda.
      if (this._sbPrimaDelClic(tab, url, (segna) => {
        const id = this.openTab(url, { ...opzioni, invio: details.postBody || null });
        daLei(id);
        segna(this.tabs.find((t) => t.id === id));
      })) return { action: 'deny' };
      if (accesso && gesto) {
        if (this._maybeBlockNavigation(tab, url)) return { action: 'deny' };
        // Una pagina sotto l'avviso del sito pericoloso non apre finestre, che starebbero fuori dall'avviso: la
        // finestrella diventa una scheda, dove l'avviso c'è.
        if (!tab.sbAvviso) return this._allowAuthPopup(url, details.features);
      }
      // La finestra resta in mano alla pagina che l'ha chiesta (la riempie, la porta altrove, la chiude), come in un
      // browser; si può solo se la scheda nuova starebbe nella sua stessa partizione, altrove nasce staccata.
      // Una finestra tenuta dalla pagina da coprire (#985) resta della pagina: la copre la sua prima navigazione.
      if (this._finestraDellaPagina(tab, url, opzioni.apriComunque)) {
        const partition = tab.partition || null;
        return {
          action: 'allow',
          outlivesOpener: true,
          overrideBrowserWindowOptions: { webPreferences: this._preferenzeWeb('about:blank', partition) },
          createWindow: (options) => {
            // Un collegamento (Maiuscolo+clic, target=_blank) non dà una finestra da tenere: la scheda carica da sé.
            if (!options.webContents) { daLei(this.openTab(url, opzioni)); return undefined; }
            const id = this.openTab(url || 'about:blank', { ...opzioni, adotta: { webContents: options.webContents, partition, sito: tab.partitionSite } });
            daLei(id);
            const tenuta = this.tabs.find((t) => t.id === id);
            if (tenuta) Object.assign(tenuta, { _nomeFinestra: details.frameName || '', _apertaPer: url || 'about:blank', _chiestaDa: wc, _adottataAlle: Date.now() });
            if (tenuta && opzioni.origine.daSito && this._catDaCoprire(tenuta, url)) tenuta._catAdotta = true;
            return options.webContents;
          },
        };
      }
      daLei(this.openTab(url, opzioni));
      return { action: 'deny' };
    });

    // #209 — la finestra nata da 'allow' NON passa da _wireEvents: senza questo
    // aggancio resterebbe senza le difese che ha ogni scheda.
    wc.on('did-create-window', (child) => {
      this._hardenAuthPopup(child, tab);
    });
  }

  // Come in un browser una pagina chiude la sua scheda se l'ha aperta una pagina, o se è ancora alla prima pagina.
  chiusaDallaPagina(wc) {
    const tab = this.tabs.find((t) => t.view.webContents === wc);
    if (!tab || tab.isInternal !== false) return;
    let storia = 1;
    try { storia = wc.navigationHistory.length(); } catch (_) {}
    if (tab._openedByLink || storia <= 1) this.closeTab(tab.id, { daSola: true });
  }

  // La finestra tenuta dalla pagina, riempita da un'altra scheda col clic (un target o window.open con lo stesso nome),
  // torna davanti come nei browser; senza clic resta dietro (#737.8).
  _chiestaPerNome(tab, wc, e) {
    if (!e || !e.isMainFrame || e.isSameDocument || !e.initiator || this.activeId === tab.id || !this.tabs.includes(tab)) return;
    // La prima navigazione è l'apertura stessa, già davanti o dietro come ha chiesto il clic (Ctrl+clic: dietro).
    let aperta = '';
    try { aperta = wc.getURL(); } catch (_) {}
    if (!aperta) return;
    let da = null;
    try { da = webContents.fromFrame(e.initiator); } catch (_) {}
    let chiede = '';
    try { chiede = e.initiator.url; } catch (_) {}
    if (da && da !== wc) this._richiamata(tab, da, chiede);
  }

  // Le richieste che non caricano una pagina nuova le segnala un preload: quello della pagina che tiene la finestra per
  // un nome o per il pulsante che l'aveva aperta premuto di nuovo; quello della finestra per il focus, che vede chi
  // l'ha chiamato e lo dice in `origine` (#737.14). Il clic lo vuole sempre sulla pagina che la tiene.
  richiamataDallaPagina(wc, frame, richiesta) {
    let chiede = '';
    try { chiede = (frame && frame.url) || ''; } catch (_) {}
    if (typeof richiesta === 'string') {
      const tab = this.tabs.find((t) => t._chiestaDa === wc && t._nomeFinestra === richiesta);
      if (tab) this._richiamata(tab, wc, chiede);
      return;
    }
    if (!richiesta || typeof richiesta !== 'object') return;
    if (richiesta.focus === true) {
      if (frame && frame.parent) return;
      const tab = this.tabs.find((t) => t.view.webContents === wc);
      if (tab && tab._chiestaDa && tab._chiestaDa !== wc) this._richiamata(tab, tab._chiestaDa, typeof richiesta.origine === 'string' ? richiesta.origine : '');
      return;
    }
    if (richiesta.ripetuto !== true) return;
    let sito = '';
    try { sito = (frame && frame.origin) || ''; } catch (_) {}
    const origine = (t) => { try { return t.view.webContents.mainFrame.origin || ''; } catch (_) { return ''; } };
    const nome = typeof richiesta.nome === 'string' ? richiesta.nome : '';
    const url = typeof richiesta.url === 'string' ? richiesta.url : '';
    // Una finestra dello stesso sito dice da sé quando le chiedono il focus: lì il pulsante ripetuto non conta.
    const tenute = this.tabs.filter((t) => t._chiestaDa === wc && Boolean(sito) && origine(t) !== sito);
    // Il pulsante ripetuto nomina la sua finestra: un riquadro di un altro sito non porta davanti quelle della pagina.
    const tab = (nome && tenute.find((t) => t._nomeFinestra === nome)) || tenute.filter((t) => t._apertaPer === (url || 'about:blank')).pop();
    if (tab) this._richiamata(tab, wc, chiede);
  }

  // Torna davanti se la chiede, col clic che la pagina ha ricevuto, la scheda che l'utente sta guardando; la finestra
  // nata da quello stesso clic resta dove l'ha messa l'apertura (Ctrl+clic: dietro).
  _richiamata(tab, da, chiede) {
    if (this.activeId === tab.id || !this.tabs.includes(tab)) return;
    try { if (tab.view.webContents.isDestroyed()) return; } catch (_) { return; }
    const attiva = this.tabs.find((t) => t.id === this.activeId);
    if (!attiva || attiva.view.webContents !== da) return;
    if (!Permessi.gestoPerUnaFinestra(da, chiede, { spendi: false })) return;
    if ((tab._adottataAlle || 0) >= Permessi.gestoSullaScheda(da)) return;
    this.activate(tab.id);
  }

  // Una scheda proxata ha la partizione sua, e in privacy ogni sito la sua: lì la finestra non può restare alla pagina.
  _finestraDellaPagina(tab, url, apriComunque) {
    if (!tab || tab.isInternal !== false || tab.proxy) return false;
    const u = String(url || '');
    if (u && u !== 'about:blank') {
      if (!/^https?:/i.test(u)) return false;
      if ((this._partitionFor(u) || null) !== (tab.partition || null)) return false;
    }
    return Boolean(apriComunque || !this._decisioneBlocco(null, u || 'about:blank'));
  }

  // #209 — risposta 'allow' per un popup di login, con le webPreferences
  // esplicite. Senza overrideBrowserWindowOptions Electron creerebbe il popup
  // con un BrowserWindow "nudo", senza ALCUN preload (il preload non è fra le
  // security webPreferences ereditate dall'opener): né l'esenzione
  // anti-fingerprint per i login (services/fingerprint.js →
  // isIdentityProviderHref) né nessun altro pezzo di page-preload.js
  // raggiungerebbero MAI la pagina di Google/Microsoft/… dentro il popup —
  // solo la scheda opener (es. claude.ai) lo aveva. Diamo al popup le stesse
  // webPreferences di una scheda esterna normale (vedi _makeView) così il
  // preload gira anche lì, e la stessa partizione che avrebbe una scheda
  // aperta su quella URL (Cookies.MODES.PRIVACY → partizione per-sito;
  // altrimenti null = sessione condivisa), per non spezzare un eventuale
  // login Google già presente in Filo.
  _allowAuthPopup(url, features = '') {
    // #758 — l'accesso fatto nella finestrella conta come quello fatto in una scheda: i contenuti del provider
    // incorporati altrove devono tenere i cookie.
    try { require('./services/cookieIncorporati').paginaDiAccesso(url); } catch (_) {}
    // Una partizione mai vista da una scheda riceve gestore dei permessi e protezioni alla nascita (#753).
    const popupPartition = this._partitionFor(url);
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...senzaOpzioniDellaPagina(features),
        title: titoloFinestrella(url),
        frame: true,
        titleBarStyle: 'default',
        webPreferences: {
          preload: percorsoDelPreload(),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          webSecurity: true,
          // #405 — anche nel popup i riquadri devono avere il tasto destro.
          nodeIntegrationInSubFrames: true,
          ...(popupPartition ? { partition: popupPartition } : {}),
        },
      },
    };
  }

  // #209 — applica al popup di login le STESSE difese di una scheda normale.
  // La finestra nasce fuori da _wireEvents, quindi va cablata qui:
  //   - policy WebRTC anti IP-leak (come _applySecurity sulle tab);
  //   - blocco navigazioni verso schemi non-web (file:// → leak hash NTLM via
  //     SMB su Windows, data:/javascript: → phishing), come il will-navigate
  //     delle tab; mailto:/tel:/sms: consegnati all'OS;
  //   - gate sulle aperture di ULTERIORI finestre dal popup: un secondo popup
  //     di login concatenato (es. scelta account → verifica) resta una vera
  //     finestra (ricorsivamente hardened), tutto il resto torna dentro Filo
  //     come scheda normale — mai finestre libere non gestite.
  // `origine`: la scheda da cui nasce il popup. `madre`: chi la apre (la scheda, o la finestrella di una finestra
  // concatenata), il cui «Apri comunque» vale anche qui (#590).
  _hardenAuthPopup(win, origine = null, madre = origine) {
    if (!win || !win.webContents) return;
    // Nata da una finestra in incognito, è incognito anche lei: il suo IPC resta in memoria e i contatori non la vedono.
    if (this.incognito) win._filoIncognito = true;
    // Parla per la finestra di Filo da cui nasce: le sue schede, i suoi scaricamenti (src/main/mittente.js, #1523).
    win._filoOrigine = this.win;
    const pwc = win.webContents;
    // Senza barra dell'indirizzo il titolo è l'unico posto dove si legge il sito: lo scrive Filo, mai la pagina (#1066).
    const mostraSito = () => {
      if (win.isDestroyed() || pwc.isDestroyed()) return;
      let o = '';
      try { o = pwc.mainFrame.origin; } catch (_) {}
      try { win.setTitle(titoloFinestrella(pwc.getURL(), o)); } catch (_) {}
    };
    win.on('page-title-updated', (e) => e.preventDefault());
    pwc._filoFinestrella = true;
    // Come per le schede: fuori produzione i log della finestrella arrivano al main.
    if (process.env.NODE_ENV !== 'production') {
      pwc.on('console-message', ({ level, message }) => { console.log(`[popup:${level || 'log'}] ${message}`); });
    }
    const rientra = (b) => {
      if (!win.isDestroyed()) try { win.setBounds(dentroLoSchermo(b)); } catch (_) {}
    };
    rientra(win.getBounds());
    // window.moveTo/resizeTo della pagina: lo spostamento dell'utente, col mouse, resta libero.
    pwc.on('content-bounds-updated', (e, b) => { e.preventDefault(); rientra(b); });
    pwc.on('did-navigate', mostraSito);
    pwc.on('did-navigate-in-page', mostraSito);
    installZoom(pwc);
    registraFinestraDelSito(win, this.win);
    Permessi.seguiGesti(pwc);
    this._seguiRifiutiDiChromium(pwc);
    MenuDiRiserva.segui(pwc);
    // Le scorciatoie di Filo valgono anche col cursore nel sito, come dal suo strato del menu (#2934.1).
    collegaScorciatoie(pwc, win);
    this._stratoNellaFinestrella(win, pwc);
    try {
      pwc.setWebRTCIPHandlingPolicy(
        this.security.protectIpLeak ? 'default_public_interface_only' : 'default',
      );
    } catch (_) { /* policy non supportata in qualche build */ }
    // Il suo «Apri comunque» (#1813.1): nasce da quello di chi la apre, ora, e finisce come quello della scheda.
    const permesso = madre && madre.siteBlockAllowed
      ? { siteBlockAllowed: madre.siteBlockAllowed, _permessoRichieste: !!madre._permessoRichieste } : null;
    if (permesso) {
      this._registraPermessoRichieste(permesso, pwc);
      this._seguiUscitaDalSito(permesso, pwc);
    }
    let mostrata = false;
    pwc.on('did-navigate', () => { mostrata = true; });
    const seguita = origine ? this._finestrellaAperta(origine, win) : null;
    if (origine) win.once('closed', () => this._accessoDopoFinestrella(origine, seguita));
    // Una finestrella fermata prima di mostrare qualcosa resterebbe vuota a schermo; un rimbalzo del server fermato
    // la lascia su una pagina che ha già passato la mano e non va più avanti (#1277.2): si chiude anche quella.
    const ferma = (event, rimbalzo = false) => {
      event.preventDefault();
      if (!mostrata || rimbalzo) setImmediate(() => { try { win.close(); } catch (_) {} });
    };
    pwc.on('will-frame-navigate', (event) => fermaInvitoNelRiquadro(event, { win: this.win, wc: pwc }));
    // Una pagina di Filo qui girerebbe col preload delle pagine web (#1506).
    pwc.on('will-navigate', (event, url) => {
      if (isWebUnsafeNav(url) || navigazioneVersoFilo(url, { finestrella: true })) {
        event.preventDefault();
        this._esternoDallaPagina(pwc, origine ? origine.id : null, url, undefined, { navigazione: true });
        return;
      }
      if (this._maybeBlockNavigation(permesso, url)) ferma(event);
    });
    // SICUREZZA (#309) — come per le schede: will-navigate non copre i redirect
    // lato server, e un fornitore d'identità ostile potrebbe rimbalzare qui.
    pwc.on('will-redirect', (event, url) => {
      if (isWebUnsafeNav(url) || navigazioneVersoFilo(url, { finestrella: true })) {
        event.preventDefault();
        this._esternoDallaPagina(pwc, origine ? origine.id : null, url, undefined, { navigazione: true });
        return;
      }
      if (event.isMainFrame === false) return;
      if (this._maybeBlockNavigation(permesso, url)) ferma(event, true);
    });
    pwc.setWindowOpenHandler(({ url, referrer, features }) => {
      if (isWebUnsafeNav(url) || navigazioneVersoFilo(url, { finestrella: true })) {
        this._esternoDallaPagina(pwc, origine ? origine.id : null, url, referrer);
        return { action: 'deny' };
      }
      const accesso = isAuthPopup(url);
      // Prima che la finestra la spenda, come nelle schede.
      const scelta = Permessi.sceltaDallUtente(pwc, url);
      const gesto = (this.security.blockPopups || accesso) && Permessi.perUnaFinestra(pwc, url, referrer);
      if (this.security.blockPopups && !gesto) {
        this._notifyPopupBlocked(origine ? origine.id : null, url, pwc);
        return { action: 'deny' };
      }
      if (accesso && gesto) {
        if (this._maybeBlockNavigation(permesso, url)) return { action: 'deny' };
        return this._allowAuthPopup(url, features);
      }
      this.openTab(url, {
        activate: true,
        apriComunque: this._siteAllowedIn(permesso, url),
        permessoRichieste: this._siteAllowedIn(permesso, url) && !!(permesso && permesso._permessoRichieste),
        origine: { tipo: 'link', da: pwc.getURL(), gesto: Permessi.gestoRecente(pwc), daSito: !scelta },
      });
      return { action: 'deny' };
    });
    pwc.on('did-create-window', (child) => this._hardenAuthPopup(child, origine, permesso));
    this._sbGuardaFinestrella(win, origine, permesso);
  }

  // La finestrella è una pagina del sito come una scheda: il suo menu del tasto destro sta nel suo strato (#1054), mai
  // nel documento, che è proprio quello dove si incollano le password.
  _stratoNellaFinestrella(win, pwc) {
    // Anche i riquadri di Filo (#1509.1): fuori dal documento dove si scrive la password.
    const riquadri = new StratoDeiRiquadri(win, {
      area: (wc) => {
        if (wc !== pwc || win.isDestroyed()) return null;
        const [width, height] = win.getContentSize();
        return { x: 0, y: 0, width, height };
      },
      scheda: (wc) => (wc === pwc && !pwc.isDestroyed() ? { id: `finestrella-${pwc.id}`, url: pwc.getURL(), title: pwc.getTitle() } : null),
    });
    win._filoRiquadri = riquadri;
    riquadri.segui(pwc);
    win.on('resize', () => riquadri.posa());
    pwc.on('before-input-event', (e, input) => { if (riquadri.tasto(pwc, input)) e.preventDefault(); });
    const strato = new StratoDelMenu(win, {
      schedaAttiva: () => (pwc.isDestroyed() ? null : pwc),
      area: () => {
        if (win.isDestroyed()) return null;
        const [width, height] = win.getContentSize();
        return { x: 0, y: 0, width, height };
      },
      scheda: (wc) => (wc === pwc && !pwc.isDestroyed() ? { id: `finestrella-${pwc.id}`, url: pwc.getURL() } : null),
    });
    if (!strato.acceso) return;
    win._filoStrato = strato;
    pwc.on('context-menu', (_e, params) => strato.segnaClic(pwc, params));
    win.on('resize', () => strato.posa());
  }

  // Notifica la shell che un popup è stato bloccato sul tab `tabId`. La shell
  // mostra l'avviso "Bloccato popup da <host>" con «Apri» per aprirlo.
  // `pagina`: l'avviso chiuso dall'utente tace finché la scheda resta su quella pagina.
  _notifyPopupBlocked(tabId, url, wc = null) {
    try {
      let pagina = '';
      try { pagina = wc ? String(wc.getURL() || '').split('#')[0] : ''; } catch (_) {}
      // Posta, telefono e SMS non hanno un sito: l'avviso nomina la pagina che ci ha provato e l'app, non l'indirizzo.
      const app = isOsDelegatedScheme(url) ? new URL(url).protocol.toLowerCase().slice(0, -1) : '';
      const host = (app ? globalThis.SN_NOMI_SITO.sitoDi(pagina) : globalThis.SN_NOMI_SITO.sitoDi(url)) || (app ? '' : url);
      this.win.webContents.send('tabs:popup-blocked', { tabId, url, host, pagina, app });
    } catch (_) {}
  }

  // Posta, telefono e SMS chiesti da una pagina: col blocco dei popup acceso partono solo da un gesto, come le finestre.
  // `navigazione`: la navigazione è già partita, e il gesto che la porta Permessi l'ha messo da parte.
  _esternoDallaPagina(wc, tabId, url, referrer, { navigazione = false } = {}) {
    const invito = Boolean(globalThis.SN_WALLET?.isInviteDeepLink?.(url));
    if (!invito && !isOsDelegatedScheme(url)) {
      // Il clic dell'utente su un indirizzo fermato (zoommtg:, ms-teams:…) lo dice (#482); la pagina da sola resta muta.
      const dalClic = Permessi.perUnaFinestra(wc, url, referrer)
        || (navigazione && (Permessi.gestoPerLaNavigazione(wc) || Permessi.navigazioneDaGesto(wc)));
      if (appDallaPagina(wc, url, Boolean(dalClic), this.win)) return;
      if (dalClic) this._avvisaFermato(this.tabs.find((t) => t.id === tabId), url, urlDellaPagina(wc));
      return;
    }
    // Per l'invito il clic che ha fatto partire la navigazione lo conta `invitoFermato`, che lo spegne all'arrivo (#664).
    const gesto = Permessi.perUnaFinestra(wc, url, referrer) || (!invito && navigazione && Permessi.gestoPerLaNavigazione(wc));
    // L'invito scelto dall'utente (anche dal menu di Filo, che alla pagina non dà il gesto) lo porta dentro Filo.
    if (invito) { invitoFermato(url, { win: this.win, wc: gesto ? null : wc }); return; }
    if (this.security.blockPopups && !gesto) {
      this._notifyPopupBlocked(tabId, url, wc);
      return;
    }
    openExternalScheme(url);
  }

  // Una pagina del computer che cerca il web lo trova chiuso (fileDelComputer.js): lo dice una volta per pagina, sulla
  // scheda davanti; per una dietro, quando passa davanti.
  _senzaRete(tab, url) {
    if (!tab || !this.tabs.includes(tab)) return;
    let pagina = '';
    try { pagina = String(tab.view.webContents.getURL() || '').split('#')[0]; } catch (_) {}
    if (tab._senzaReteDetto === pagina) return;
    if (this.activeId !== tab.id) { tab._senzaReteInAttesa = url; return; }
    tab._senzaReteDetto = pagina;
    tab._senzaReteInAttesa = null;
    const a = avvisoSenzaRete(url);
    try { this.win.webContents.send('shell:toast', { text: a.testo, opts: { unica: `${a.chiave}:${tab.id}`, tipo: 'indirizzo_fermato' } }); } catch (_) {}
  }

  apriAppChiesta(id) {
    return apriAppChiesta(String(id || ''), this.win);
  }

  // Il collegamento file: cliccato sulla pagina di un file (page-preload.js): un Word o una cartella della sua cartella
  // dicono il perché vero (#1905.15). Da una pagina web lo dice _seguiRifiutiDiChromium, che nomina il sito.
  indirizzoRifiutatoDallaPagina(wc, url) {
    if (!/^file:/i.test(String(url || '')) || !Permessi.gestoRecente(wc)) return;
    const tab = this.tabs.find((t) => t.view && t.view.webContents === wc);
    if (!this._daUnFile(tab, url) || this._fileDaFile(tab, url)) return;
    this._avvisaFermato(tab, url);
  }

  // Un file: o un data: che Chromium rifiuta alla pagina prima che Filo lo veda (collegamento, script, finestra nuova):
  // dopo un clic o un tasto veri dell'utente si dice, uno per gesto; quello che la pagina tenta da sola resta muto, e
  // quello che carica (riquadri, immagini, suoni) non è un'apertura (#1318, aperturaRifiutata.js).
  _seguiRifiutiDiChromium(wc) {
    AperturaRifiutata.segui(wc, {
      paginaWeb: (w) => /^https?:/i.test(urlDellaPagina(w)),
      // L'inizio del gesto (il tasto o il pulsante premuto): quello che il gesto fa accadere viene dopo.
      gestoDa: (w) => (Permessi.gestoEntro(w, Permessi.GESTO_MS) ? Math.min(w._filoGestoVeroAlle || Infinity, w._filoGestoAlle) : 0),
      suApertura: (w, url) => {
        if (!Permessi.gestoPerUnAvviso(w)) return;
        // Da un file aperto, uno che la sua scheda legge non è rifiutato: si segue, qui o in una scheda nuova (#1905.2).
        const tab = this.tabs.find((t) => t.view && t.view.webContents === w);
        if (this._fileDaFile(tab, url)) return;
        this._avvisaFermato(tab, url, urlDellaPagina(w));
      },
    });
  }

  // Da un file aperto un collegamento a un altro che la sua scheda legge si segue, da ogni strada: nella stessa scheda,
  // in una nuova (target, Ctrl/Cmd+clic, clic centrale, window.open, il tasto destro), dall'«Apri» del popup (#1905.2).
  _fileDaFile(tab, url) {
    return this._daUnFile(tab, url) && FileDelComputer.concessoDaLink(tab._fileConcesso, url);
  }

  _daUnFile(tab, url) {
    if (!tab || !tab._fileConcesso || !/^file:/i.test(String(url || ''))) return false;
    let da = '';
    try { da = String(tab.view.webContents.getURL() || ''); } catch (_) {}
    return /^file:/i.test(da);
  }

  // Un indirizzo fermato sulla pagina di `tab`: un file della cartella che la pagina di un file legge, ma che lei non
  // segue (una cartella, un Word), dice il perché vero (#1905.15); il resto è fermato per sicurezza. Vero nel primo caso.
  // `pagina`: la pagina web che l'ha chiesto, che l'avviso nomina al posto del percorso.
  _avvisaFermato(tab, url, pagina = '') {
    const m = this._daUnFile(tab, url) ? FileDelComputer.motivoDaLink(tab._fileConcesso, url) : null;
    if (m) FileDelComputer.avvisaNonAperto(this.win, m);
    else avvisaIndirizzoFermato(url, this.win, pagina);
    return !!m;
  }

  // Un collegamento a un file lasciato sulla fila delle schede (#1905.15) vale come il Ctrl+clic sulla pagina davanti,
  // da cui parte il trascinamento: sul «+» una scheda nuova, al centro di una scheda quella, con la sua concessione.
  fileSullaFila(url, { id = null } = {}) {
    const davanti = this.tabs.find((t) => t.id === this.activeId);
    if (!this._fileDaFile(davanti, url)) { this._avvisaFermato(davanti, url); return null; }
    if (id == null) return this._apriFileDaFile(davanti, url) || null;
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return null;
    if (this._fileDaFile(tab, url)) {
      try { tab.view.webContents.loadURL(url); } catch (_) {}
    } else {
      const nuova = FileDelComputer.concedi(url, { come: davanti._fileConcesso });
      if (!nuova) return null;
      FileDelComputer.revoca(tab._fileConcesso);
      tab._fileConcesso = nuova;
      this._recreateView(tab, url, { nuova: true });
    }
    this.activate(id);
    return id;
  }

  // Un collegamento al web da una pagina del computer (#1905.12): col clic vero dell'utente si apre in una scheda
  // normale nuova, fuori dalla sessione del file, che resta senza rete; senza clic non porta da nessuna parte. La
  // pagina non legge i file accanto (#1905.1): l'indirizzo porta solo quello che porterebbe in un browser.
  _webDaFile(tab, url, { gesto = false, sfondo = false } = {}) {
    if (!gesto) { this._senzaRete(tab, url); return; }
    let da = '';
    try { da = tab._urlNavigato || tab.view.webContents.getURL(); } catch (_) {}
    this.apriDaCollegamento(url, { sfondo, daScheda: this.tabs.includes(tab) ? tab : null, gesto: true, fromUrl: da });
  }

  // Un file della cronologia della scheda che la sua concessione non copre più (la scheda è passata al web dalla barra,
  // o la concessione è andata): l'aveva aperto l'utente qui, e torna in una sessione sua (#1905.11). Solo dalla
  // cronologia: un salto chiesto da una pagina trova la sessione senza concessione.
  _fileDallaStoria(tab, url) {
    if (!/^file:/i.test(String(url || '')) || FileDelComputer.concessoDaLink(tab._fileConcesso, url)) return;
    const nuova = FileDelComputer.concedi(url);
    if (nuova) { FileDelComputer.revoca(tab._fileConcesso); tab._fileConcesso = nuova; }
  }

  // La scheda nuova legge quello che leggeva la sua: un collegamento vale come nella stessa scheda.
  _apriFileDaFile(tab, url, { activate = true } = {}) {
    let da = '';
    try { da = tab._urlNavigato || tab.view.webContents.getURL(); } catch (_) {}
    return this.openTab(url, {
      activate, openedByLink: true, fileDelComputer: true, fileCome: tab._fileConcesso,
      origine: { tipo: 'link', da, gesto: true, daScheda: tab.id },
    });
  }

  // Il tasto destro «Apri in nuova tab» su un collegamento della pagina di un file: l'id della scheda nuova, vero se
  // un avviso ha detto perché non si apre (una cartella, un Word), null se non è un file della sua cartella.
  apriFileDallaScheda(tabId, url) {
    const tab = this.tabs.find((t) => t.id === tabId);
    if (this._fileDaFile(tab, url)) return this._apriFileDaFile(tab, url);
    return this._daUnFile(tab, url) && FileDelComputer.motivoDaLink(tab._fileConcesso, url) ? this._avvisaFermato(tab, url) : null;
  }

  // Il lasciapassare che «Apri» dà alla finestra di accesso che la pagina richiede su suo ordine: una volta, subito.
  _riaperturaDiAccesso(tab, url) {
    const r = tab && tab._riaperturaAccesso;
    if (!r || r.url !== url || Date.now() > r.fino) return false;
    tab._riaperturaAccesso = null;
    return true;
  }

  // Chiamato da IPC quando l'utente clicca "Apri" sull'avviso — il popup era
  // legittimo (es. share dialog, OAuth) e va aperto bypassando il blocco dei
  // popup, NON la lista dei siti bloccati: quella la scavalca solo `apriComunque`,
  // l'«Apri comunque» della notifica di sito bloccato.
  // `daScheda`: la scheda che aveva chiesto il popup, il cui «Apri comunque» vale anche per lui.
  openBlockedPopup(url, { apriComunque = false, daScheda = null } = {}) {
    const origine = daScheda ? this.tabs.find((t) => t.id === daScheda) : null;
    if (this._fileDaFile(origine, url)) { this._apriFileDaFile(origine, url); return; }
    if (openExternalScheme(url)) return;
    if (this._riapriAccessoDallaPagina(origine, url)) return;
    const eredita = this._siteAllowedIn(origine, url);
    if (apriComunque) this._contaApriComunque(url);
    // Per il giudizio sui siti il popup resta chiesto dalla pagina: il clic su «Apri» è sulla notifica, non sul sito.
    // Senza una scheda di partenza è l'«Apri comunque» della chat; da una pagina di Filo il clic su «Apri» è suo.
    const da = (!origine || origine.isInternal) ? { tipo: 'filo', gesto: true }
      : { tipo: 'link', da: origine._urlNavigato || origine.view.webContents.getURL(), gesto: false };
    this.openTab(url, {
      activate: true,
      apriComunque: !!apriComunque || eredita,
      permessoRichieste: !!apriComunque || (eredita && !!origine._permessoRichieste),
      origine: da,
    });
  }

  // Una finestra di accesso aperta da Filo sarebbe staccata dal sito e l'esito non gli tornerebbe: la riapre la pagina
  // stessa, dal mondo isolato (che la pagina non può alterare), finché è ancora quella che l'aveva chiesta.
  _riapriAccessoDallaPagina(tab, url) {
    const a = tab && tab._accessoBloccato;
    if (!a || a.url !== url || tab.isInternal !== false || !isAuthPopup(url)) return false;
    let wc = null;
    try { wc = tab.view.webContents; } catch (_) {}
    if (!wc || wc.isDestroyed() || wc.getURL() !== a.pagina) return false;
    tab._accessoBloccato = null;
    tab._riaperturaAccesso = { url, fino: Date.now() + RIAPERTURA_ACCESSO_MS };
    const codice = `void window.open(${JSON.stringify(url)}, ${JSON.stringify(a.nome)}, ${JSON.stringify(a.misure)})`;
    try { wc.executeJavaScriptInIsolatedWorld(MONDO_RIAPERTURA, [{ code: codice }], false).catch(() => {}); } catch (_) { return false; }
    return true;
  }

  // #412 — un link "Scarica" con target=_blank (o window.open) apre una nuova
  // scheda che, servita con Content-Disposition:attachment, diventa subito uno
  // scaricamento: nessuna pagina si committa mai e la scheda resta a about:blank
  // — bianca, titolo "Nuova scheda", attiva — che l'utente deve chiudere a mano.
  // #441 — stesso attrito, un passo più in là: certi siti aprono una pagina
  // intermedia ("Grazie, il download partirà a breve…") che avvia il file da
  // sola. Ha contenuto vero, quindi la regola del #412 non la tocca, ma resta
  // una scheda usa e getta. La chiudiamo solo con la firma stretta descritta in
  // src/shared/downloadTabs.js (nata da un link, mai navigata dentro, mai
  // toccata dall'utente, download partito entro pochi secondi dal caricamento)
  // e, siccome lì qualcosa da perdere c'era, con un avviso "Riapri".
  // Il gestore download (services/downloads.js) ci passa la webContents che ha
  // originato lo scaricamento. La scheda superflua NON viene archiviata (non è
  // un sito che l'utente ha visitato per il suo contenuto): non passa da
  // closeTab.
  handleDownloadStarted(wc, info = null) {
    if (!wc) return;
    const tab = this.tabs.find((t) => {
      try { return t.view && t.view.webContents === wc; } catch (_) { return false; }
    });
    if (!tab) return;
    if (info) this._sbOnDownload(tab, info);
    // Una scheda che è diventata un file e porta l'avviso del sito resta: l'avviso sta su di lei (#814).
    if (tab.sbAvviso && !tab._everNavigated) { tab._sbSoloAvviso = true; return; }
    const decision = decideCloseOnDownload({
      isInternal: !!tab.isInternal,
      everNavigated: !!tab._everNavigated,
      openedByLink: !!tab._openedByLink,
      canBack: !!tab.canBack,
      userInputAt: tab._userInputAt || null,
      navigatedAt: tab._navigatedAt || null,
      now: Date.now(),
    });
    if (!decision.close) return;
    // La pagina-ponte aveva contenuto: l'utente deve poter tornare indietro se
    // quella scheda gli serviva davvero (chiudere da soli qualcosa di visibile
    // senza via di ritorno sarebbe peggio dell'attrito che togliamo).
    const undo = decision.reason === 'bridge'
      ? { title: tab.title, url: tab.url }
      : null;
    if (this._dropTab(tab) && undo) this._notifyBridgeTabClosed(undo);
  }

  // Toglie una scheda che non ha mai mostrato niente di suo (ponte di un
  // download, redirect bloccato): senza archiviarla, a differenza di closeTab.
  _dropTab(tab) {
    const idx = this.tabs.findIndex((t) => t.id === tab.id);
    if (idx < 0) return false;
    Strade.misura('chiusa', this, tab);
    this._avvisaSorvegliante(tab, 'chiusa');
    ContatoriHomePagina.misura('proposteVia', tab._proposte);
    this._nelFilo('schedaChiusa', tab, { come: 'servizio' });
    this._esitoApertura(tab, null);
    try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
    ChiusuraConCaselle.chiudi(tab.view.webContents);
    ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
    FileDelComputer.revoca(tab._fileConcesso);
    this.tabs.splice(idx, 1);
    if (this.activeId === tab.id) {
      const next = this._mostRecentlyActiveTab() || this.tabs[idx] || this.tabs[idx - 1];
      if (next) this.activate(next.id);
      else this.openTab('filo://newtab/');
    } else {
      this._broadcast();
    }
    return true;
  }

  // #441 — avviso discreto dopo aver chiuso una pagina-ponte, con "Riapri".
  _notifyBridgeTabClosed({ title, url }) {
    if (!url) return;
    let label = String(title || '').trim();
    if (!label || label === 'Nuova scheda') {
      try { label = new URL(url).host; } catch (_) { label = url; }
    }
    if (label.length > 40) label = `${label.slice(0, 39)}…`;
    try {
      this.win.webContents.send('shell:toast', {
        text: `Chiusa «${label}»: serviva solo ad avviare lo scaricamento`,
        opts: { tipo: 'scheda_ponte_chiusa', actions: [{ label: 'Riapri', openUrl: url }] },
      });
    } catch (_) {}
  }

  // Un collegamento che Filo apre per conto di una pagina, dopo la porta delle uscite (#810): la posta al sistema, i
  // siti in blacklist fermati come un clic, il resto in una scheda nuova. `gesto`: l'ha chiesto un clic dell'utente,
  // che vale per la pagina d'arrivo come un clic su un sito (lo scaricamento della pagina di ringraziamento è voluto).
  // `fromUrl`: la pagina web che ha messo il collegamento davanti; per il giudizio sui siti arriva da lei, non da Filo.
  // `daScheda`: la pagina dove l'utente ha scelto il link (menu di riserva, una pagina di Filo, l'assistente sopra una
  // pagina), dove compare l'avviso che lo precede (#965).
  apriDaCollegamento(url, { sfondo = false, daScheda = null, gesto = false, fromUrl = '', azioneMisurata = null } = {}) {
    if (isWebUnsafeNav(url)) {
      // Un'app dell'elenco scelta su una pagina dal menu (quello di Filo o di riserva) chiede come il clic (#482.1).
      const pwc = daScheda && daScheda.isInternal === false && this.tabs.includes(daScheda) && daScheda.view && daScheda.view.webContents;
      if (pwc && !pwc.isDestroyed() && appDallaPagina(pwc, url, Boolean(gesto), this.win)) return true;
      const pagina = fromUrl || (daScheda && !daScheda.isInternal ? urlDellaPagina(daScheda.view && daScheda.view.webContents) : '');
      return fermaNavigazione(url, { win: this.win, pagina });
    }
    if (this._maybeBlockNavigation(null, url)) return false;
    const origine = paginaNonDiFilo(fromUrl) ? { tipo: 'link', da: String(fromUrl), gesto: !!gesto } : { tipo: 'filo', gesto: !!gesto };
    // Un collegamento da una pagina di Filo a un'altra, in una scheda nuova (#1468).
    if (/^filo:/i.test(String(url || '')) && daScheda && /^filo:/i.test(String(daScheda.url || ''))) {
      Strade.misura('pagina', url, 'collegamento_interno', { finestra: this, incognito: this.incognito });
    }
    const apri = (segna) => {
      const id = this.openTab(url, { activate: !sfondo, openedByLink: true, origine, azioneMisurata, daGesto: !!gesto });
      if (segna) segna(this.tabs.find((t) => t.id === id));
    };
    if (daScheda && this._sbPrimaDelClic(daScheda, url, apri, { daFilo: true })) return true;
    apri();
    return true;
  }

  // #590 — L'UNICO punto che applica la lista dei siti bloccati: ci passano
  // openTab, navigate, will-navigate, will-redirect, la storia, le viste ricreate e il commit.
  // Ritorna la decisione ({ host, reason, target }) se la lista ferma `url`, altrimenti
  // null; non avvisa. `tab` è la scheda di partenza, che può avere un «Apri comunque».
  _decisioneBlocco(tab, url) {
    if (this._siteAllowedIn(tab, url)) return null;
    // Un indirizzo nudo («sito.com», come lo manda a volte il modello) si
    // giudica per quello che diventerà caricandolo.
    const target = indirizzoDaCaricare(url);
    let decision;
    try {
      decision = require('./services/siteBlock').shouldBlockNavigation(target);
    } catch (_) {
      return null;
    }
    if (!decision || !decision.block) return null;
    return { ...decision, target };
  }

  // Come è finita la prima apertura di una scheda appena nata (#590): `bloccata` è la decisione
  // della lista se l'ha fermata un rimbalzo del server o della pagina (rinvio, script), null se la
  // pagina è arrivata e ci è rimasta o dopo `tetto` ms. Serve a chi l'ha aperta per conto
  // dell'utente (NAVIGA) per non dire «aperta» a vuoto.
  esitoApertura(id, { tetto = 5000 } = {}) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || tab._everNavigated) return Promise.resolve({ bloccata: null });
    return new Promise((resolve) => {
      const timer = setTimeout(() => this._esitoApertura(tab, null), tetto);
      if (!tab._attesaEsito) tab._attesaEsito = [];
      tab._attesaEsito.push((bloccata) => { clearTimeout(timer); resolve({ bloccata }); });
    });
  }

  // La chat che ha chiesto l'apertura di `id`, con l'id dell'azione: dopo l'attesa di esitoApertura,
  // un blocco che la pagina provoca da sé le arriva lo stesso. `assistente`: l'assistente sulla pagina,
  // che ascolta coi content script invece che sul canale della home. `verso`: dove ascolta, se non è `wc` (l'Aiuto
  // nello strato sopra il sito, #1509.3); il permesso di «Apri comunque» resta della pagina `wc`.
  seguiApertura(id, { wc, verso = wc, callId, assistente = false } = {}) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || !wc || !callId) return;
    tab._aperturaChat = { wc, verso: verso || wc, callId, assistente: !!assistente, da: Date.now() };
  }

  // «Apri comunque» dell'assistente sulla pagina: una pagina web lo può chiedere solo per un
  // indirizzo che la lista ha fermato a un'apertura chiesta da lei stessa.
  ricordaApribile(wc, url) {
    if (!wc || !url) return;
    if (!this._apribiliAssistente) this._apribiliAssistente = new WeakMap();
    let set = this._apribiliAssistente.get(wc);
    if (!set) { set = new Set(); this._apribiliAssistente.set(wc, set); }
    set.add(String(url));
  }

  apribileDallAssistente(wc, url) {
    const set = wc && this._apribiliAssistente && this._apribiliAssistente.get(wc);
    return !!set && set.has(String(url || ''));
  }

  _bloccoDopoApertura(tab, bloccata) {
    const c = tab._aperturaChat;
    tab._aperturaChat = null;
    if (!c || (tab._userInputAt || 0) >= c.da || Date.now() - c.da > SEGUI_APERTURA_MS) return;
    const dati = { callId: c.callId, host: bloccata.host, reason: bloccata.reason || '', url: bloccata.target };
    try {
      if (c.wc.isDestroyed()) return;
      if (c.assistente) {
        this.ricordaApribile(c.wc, dati.url);
        const verso = c.verso && !c.verso.isDestroyed() ? c.verso : c.wc;
        verso.send('filo:broadcast', { type: globalThis.SN_MSG?.MSG?.APERTURA_FERMATA || 'apertura_fermata', ...dati });
      } else {
        c.wc.send('filo:apertura-fermata', dati);
      }
    } catch (_) {}
  }

  _esitoApertura(tab, bloccata) {
    const attese = tab._attesaEsito;
    if (!attese) {
      if (bloccata && tab._aperturaChat) this._bloccoDopoApertura(tab, bloccata);
      return;
    }
    tab._attesaEsito = null;
    // Detto adesso a chi aspettava: non va ridetto dopo.
    if (bloccata) tab._aperturaChat = null;
    clearTimeout(tab._assestamento);
    tab._assestamento = null;
    for (const a of attese) a(bloccata);
  }

  // Arrivata la prima pagina, l'esito aspetta che finisca di caricare e un attimo dopo: un rinvio
  // scritto nella pagina parte a caricamento finito. Al massimo ASSESTAMENTO_MS dopo l'arrivo.
  _assestaEsito(tab) {
    if (!tab._attesaEsito || tab._assestamento) return;
    const arrivata = () => this._esitoApertura(tab, null);
    tab._assestamento = setTimeout(arrivata, ASSESTAMENTO_MS);
    const wc = tab.view.webContents;
    const riprogramma = (ms) => {
      if (!tab._attesaEsito) return;
      clearTimeout(tab._assestamento);
      tab._assestamento = setTimeout(arrivata, ms);
    };
    try {
      wc.once('did-stop-loading', () => {
        if (!tab._attesaEsito) return;
        // Una pagina che dichiara di spostarsi fra poco è un passaggio: si aspetta dove porta
        // (dentro il tetto di esitoApertura). Quello che fa più tardi lo dice _bloccoDopoApertura.
        wc.executeJavaScript(RINVIO_DICHIARATO_JS, false)
          .then((sec) => riprogramma((Number(sec) >= 0 ? Number(sec) * 1000 : 0) + DOPO_CARICAMENTO_MS))
          .catch(() => riprogramma(DOPO_CARICAMENTO_MS));
      });
    } catch (_) {}
  }

  // Come _decisioneBlocco, e se blocca lo dice con la notifica «Sito bloccato».
  _maybeBlockNavigation(tab, url) {
    const decision = this._decisioneBlocco(tab, url);
    if (decision) { this._notifyBlocked(decision); this._contaBloccato(decision); }
    return decision;
  }

  // Un salto della pagina della scheda (link, rinvio, rimbalzo del server) fermato dalla lista: oltre
  // alla notifica, l'esito va a chi aveva chiesto di aprire la scheda, qualunque forma abbia il salto.
  _fermaSaltoDellaScheda(tab, url) {
    const fermata = this._maybeBlockNavigation(tab, url);
    if (fermata) this._esitoApertura(tab, fermata);
    return fermata;
  }

  // La scheda passa alla pagina «Sito bloccato» al posto di `url`, che per l'utente
  // resta il suo indirizzo (sessione, ricarica, duplica).
  _mostraPaginaBloccata(tab, url, decision) {
    const NE = globalThis.SN_NET_ERROR;
    if (!NE) return;
    if (!tab._pagineBloccate) tab._pagineBloccate = new Set();
    tab._pagineBloccate.add(indirizzoCanonico(url));
    tab.url = url;
    if (!bloccoSenzaTracce(decision)) this._erroreVisto('rete:bloccato');
    this._contaBloccato(decision);
    try { tab.view.webContents.loadURL(NE.buildUrl(url, NE.BLOCKED_CODE, decision.reason)); } catch (_) {}
  }

  // La pagina d'errore che la persona vede è un errore visto (#1461): il codice di Chromium, un numero, mai l'indirizzo.
  _erroreVisto(tipo) {
    try { globalThis.SN_CONTATORI_MAIN && globalThis.SN_CONTATORI_MAIN.erroreVisto(tipo, { incognito: !!this.win._filoIncognito }); } catch (_) {}
  }

  // I contatori della navigazione (#1469): `costruisci` riceve SN_CONTATORI.NAV e ne sceglie la voce.
  _contaNavigazione(costruisci) {
    try {
      const M = globalThis.SN_CONTATORI_MAIN;
      const C = globalThis.SN_CONTATORI;
      if (M && C) M.navigazione(costruisci(C.NAV), { incognito: !!(this.incognito || (this.win && this.win._filoIncognito)) });
    } catch (_) {}
  }

  // Un sito bloccato si conta una volta per sito ogni mezzo minuto: una pagina che riprova di continuo è un blocco solo.
  _contaBloccato(decision) {
    if (bloccoSenzaTracce(decision)) return;
    const host = String((decision && decision.host) || '');
    const ora = Date.now();
    if (!this._bloccatiContati) this._bloccatiContati = new Map();
    const prima = this._bloccatiContati.get(host);
    if (prima != null && ora - prima < 30 * 1000) return;
    this._bloccatiContati.set(host, ora);
    if (this._bloccatiContati.size > 200) this._bloccatiContati.delete(this._bloccatiContati.keys().next().value);
    this._contaNavigazione((N) => N.sitoBloccato(decision && decision.reason));
  }

  // «Riprova» sulla pagina d'errore (#1469), o la ricarica che fa lo stesso: l'esito lo dice la navigazione che segue,
  // arrivata (did-navigate) o fallita di nuovo (did-fail-load). Un minuto senza esito non conta.
  _segnaRiprova(tab, paginaErrore) {
    const NE = globalThis.SN_NET_ERROR;
    const p = NE && NE.parse(paginaErrore);
    if (!p || !p.target || p.code === NE.BLOCKED_CODE || p.code === NE.CRASH_CODE) return;
    tab._riprova = { codice: p.code, wc: tab.view.webContents, t: Date.now(), verso: indirizzoCanonico(p.target) };
  }

  // Il salto chiesto dalla pagina d'errore stessa verso il suo sito: il suo «Riprova». Solo dietro un input vero:
  // la pagina «Sei offline» riprova da sola al ritorno della rete, e quello non è un «Riprova» premuto.
  _riprovaDallaPagina(tab, wc, url, event) {
    const NE = globalThis.SN_NET_ERROR;
    if (Date.now() - (tab._userInputAt || 0) > RIPROVA_GESTO_MS) return false;
    try {
      const corrente = wc.getURL() || '';
      const da = (event && event.initiator && event.initiator.url) || corrente;
      const target = NE && NE.isErrorPageUrl(corrente) ? NE.targetOf(corrente) : null;
      return !!target && da === corrente && indirizzoCanonico(target) === indirizzoCanonico(url);
    } catch (_) { return false; }
  }

  _esitoRiprova(tab, wc, riuscita) {
    const r = tab._riprova;
    if (!r || r.wc !== wc) return;
    tab._riprova = null;
    if (Date.now() - r.t > 60 * 1000) return;
    this._contaNavigazione((N) => N.navRiprova(r.codice, riuscita));
  }

  // Il salto da una pagina «Sito bloccato» messa dal main al suo sito è il suo «Apri comunque»:
  // la pagina lo fa solo al clic. Una pagina «Sito bloccato» aperta da altri non concede niente.
  _apriComunqueDallaPagina(tab, url, event) {
    const NE = globalThis.SN_NET_ERROR;
    if (!NE || !tab._pagineBloccate) return false;
    try {
      const corrente = tab.view.webContents.getURL() || '';
      const da = (event && event.initiator && event.initiator.url) || corrente;
      if (!NE.isBlockedPageUrl(corrente) || da !== corrente) return false;
      const bersaglio = indirizzoCanonico(NE.targetOf(corrente));
      return bersaglio === indirizzoCanonico(url) && tab._pagineBloccate.has(bersaglio);
    } catch (_) { return false; }
  }

  // Da una scheda del web nessuna navigazione arriva su una pagina di Filo (#1506), tranne «Gestisci i siti bloccati»
  // dalla pagina «Sito bloccato» che il main ha messo in quella scheda.
  _versoFiloDaFuori(tab, url) {
    if (!navigazioneVersoFilo(url, { interna: !!tab.isInternal })) return false;
    return !(paginaDeiBloccati(url) && this._paginaBloccataDelMain(tab));
  }

  _paginaBloccataDelMain(tab) {
    const NE = globalThis.SN_NET_ERROR;
    if (!NE || !tab._pagineBloccate) return false;
    try {
      const corrente = tab.view.webContents.getURL() || '';
      return NE.isBlockedPageUrl(corrente) && tab._pagineBloccate.has(indirizzoCanonico(NE.targetOf(corrente)));
    } catch (_) { return false; }
  }

  _concediApriComunque(tab, url) {
    const sito = siteBlockSiteOf(url);
    if (!sito) return;
    this._contaApriComunque(url);
    tab.siteBlockAllowed = sito;
    tab._permessoRichieste = true;
    this._registraPermessoRichieste(tab);
  }

  // «Apri comunque» su un sito ancora in lista, dalla pagina, dalla notifica o dalla chat: il conto per lista (#1469).
  _contaApriComunque(url) {
    const d = this._decisioneBlocco(null, url);
    if (d && !bloccoSenzaTracce(d)) this._contaNavigazione((N) => N.apriComunque(d.reason));
  }

  // Il sì di un «Apri comunque» vale anche per il blocco delle richieste di quel webContents.
  // `tab`: chi porta il permesso, una scheda o una finestrella (che passa il suo `wc`).
  _registraPermessoRichieste(tab, wc = tab.view.webContents) {
    if (!tab.siteBlockAllowed || !tab._permessoRichieste) return;
    const wcId = wc.id;
    const nuovo = !permessiApriComunque.has(wcId);
    permessiApriComunque.set(wcId, tab.siteBlockAllowed);
    if (nuovo) wc.once('destroyed', () => permessiApriComunque.delete(wcId));
  }

  // Prima che la pagina nuova chieda le sue risorse: un rimbalzo del server conta come il link.
  _seguiUscitaDalSito(tab, wc) {
    const lascia = (e, u, _inPagina, principale) => {
      const url = typeof u === 'string' ? u : (e && e.url) || '';
      const main = typeof principale === 'boolean' ? principale : !(e && e.isMainFrame === false);
      if (main && url) this._lasciaIlSito(tab, wc, url);
    };
    wc.on('did-start-navigation', lascia);
    wc.on('did-redirect-navigation', lascia);
  }

  // «Apri comunque» vale per attraversare quel link (#1277.3): la pagina principale che passa a un altro sito del web lo
  // chiude, per le navigazioni e per le richieste, qui e nelle schede e finestrelle che nasceranno da qui. Una regola
  // sola per scheda e finestrella (#1813.1).
  _lasciaIlSito(tab, wc, url) {
    if (!tab.siteBlockAllowed) return;
    const sito = siteBlockSiteOf(url);
    if (!sito || sito === tab.siteBlockAllowed) return;
    tab.siteBlockAllowed = null;
    tab._permessoRichieste = false;
    if (wc) permessiApriComunque.delete(wc.id);
  }

  // Una pagina che sta per un indirizzo (errore di rete, «Sito bloccato») ne prende il posto nella storia, e
  // viceversa: senza, Indietro da lì riapre l'indirizzo, che fallisce o si ferma di nuovo (#871 giro 9).
  _sostituisciVoceGemella(wc, url) {
    const NE = globalThis.SN_NET_ERROR;
    if (!NE) return;
    try {
      const h = wc.navigationHistory;
      for (let i = h.getActiveIndex(); i >= 1; i--) {
        const prima = (h.getEntryAtIndex(i - 1) || {}).url || '';
        const gemelle = (NE.isErrorPageUrl(url) || NE.isErrorPageUrl(prima)) && this._urlUtente(prima, wc) === this._urlUtente(url, wc);
        if (!gemelle) return;
        h.removeEntryAtIndex(i - 1);
      }
    } catch (_) {}
  }

  // #590 — la lista è cambiata: una scheda su un sito appena messo in lista passa
  // alla pagina «Sito bloccato»; una ferma lì per un sito uscito dalla lista torna sul sito.
  riapplicaListaBloccati(opts) {
    if (opts && opts.mentreScrive) this._listaCambiaFino = Date.now() + LISTA_FERMA_MS;
    for (const tab of this.tabs) this._seguiLista(tab);
  }

  // #576.2 — l'elenco dei riquadri nascosti è cambiato: ogni scheda rimette il foglio del suo sito.
  riapplicaRiquadriNascosti() {
    for (const tab of this.tabs) this._riquadriNascosti(tab);
  }

  // Un foglio dell'utente nel documento principale: vince anche sulle regole della pagina con !important. Un foglio
  // inserito non si toglie (removeInsertedCSS lo lascia lì): ogni versione ha un cancello, e la si spegne mettendolo
  // sulla radice. `rifai`: una pagina nuova, che parte senza fogli.
  _riquadriNascosti(tab, { rifai = false } = {}) {
    if (tab.isInternal) return;
    let wc = null;
    try { wc = tab.view.webContents; if (wc.isDestroyed()) return; } catch (_) { return; }
    const Eccezioni = require('./services/eccezioniSiti');
    const url = wc.getURL();
    // Quelli che si riconoscono dal testo li nasconde la pagina (#1813.1): a una pagina nuova li chiede lei.
    const testi = Eccezioni.testiRiquadri(url);
    const firmaTesti = JSON.stringify(testi);
    if (!rifai && tab._riquadriTesti && tab._riquadriTesti.wc === wc && tab._riquadriTesti.firma !== firmaTesti) {
      try { wc.mainFrame.send('filo:broadcast', { type: globalThis.SN_MSG?.MSG?.RIQUADRI_PER_TESTO || 'riquadri_per_testo', regole: testi }); } catch (_) {}
    }
    tab._riquadriTesti = { wc, firma: firmaTesti };
    const firma = Eccezioni.cssRiquadri(url);
    const prima = rifai ? null : tab._riquadriCss;
    if (prima && prima.wc === wc && prima.firma === firma) return;
    if (prima && prima.wc === wc && prima.cancello) {
      wc.executeJavaScript(`document.documentElement && document.documentElement.setAttribute(${JSON.stringify(prima.cancello)}, '')`).catch(() => {});
    }
    tab._riquadriCss = { wc, firma, cancello: '' };
    if (!firma) return;
    const cancello = `data-filo-rq-${Math.random().toString(36).slice(2, 10)}`;
    tab._riquadriCss.cancello = cancello;
    wc.insertCSS(Eccezioni.cssRiquadri(url, cancello), { cssOrigin: 'user' }).catch(() => {});
  }

  // Con `ora` (la scheda viene guardata) la lista vale subito, anche se è a metà.
  _seguiLista(tab, { ora = false } = {}) {
    clearTimeout(tab._listaTimer);
    tab._listaTimer = null;
    const NE = globalThis.SN_NET_ERROR;
    if (!NE || !this.tabs.includes(tab)) return;
    let grezzo = '';
    try { grezzo = tab.view.webContents.getURL() || ''; } catch (_) { return; }
    let passo = null;
    if (NE.isBlockedPageUrl(grezzo)) {
      const target = this._daRiaprire(tab);
      if (target) passo = () => { try { tab.view.webContents.loadURL(target); } catch (_) {} };
    } else {
      // Anche una pagina d'errore di rete: per l'utente la scheda sta sul sito che non si è aperto.
      const sito = NE.targetOf(grezzo) || grezzo;
      const decision = /^https?:\/\//i.test(sito) ? this._decisioneBlocco(tab, sito) : null;
      if (decision) passo = () => this._mostraPaginaBloccata(tab, sito, decision);
    }
    if (!passo) return;
    const attesa = (this._listaCambiaFino || 0) - Date.now();
    if (ora || attesa <= 0) passo();
    else tab._listaTimer = setTimeout(() => this._seguiLista(tab), attesa);
  }

  // Il sito della pagina «Sito bloccato» messa dal main, se adesso la lista lo lascia aprire.
  _daRiaprire(tab) {
    const NE = globalThis.SN_NET_ERROR;
    if (!NE || !tab._pagineBloccate || !this.tabs.includes(tab)) return null;
    let grezzo = '';
    try { grezzo = tab.view.webContents.getURL() || ''; } catch (_) { return null; }
    if (!NE.isBlockedPageUrl(grezzo)) return null;
    const target = NE.targetOf(grezzo);
    return target && !this._decisioneBlocco(tab, target) ? target : null;
  }

  _siteAllowedIn(tab, url) {
    return !!(tab && tab.siteBlockAllowed && siteBlockSiteOf(url) === tab.siteBlockAllowed);
  }

  // Notifica in basso a destra (#170.1): sito bloccato + azione "Apri comunque", che riusa
  // openBlockedPopup. `decision` viene da _decisioneBlocco: il motivo distingue le liste pubbliche.
  _notifyBlocked({ host, target, reason, categoria }) {
    try {
      const label = host || globalThis.SN_NOMI_SITO.sitoDi(target) || target;
      const perche = reason === 'lists' ? ' · pubblicità e tracciamento' : '';
      const cat = reason === 'categoria';
      this.win.webContents.send('shell:toast', {
        text: cat ? `Bloccato: ${label} è in una categoria che hai scelto di bloccare («${categoria || ''}»)` : `Sito bloccato: ${label}${perche}`,
        // Una pagina che riprova in continuazione non impila notifiche: finché questa è a schermo resta una.
        // Le categorie non si contano (#984): niente tipo, che è la chiave dei contatori delle notifiche.
        opts: { unica: `sito-bloccato:${label}`, ...(cat ? {} : { tipo: 'sito_bloccato' }), indirizzo: target, actions: [{ label: 'Apri comunque', openUrl: target, apriComunque: true }] },
      });
    } catch (_) {}
  }

  // ─── rilevamento siti pericolosi ─────────────────────────────────────────
  // (vedi src/main/services/safebrowse/ e src/main/tabs/tabSafebrowse.js).
  // I metodi safebrowse sono estratti in tabSafebrowse.js e installati sul
  // prototype in fondo a questo file (mixin); l'avviso lo disegna avvisoSito.js.


  snapshot() {
    return {
      activeId: this.activeId,
      tabs: this.tabs.map((t) => ({
        id: t.id,
        title: t.title,
        url: t.url,
        favicon: t.favicon,
        // In coda la pagina non è pronta (le anteprime aspettano) ma non sta caricando: niente rotella (#1127).
        loading: t.loading && !t._rinviata,
        canBack: t.canBack,
        canFwd: t.canFwd,
        muted: !!t.muted,
        bloccata: !!t.bloccata,
        // Il sito che Filo osserva in questa scheda (#2876): il segno sulla linguetta e la voce del tasto destro.
        osservata: t.osservata || null,
        osservabile: !globalThis.SN_OSSERVA.nonOsservabile({ url: t.url, incognito: !!this.incognito, interna: !!t.isInternal }),
        color: t.color || null,
        identityColor: t.identityColor || null,
        openedAt: t.openedAt || null,
        lastActiveAt: t.lastActiveAt || null,
        lastInteractionAt: t.lastInteractionAt || null,
        audible: !!t.audible,
        scrollPct: typeof t.scrollPct === 'number' ? t.scrollPct : 0,
        formDirty: !!t.formDirty,
        isInternal: t.isInternal,
        proxy: t.proxy ? { country: t.proxy.country, tier: t.proxy.tier } : null,
        // Banner dei cookie del sito, per il menu della scheda: null se Filo non li gestisce qui.
        cookies: this._cookieState(t),
        // «Resta connesso qui» (Privacy massima e Automatico): null se la voce non va mostrata.
        connesso: this._connessoState(t),
        // «Dimentica questo sito adesso» (#756.1): il sito, o null se la voce non va mostrata.
        dimentica: this._sitoDaDimenticare(t),
        // Cosa il sito della pagina ha avuto o si è visto negare (#586): il segno sulla scheda.
        permessi: Permessi.segniDi(t.view && t.view.webContents),
      })),
    };
  }

  _broadcast() {
    ContatoriFinestra.misura('schede', { incognito: this.incognito });
    this.anteprime.pota(new Set(this.tabs.map((t) => t.id)));
    this.codaRiapertura.pota(this.tabs);
    // La shell è il primary webContents della BrowserWindow.
    try {
      this.win.webContents.send('tabs:updated', this._snapshotPerBarra());
    } catch (_) { /* shell non ancora caricata */ }
    this.barra.aggiornaNav();
    this._annunciaVista();
    this._persistSession();
  }

  // Alla barra un'icona viaggia solo quando cambia: rispedirle tutte a ogni aggiornamento la bloccava con icone pesanti (#1083).
  // Chi la riceve riprende le altre dall'ultimo snapshot; quello chiesto con tabs:snapshot resta intero.
  _snapshotPerBarra() {
    const snap = this.snapshot();
    const prima = this._iconeInviate || new Map();
    this._iconeInviate = new Map();
    for (const t of snap.tabs) {
      this._iconeInviate.set(t.id, t.favicon);
      if (t.favicon && prima.get(t.id) === t.favicon) {
        delete t.favicon;
        t.faviconUguale = true;
      }
    }
    return snap;
  }

  // ─── persistenza sessione (riapri i tab alla riapertura di Filo) ──────────

  // `colors` è allineato indice-per-indice a `tabs`: fa ripartire la barra già tinta e dà i
  // dati al riordino cromatico. Un salvataggio vecchio senza `colors` regge.
  sessionState() {
    // Una scheda seguita da Filo (l'accesso a Google, #1123) è un passaggio: riaperta dopo un riavvio porterebbe a un
    // ritorno che non ascolta più. Quando Filo smette di seguirla diventa dell'utente e si salva.
    const kept = this.tabs
      .filter((t) => typeof t.url === 'string' && t.url && t.url !== 'about:blank' && !t._sorvegliante);
    const tabs = kept.map((t) => t.url);
    const colors = kept.map((t) => t.identityColor || null);
    // Dopo un riavvio la scheda è ancora quella aperta allora: l'Aiuto risponde a «quando l'ho aperta?» (#826).
    const aperte = kept.map((t) => t.openedAt || null);
    const pagine = kept.map((t) => t.paginaDal || null);
    // Una pagina ritrovata nella cronologia senza la sua ora resta senza ora anche dopo (#826.1).
    const ignote = kept.map((t) => (t.paginaIgnota ? true : null));
    // L'ultima volta che l'utente l'ha toccata: alla riapertura la pulizia vede l'inattività vera (#1618). Al minuto,
    // così i gesti non riscrivono la sessione a ogni aggiornamento della barra (#1089).
    const usate = kept.map((t) => (t.lastInteractionAt > 0 ? new Date(Math.floor(t.lastInteractionAt / 60_000) * 60_000).toISOString() : null));
    // Riaperta, la scheda resta quella di prima anche per il filo (#1561): le sue visite portano questo id.
    const ids = kept.map((t) => t.id);
    // Quando ha suonato l'ultima volta, al minuto come `usate`: dopo un riavvio «rimettimi la musica» la ritrova (#1397).
    const audio = kept.map((t) => (ultimoSuono(t) > 0 ? new Date(Math.floor(ultimoSuono(t) / 60_000) * 60_000).toISOString() : null));
    // Fin dove era arrivata la lettura: la pulizia alla riapertura distingue l'articolo a metà, e la pagina riparte da lì.
    // Lo 0 non si scrive: «scroll 0%» direbbe al riordino «letta in parte», e terrebbe la pagina mai cominciata.
    const letture = kept.map((t) => letturaValida(letturaNota(t)) || null);
    const visioni = kept.map((t) => letturaValida(visioneNota(t)) || null);
    // #2086 — il blocco sopravvive al riavvio.
    const bloccate = kept.map((t) => (t.bloccata ? true : null));
    // Il capitolo di un indice torna con la cartella dell'indice (#1905.11).
    const basi = kept.map((t) => FileDelComputer.baseDi(t._fileConcesso, t.url));
    // Indietro e Avanti tornano dopo un riavvio (#2886.3).
    const storie = kept.map((t) => this._storiaDaConservare(t));
    let activeIndex = kept.findIndex((t) => t.id === this.activeId);
    if (activeIndex < 0) activeIndex = 0;
    return { tabs, colors, aperte, pagine, ignote, usate, ids, audio, letture, visioni, bloccate, ...(basi.some(Boolean) ? { basi } : {}),
      ...(storie.some(Boolean) ? { storie } : {}), activeIndex };
  }

  _sessionKey() {
    return globalThis.SN_CONST?.STORAGE_KEYS?.OPEN_TABS || 'sn_open_tabs';
  }

  // Salvataggio con debounce: _broadcast scatta spesso (load, titolo, favicon), e titolo, icona e
  // caricamento non cambiano la sessione: se è uguale a quella scritta non si riscrive (#1089).
  _persistSession() {
    if (!this._sessioneScrivibile()) return;
    clearTimeout(this._sessionTimer);
    this._sessionTimer = null;
    if (JSON.stringify(this.sessionState()) === sessioneScritta) return;
    this._sessionTimer = setTimeout(() => {
      this._sessionTimer = null;
      if (this._sessioneScrivibile()) this._scriviSessione(this.sessionState());
    }, 400);
  }

  // Non scrive la sessione l'incognito, né chi non ha ancora riaperto quella salvata, né una finestra chiusa: le sue
  // schede si smontano una alla volta e la riscriverebbero a metà sopra quella buona (#2191).
  _sessioneScrivibile() {
    return !this.incognito && !this._restoring && !this._sessioneDaLeggere && !this._sessioneChiusa;
  }

  _scriviSessione(stato) {
    const testo = JSON.stringify(stato);
    if (testo === sessioneScritta) return;
    sessioneScritta = testo;
    try {
      Promise.resolve(globalThis.SN_STORAGE?.setRaw?.(this._sessionKey(), stato))
        .catch(() => { if (sessioneScritta === testo) sessioneScritta = null; });
    } catch (_) { sessioneScritta = null; }
  }

  // La finestra se ne va: la sessione è quella di adesso, scritta subito (il debounce la perderebbe), e da qui non
  // cambia più. Idempotente: la chiama la chiusura accettata e, di riserva, `closed`.
  chiudiSessione() {
    if (this._sessioneChiusa) return;
    clearTimeout(this._sessionTimer);
    this._sessionTimer = null;
    this._statoAllaChiusura = this._sessioneScrivibile() ? this.sessionState() : null;
    this._sessioneChiusa = true;
    if (this._statoAllaChiusura) this._scriviSessione(this._statoAllaChiusura);
  }

  // Quello che l'uscita scrive per questa finestra, o null se non deve scrivere niente.
  statoPerLUscita() {
    if (this._sessioneChiusa) return this._statoAllaChiusura;
    return this._sessioneScrivibile() ? this.sessionState() : null;
  }

  // Ritorna false se non c'era niente da ripristinare: allora il chiamante apre
  // una scheda vuota.
  async restoreSession() {
    if (this.incognito) return false; // incognito: nessuna sessione da ripristinare
    await this._preferenzaAnteprime;
    const t0 = Date.now();
    const contatori = globalThis.SN_CONTATORI_MAIN;
    let letturaFallita = false;
    let urls = [];
    let colors = [];
    const aperte = [];
    const pagine = [];
    const usate = [];
    const audio = [];
    const ids = [];
    const letture = [];
    const visioni = [];
    const bloccate = [];
    const ignote = [];
    const basi = [];
    const storie = [];
    let activeIndex = 0;
    try {
      const saved = await globalThis.SN_STORAGE?.getRaw?.(this._sessionKey(), null);
      if (saved && Array.isArray(saved.tabs)) {
        // url e colori si filtrano INSIEME, o `colors[i]` finisce sulla scheda
        // sbagliata.
        const savedColors = Array.isArray(saved.colors) ? saved.colors : [];
        const savedAperte = Array.isArray(saved.aperte) ? saved.aperte : [];
        const savedPagine = Array.isArray(saved.pagine) ? saved.pagine : [];
        const savedUsate = Array.isArray(saved.usate) ? saved.usate : [];
        const savedAudio = Array.isArray(saved.audio) ? saved.audio : [];
        const savedIds = Array.isArray(saved.ids) ? saved.ids : [];
        const savedLetture = Array.isArray(saved.letture) ? saved.letture : [];
        const savedVisioni = Array.isArray(saved.visioni) ? saved.visioni : [];
        const savedBloccate = Array.isArray(saved.bloccate) ? saved.bloccate : [];
        const savedIgnote = Array.isArray(saved.ignote) ? saved.ignote : [];
        const savedBasi = Array.isArray(saved.basi) ? saved.basi : [];
        const savedStorie = Array.isArray(saved.storie) ? saved.storie : [];
        saved.tabs.forEach((u, i) => {
          if (typeof u === 'string' && u) {
            urls.push(u);
            colors.push(savedColors[i] || null);
            aperte.push(aperturaValida(savedAperte[i]));
            pagine.push(aperturaValida(savedPagine[i]));
            usate.push(aperturaValida(savedUsate[i]));
            audio.push(aperturaValida(savedAudio[i]));
            ids.push(idRimettibile(savedIds[i]));
            letture.push(letturaValida(savedLetture[i]) || null);
            visioni.push(letturaValida(savedVisioni[i]) || null);
            bloccate.push(savedBloccate[i] === true);
            ignote.push(savedIgnote[i] === true);
            basi.push(typeof savedBasi[i] === 'string' && /^file:/i.test(savedBasi[i]) ? savedBasi[i] : null);
            storie.push(Storia.perConservare(savedStorie[i]));
          }
        });
        if (Number.isInteger(saved.activeIndex)) activeIndex = saved.activeIndex;
      }
    } catch (_) { letturaFallita = true; }
    this._sessioneDaLeggere = false;
    // L'esito della riapertura e i suoi tempi vanno ai contatori anonimi (#1466).
    if (!urls.length) {
      try { contatori?.sessione({ esito: letturaFallita ? 'lettura_fallita' : 'niente' }); } catch (_) {}
      return false;
    }

    this._restoring = true;
    this._riapertaAlle = Date.now();
    const nate = [];
    let target = null;
    try {
      // #145 — suppressAutoplay: i media delle tab ripristinate restano in pausa
      // al boot (niente più video YouTube che ripartono tutti insieme).
      // #1127 — nascono tutte senza caricarsi: la coda carica prima quella in vista, poi le vicine.
      const perIndice = urls.map((url, i) => {
        // Una scheda su un sito della lista torna sulla pagina «Sito bloccato»:
        // non sparisce dalla sessione e il sito non si riapre da solo (#590).
        // Un file del computer nella sessione salvata l'aveva aperto l'utente: torna com'era. Nessuno l'ha chiesta adesso.
        const id = this.openTab(url, { activate: false, suppressAutoplay: true, bloccoInPagina: true, rinvia: true, origine: { tipo: 'filo', gesto: false }, idRimessa: ids[i], fileDelComputer: true, fileBase: basi[i], restoreScrollPct: letture[i] });
        const nata = id ? this.tabs.find((t) => t.id === id) : null;
        if (!nata) return null;
        if (storie[i]) nata.storia = storie[i];
        Strade.misura('pagina', url, 'sessione_ripristinata', { incognito: this.incognito });
        this.visite.giaVista(nata.view.webContents, url);
        // §1.2/§1.3 — ripristina subito il colore identità salvato: la barra
        // riparte già tinta e il riordino cromatico alla riapertura ha i dati
        // pronti senza attendere il ricalcolo dei content script. Seeda anche la
        // cache per host, così una did-navigate sullo stesso dominio lo conserva.
        if (colors[i]) this.setTabIdentityColor(id, colors[i]);
        if (aperte[i]) nata.openedAt = aperte[i];
        if (usate[i]) nata.lastInteractionAt = Date.parse(usate[i]);
        if (audio[i]) nata.audioAt = Date.parse(audio[i]);
        // Lo scroll che la pagina ricaricata manda prima di tornare al punto non è la lettura: vale quella salvata.
        nata._scrollIgnoto = true;
        nata._letturaSalvata = letture[i];
        nata._mediaSalvata = visioni[i];
        nata._dallaSessione = true;
        nata._arrivo = Arrivo.nuovo(url, { dal: pagine[i] || null, ignota: ignote[i] });
        nata.paginaDal = nata._arrivo.dal;
        nata.paginaIgnota = nata._arrivo.ignota;
        nata.bloccata = bloccate[i];
        nate.push(nata);
        return nata;
      });
      const i = activeIndex >= 0 && activeIndex < perIndice.length ? activeIndex : perIndice.length - 1;
      target = perIndice[i] || nate[nate.length - 1] || null;
      this.codaRiapertura.accoda(perVicinanza(nate, target));
      if (target) this.activate(target.id);
      this.codaRiapertura.avanti();
    } finally {
      this._restoring = false;
    }
    if (!nate.length) {
      try { contatori?.sessione({ esito: 'niente' }); } catch (_) {}
      return false;
    }
    ContatoriFinestra.misura('sessione', this, nate);
    try {
      const misura = contatori?.sessione({ esito: 'ripristinata', schede: nate.length, t0 });
      if (misura) {
        if (target) target._sessioneVista = misura.vista;
        this.codaRiapertura.finita().then(() => misura.coda(), () => misura.coda());
      }
    } catch (_) {}
    this._persistSession();
    // §2.1 decisione utente: a ogni riapertura Filo riordina/archivia le tab, a pagine
    // caricate (forniscono l'estratto all'LLM). No-op se la pref è disattivata o manca la chiave.
    this._maybeTriageOnReopen();
    return true;
  }

  async _maybeTriageOnReopen() {
    try {
      const s = await this._readSettings();
      const aa = s && s.autoArchive;
      if (!aa || !aa.enabled || !aa.onClose) return;
      // Il riordino legge il contenuto delle pagine: parte quando la coda della riapertura le ha caricate tutte.
      await this.codaRiapertura.finita();
      await Promise.all([new Promise((r) => setTimeout(r, TRIAGE_DOPO_CODA_MS)), this._coloriPronti()]);
      if (!this.win || this.win.isDestroyed()) return;
      await this.runAutoTriage({ trigger: 'reopen' });
    } catch (e) {
      console.warn('[Filo] riordino delle schede alla riapertura:', e?.message || e);
    }
  }
}

// Installa i blocchi estratti come metodi di TabManager (mixin). Le definizioni
// vivono in moduli separati per leggibilità; qui li agganciamo al prototype così
// `this._sbMostra(...)`, `this._geoTextCheck(...)`, ecc. restano metodi
// d'istanza identici a prima del refactor.
installSafebrowse(TabManager);
installCategorie(TabManager);
installGeoBlock(TabManager);
installCookies(TabManager);
installRestaConnesso(TabManager);

// Il sito ha ricevuto il testo dell'utente quando una richiesta che lo porta ha risposta senza errore
// (#824); lo si dice ai frame di quel sito. Un altro sito (le registrazioni delle sessioni) non conta.
const RICHIESTE_CON_TESTO = new Set(['xhr', 'ping', 'mainFrame', 'subFrame', 'other']);
// La richiesta del service worker del sito non ha scheda: vale per le schede di quel sito, e
// ciascuna ci cerca solo il suo testo.
function schedeConTestoDi(d) {
  const out = [];
  const sitoPagina = d.webContentsId ? '' : Cookies.registrableOf(d.referrer || '');
  if (!d.webContentsId && !sitoPagina) return out;
  for (const w of BrowserWindow.getAllWindows()) {
    const schede = (w._filoTabs && w._filoTabs.tabs) || [];
    for (const t of schede) {
      try {
        if (!d.webContentsId) { if (t.formDirty && Cookies.registrableOf(t.url) === sitoPagina) out.push({ tab: t, w }); continue; }
        if (t.view.webContents.id !== d.webContentsId) continue;
        if (t.formDirty) out.push({ tab: t, w });
        // Il modulo che apre il risultato in una scheda nuova: la sua prima pagina risponde a quella di partenza (#824.6).
        const da = d.resourceType === 'mainFrame' && t._apertaDa;
        const partenza = da && !/^https?:/i.test(t.view.webContents.getURL() || '') ? schede.find((x) => x.id === da) : null;
        if (partenza && partenza.formDirty) out.push({ tab: partenza, w, apertura: true });
      } catch (_) {}
    }
  }
  return out;
}
const inViaggio = new Map();
const chiaveRichiesta = (d) => `${d.webContentsId || 'sw'}:${d.id}`;
Cookies.osservaRichieste((d) => {
  if (!d || !RICHIESTE_CON_TESTO.has(d.resourceType)) return;
  const sito = Cookies.registrableOf(d.url);
  if (!sito) return;
  let da = '';
  try { da = (d.frame && d.frame.url) || ''; } catch (_) {}
  const schede = schedeConTestoDi(d).filter((s) => Cookies.registrableOf(s.apertura ? s.tab.url : (da || d.referrer || s.tab.url)) === sito);
  if (!schede.length) return;
  if (inViaggio.size >= 200) inViaggio.delete(inViaggio.keys().next().value);
  inViaggio.set(chiaveRichiesta(d), { schede, sito, url: d.url, corpo: corpoDa(d.uploadData) });
}, (d, riuscita) => {
  const k = d ? chiaveRichiesta(d) : '';
  const r = inViaggio.get(k);
  if (!r) return;
  inViaggio.delete(k);
  if (riuscita && d.statusCode >= 200 && d.statusCode < 400) for (const s of r.schede) accodaRicevuta({ ...s, sito: r.sito, url: r.url, corpo: r.corpo });
  // Respinta: il testo che la pagina ha già tolto dalla casella torna da proteggere (#1808). Le pagine e i riquadri
  // li segue già la navigazione; una richiesta annullata dalla pagina non è un no del sito.
  else if (d.resourceType !== 'mainFrame' && d.resourceType !== 'subFrame' && d.error !== 'net::ERR_ABORTED') for (const s of r.schede) accodaRicevuta({ ...s, sito: r.sito, url: r.url, corpo: r.corpo, respinto: true });
});
// Una richiesta alla volta, cedendo il passo fra l'una e l'altra: una pagina che ne manda tante
// non ferma Filo. Oltre la coda si lasciano andare, e nel dubbio la scheda resta protetta.
const ricevute = [];
let leggendo = false;
function accodaRicevuta(r) {
  if (ricevute.length >= 8) return;
  ricevute.push(r);
  if (!leggendo) { leggendo = true; setImmediate(leggiRicevuta); }
}
function leggiRicevuta() {
  const r = ricevute.shift();
  if (!r) { leggendo = false; return; }
  try {
    const testo = testoDellaRichiesta(r);
    const type = globalThis.SN_MSG?.MSG?.FORM_SENT || 'form_sent';
    const inVista = !!(r.w._filoTabs && r.w._filoTabs.activeId === r.tab.id);
    if (testo) spingiAllaScheda(r.tab.view.webContents, { type, testo, respinto: r.respinto === true }, { inVista, soloFrame: (url) => Cookies.registrableOf(url) === r.sito });
  } catch (_) {}
  setImmediate(leggiRicevuta);
}

function nodoDi(pid, rid) {
  try { const f = webFrameMain.fromId(pid, rid); return f ? f.frameTreeNodeId : null; } catch (_) { return null; }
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

// La regola sta in src/main/tabs/arrivoPagina.js: qui si applica alla scheda.
function segnaPagina(tab, url, modo = {}) {
  tab._arrivo = Arrivo.naviga(tab._arrivo, { url, adesso: Date.now(), ...modo });
  tab.paginaDal = tab._arrivo.dal;
  tab.paginaIgnota = tab._arrivo.ignota;
}

// Una pulizia senza giudizio che Filo sa spiegare da sé: la frase va all'utente così com'è, il codice dice dove si rimedia.
// Preme play nella pagina (#1397). Il clic finto sulla finestra libera il blocco dell'autoplay delle schede riaperte
// (#145, page-preload.js): lì play() verrebbe rimesso in pausa subito.
const PREMI_PLAY_JS = `(async () => {
  try { window.dispatchEvent(new Event('pointerdown')); } catch (_) {}
  const media = Array.from(document.querySelectorAll('video, audio')).filter((m) => m.currentSrc || m.src);
  if (!media.length) return 'nessuno';
  if (media.some((m) => !m.paused && !m.ended)) return 'suona';
  const m = media.find((x) => x.currentTime > 0 && !x.ended) || media[0];
  try { await m.play(); return m.paused ? 'bloccato' : 'suona'; } catch (_) { return 'bloccato'; }
})()`;

const PREMI_PAUSA_JS = `(() => {
  let n = 0;
  for (const m of document.querySelectorAll('video, audio')) {
    if (!m.paused && !m.ended) { try { m.pause(); n += 1; } catch (_) {} }
  }
  return n;
})()`;

// Senza il gesto dell'utente (#737.1): play() non ne ha bisogno, l'autoplay delle schede è libero.
async function premiPlay(wc) {
  if (!wc || wc.isDestroyed()) return 'nessuno';
  let riquadri = [];
  try { riquadri = wc.mainFrame ? wc.mainFrame.framesInSubtree : []; } catch (_) {}
  let esito = 'nessuno';
  for (const f of riquadri) {
    if (!riquadroArrivato(f)) continue;
    let r = 'nessuno';
    try { r = await f.executeJavaScript(PREMI_PLAY_JS, false); } catch (_) {}
    if (r === 'suona') return r;
    if (r === 'bloccato') esito = r;
  }
  return esito;
}

// Perché il giudizio sulle schede non è arrivato, detto all'utente, e la pagina dove si rimedia.
function percheGiudizioMancato(errore) {
  let perche = '';
  let pagina = null;
  try {
    const CE = globalThis.SN_CHAT_ERRORS;
    perche = String((errore && errore.userMessage) || (errore && CE ? CE.sentence(errore) : '') || '');
    pagina = errore && CE ? CE.rimedioPagina(errore) : null;
  } catch (_) {}
  return { perche, pagina };
}

function erroreDiPulizia(frase, code = '') {
  const e = new Error(frase);
  e.userMessage = frase;
  if (code) e.code = code;
  return e;
}

// Il testo della pagina per il giudizio, o '' se la pagina non risponde entro il tetto.
function leggiEstratto(tab) {
  let tetto = null;
  const lettura = Promise.resolve()
    .then(() => TestoPagina.leggi(tab.view.webContents, 800))
    .then((r) => (r && r.testo) || '', () => '');
  const scaduto = new Promise((r) => { tetto = setTimeout(() => r(''), ESTRATTO_TETTO_MS); });
  return Promise.race([lettura, scaduto]).finally(() => clearTimeout(tetto));
}

// L'apertura salvata nella sessione, se è una data vera e non nel futuro; sennò la scheda riparte da adesso.
// L'id salvato di una scheda torna solo se ha la forma di quelli che Filo dà, e nessuna scheda aperta lo porta.
const ID_SCHEDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function idRimettibile(v) {
  return typeof v === 'string' && ID_SCHEDA.test(v) ? v : null;
}
function idInUso(id) {
  for (const w of BrowserWindow.getAllWindows()) {
    const tm = w && !w.isDestroyed?.() && w._filoTabs;
    if (tm && Array.isArray(tm.tabs) && tm.tabs.some((t) => t.id === id)) return true;
  }
  return false;
}

function aperturaValida(v) {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) && t > 0 && t <= Date.now() + 60_000 ? new Date(t).toISOString() : null;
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

// Le schede che il riordino tiene insieme: lo stesso sito, o la stessa pagina di Filo (la home, le Preferenze).
function chiaveColore(url) {
  const host = hostOf(url);
  if (host) return host;
  try {
    const u = new URL(url);
    return u.protocol === 'filo:' && u.host ? `filo://${u.host}` : null;
  } catch (_) { return null; }
}

function canGoBack(wc) {
  if (wc.navigationHistory?.canGoBack) return wc.navigationHistory.canGoBack();
  if (typeof wc.canGoBack === 'function') return wc.canGoBack();
  return false;
}

function canGoFwd(wc) {
  if (wc.navigationHistory?.canGoForward) return wc.navigationHistory.canGoForward();
  if (typeof wc.canGoForward === 'function') return wc.canGoForward();
  return false;
}

// Dal codice errore di Chromium allo stato del motore (CERT_BAD in
// services/safebrowse/engine.js).
function mapCertError(error) {
  const e = String(error || '');
  if (/ERR_CERT_DATE_INVALID/.test(e)) return 'expired';
  if (/ERR_CERT_COMMON_NAME_INVALID/.test(e)) return 'mismatch';
  if (/ERR_CERT_REVOKED/.test(e)) return 'revoked';
  return 'untrusted';
}

// #398 — normalizeUrl e isLocalHost stanno in src/shared/urlNav.js: la stessa
// logica serve al campo "nuova scheda" della dashboard, e una sola ne esiste.

module.exports = { TabManager, normalizeUrl, isWebUnsafeNav };
