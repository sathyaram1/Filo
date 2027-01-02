// I pezzi comuni ai moduli nati da handlers.js: finestre e schede del mittente, lo schermo, i contatori d'uso.
// Libreria nata da handlers.js: niente registrazioni di messaggi qui.

const { BrowserWindow } = require('electron');

const SchedeAperte = require('./schedeAperte');
const Schermo = require('./schermo').crea();
// Più chiamate che per chi usa Filo sono una richiesta sola (un messaggio coi suoi giri di strumenti, una dettatura
// coi suoi ripieghi) contano un uso, con l'attesa da quando è partita la richiesta (#969).
function unUsoContato(action, fn) {
  const C = globalThis.SN_CONTATORI_MAIN;
  return C && typeof C.unUso === 'function' ? C.unUso(action, fn) : fn();
}
// Gli altri conti (#1461): un contatore rotto o non ancora creato non ferma niente.
function contaSe(metodo, ...args) {
  try {
    const C = globalThis.SN_CONTATORI_MAIN;
    return C && typeof C[metodo] === 'function' ? C[metodo](...args) : undefined;
  } catch (_) { return undefined; }
}

// NON usare getAllWindows()[0]: le finestre figlie (tooltip, menu) si mettono in testa,
// e dopo il primo hover [0] è il tooltip, senza _filoTabs: /newtab smette di funzionare.
function filoWin() {
  const wins = BrowserWindow.getAllWindows();
  return wins.find((w) => w._filoTabs) || wins[0] || null;
}

// La finestra del tab MITTENTE: in incognito i comandi devono agire lì, e i link restare
// effimeri, invece di dirottare sulla principale. filoWin() solo senza mittente (src/main/mittente.js).
function winOf(sender) {
  return sender ? require('../mittente').finestraPerMittente(sender) : filoWin();
}

// Il lavoro di una home chiusa lo prende quella che l'utente guarda, non una dietro o la riserva della scheda nuova (#4313).
function davanti(sender) {
  const tabs = winOf(sender)?._filoTabs;
  return !!sender && !sender.riserva && (!tabs || !sender.tab?.id || tabs.inVista(sender.tab.id));
}

// Le schede web in cui LEGGI_PAGINA cerca la pagina prima di scaricarla: prima la finestra di chi chiede, poi le
// altre dello stesso tipo. Una finestra in incognito non presta le sue schede a una normale, e viceversa.
function schedeLeggibili(sender) {
  const prima = winOf(sender);
  const incognito = !!(prima && prima._filoTabs && prima._filoTabs.incognito);
  let finestre = [];
  try { finestre = BrowserWindow.getAllWindows(); } catch (_) {}
  const out = [];
  for (const w of [prima, ...finestre.filter((x) => x !== prima)]) {
    const tm = w && !(w.isDestroyed && w.isDestroyed()) && w._filoTabs;
    if (!tm || !!tm.incognito !== incognito) continue;
    for (const t of tm.tabs || []) {
      const wc = t && t.view && t.view.webContents;
      // Dov'è adesso, non l'indirizzo chiesto: un rimando può averla portata sulla pagina di accesso di Google (#534).
      let qui = '';
      try { qui = wc.getURL(); } catch (_) {}
      if (SchedeAperte.vietata(qui)) continue;
      if (wc && /^https?:/i.test(String(t.url || ''))) out.push({ wc, url: t.url });
      else if (wc && schedaDiFile(t)) out.push({ wc, url: t.url, file: true });
    }
  }
  return out;
}

// Di quale finestra e scheda è una pagina trovata da `schedeLeggibili`: chi agisce e chi mostra la cercano così.
function schedaDelWc(wc) {
  let finestre = [];
  try { finestre = BrowserWindow.getAllWindows(); } catch (_) {}
  for (const w of finestre) {
    const tm = !w.isDestroyed() && w._filoTabs;
    const tab = tm && (tm.tabs || []).find((t) => t && t.view && t.view.webContents === wc);
    if (tab) return { tm, tab, win: w };
  }
  return null;
}

// Una scheda che mostra un file del computer nella sua sessione (#1905.3): per «questa pagina» vale come un sito.
function schedaDiFile(t) {
  return Boolean(t && /^file:/i.test(String(t.url || '')) && FileDelComputer().inSessioneDiFile(t.view && t.view.webContents));
}
const FileDelComputer = () => require('./fileDelComputer');

// La chat vive nella dashboard, che è interna e non instradabile: «questa tab» è la scheda
// web attiva, e se l'attiva è interna si ripiega sull'ultima web che l'utente guardava. Una pagina del computer conta
// come una web: chi agisce solo sul web lo controlla da sé (`schedaDiFile`), invece di ripiegare su un'altra scheda.
function targetWebTab(sender) {
  const win = winOf(sender);
  const tm = win && win._filoTabs;
  if (!tm) return { win: null, tm: null, tab: null };
  const isWeb = (t) => t && !t.isInternal && (/^https?:\/\//i.test(t.url || '') || schedaDiFile(t));
  const active = tm.tabs.find((t) => t.id === tm.activeId);
  if (isWeb(active)) return { win, tm, tab: active };
  const recent = tm.tabs.filter(isWeb).sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
  return { win, tm, tab: recent[0] || null };
}

// #1279.1 — «fammi rivedere il banner qui» / «torna a rifiutarli qui» in chat: per il sito della scheda davanti si fa
// quello che fa la voce del menu della scheda (via la risposta salvata, pagina ricaricata). Altri siti: solo l'elenco.
async function bannerDellaScheda(elenco, sender) {
  if (!elenco || elenco.percorso !== 'security.cookies.bannerSites' || elenco.voci.length !== 1) return false;
  if (elenco.op !== 'aggiungi' && elenco.op !== 'togli') return false;
  const { tm, tab } = targetWebTab(sender);
  if (!tm || !tab || !require('../../shared/stessoSito').voceSalvata(tab.url, elenco.voci)) return false;
  const r = await tm.setCookieBanners(tab.id, elenco.op === 'aggiungi');
  return !!(r && r.ok);
}

const { nomeDellaScheda } = require('./nomeDellaScheda');

// Risincronizza la cache delle regole proxy in TUTTE le finestre dopo un
// cambio (la scrittura su storage è condivisa, le cache in-memory no).
function refreshProxyRulesAllWindows() {
  try {
    for (const win of BrowserWindow.getAllWindows()) {
      if (win._filoTabs && typeof win._filoTabs.loadProxyRules === 'function') {
        win._filoTabs.loadProxyRules().catch(() => {});
      }
    }
  } catch (_) {}
}

// Una home nuova nella finestra di chi chiede, coi parametri dati (?evento=…): una pagina di Filo, non un'uscita.
function apriHome(sender, parametri) {
  const win = winOf(sender);
  if (!win || !win._filoTabs) return false;
  win._filoTabs.openTab(`filo://newtab/?${new URLSearchParams(parametri)}`);
  return true;
}

module.exports = {
  Schermo,
  unUsoContato,
  contaSe,
  filoWin,
  winOf,
  davanti,
  schedeLeggibili,
  schedaDelWc,
  targetWebTab,
  schedaDiFile,
  bannerDellaScheda,
  nomeDellaScheda,
  refreshProxyRulesAllWindows,
  apriHome,
};
