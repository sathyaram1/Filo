// Instradamento IPC: da shell, pagine interne e content script agli handler dei
// servizi. Qui non c'è logica di dominio, solo smistamento e confini (chi può
// chiedere cosa, in quale finestra, con quale storage).

const elettrone = require('electron');
const { BrowserWindow, app } = elettrone;
const path = require('node:path');
const { handleMessage, handleStream, broadcastToTabs, decisioneComandoAMano, contaSe } = require('./services/handlers');
const { showPopupMenu } = require('./popup-menu');
const MenuDiRiserva = require('./menuDiRiserva');
const { showTooltip, hideTooltip } = require('./popup-tooltip');
const CartaAnteprima = require('./popup-anteprima');
const { createSession, defaultCwd, commandExists } = require('./services/shell');
const { resolveShell } = require('./services/terminal');
const { virgoletteIncollando, propostaVirgolette } = require('./services/shellVirgolette');
const SegretiLetti = require('./services/segretiLetti');
const RilascioNellaChat = require('./rilascioNellaChat');
const LinkSuScheda = require('./linkSuScheda');
const SchedaTrascinata = require('./schedaTrascinata');
// Quanto dell'output di un comando lanciato a mano passa dal registro dei segreti letti: quanto una pagina.
const MAX_STAMPATO = 8000000;
const { statoHost } = require('./services/hostResolve');
const DiskStorage = require('./shim/storage');
const { chiediConferma, ritiraConferma } = require('./confermeSopraPagina');
const AzioniContate = require('./services/azioniContate');
const Strade = require('./services/contatoriStrade');
const GestiFila = require('./tabs/gestiFila');
const ComandiFinestra = require('./services/comandiFinestra');
const VociMenuUsate = require('./services/vociMenuUsate');
const { CANALI_WEB, richiestaAIDaUnSito } = require('./services/impostazioniPerOrigine');
const { daFilo, origineDi, daUnSito } = require('./services/handlers/origine');

const inFlightStreams = new Map(); // requestId → AbortController
// Una shell PERSISTENTE per scheda, chiavata sull'id del WebContents che la
// possiede: i comandi successivi della stessa scheda riusano lo stesso
// processo (variabili, $env, cwd persistono). Muore alla chiusura della scheda.
const shellSessions = new Map(); // webContents.id → sessione shell persistente
const comandiInCorso = new Map(); // `${webContents.id}:${execId}` → { chi, voce, chiudi }: il comando e la sua carta nella home (#870)
const comandiDaConfermare = new Map(); // gettone → { chi, comando, scade }: il sì della persona a un comando scritto a mano (#892.1)
const CONFERMA_COMANDO_MS = 10 * 60 * 1000;

// Finestra e ambito di chi parla: src/main/mittente.js.
const Mittente = require('./mittente');
const senderInfo = (event) => Mittente.senderInfo(event);
const finestraDellaBarra = (wc) => Mittente.finestraDellaBarra(wc);
const ambitoIncognitoDi = (info) => Mittente.ambitoIncognitoDi(info);

// La pagina che ha chiesto, come la nomina il registro dei cambi (src/shared/cambi.js, DOVE).
function provenienzaDi(info) {
  if (info && info.isShell) return { via: 'interfaccia', dove: 'shell' };
  let u = null;
  try { u = new URL(String((info && info.url) || '')); } catch (_) { u = null; }
  if (u && u.protocol === 'filo:' && info.interna !== false) {
    const dove = u.hostname === 'options' && /altro/.test(u.pathname) ? 'altro' : u.hostname;
    return { via: 'interfaccia', dove };
  }
  return { via: 'pagina' };
}

// Chi parla su ogni canale (#589.1, #1527): quelli di CANALI_WEB anche le pagine web, e guardano da sé il frame che
// chiede; quelli di CANALI_DELLA_BARRA solo la barra della sua finestra; tutti gli altri la barra e le pagine di Filo.
// In questo file `ipcMain` è quello di Electron col cancello davanti. Sentinella: tests/unit/domandeDaiSiti.test.mjs.
const CANALI_DELLA_BARRA = Object.freeze(new Set([
  'tabs:open', 'tabs:close', 'tabs:activate', 'tabs:navigate', 'tabs:move', 'tabs:reserve-top', 'tabs:set-chrome-compact',
  'tabs:back', 'tabs:forward', 'tabs:reload', 'tabs:set-muted', 'tabs:ascolto', 'tabs:duplicate', 'tabs:blocca', 'tabs:riapri-chiusa',
  'tabs:ci-sono-chiuse', 'tabs:scrivi-indirizzo', 'tabs:help', 'tabs:set-active-visible', 'tabs:snapshot',
  'tabs:permesso-risposta', 'tabs:permessi', 'tabs:permessi-dimentica', 'tabs:open-blocked-popup', 'tabs:set-proxy',
  'tabs:clear-proxy', 'tabs:resta-connesso', 'tabs:dimentica-sito', 'tabs:cookie-banners', 'tabs:proxy-status',
  'shell:popup-menu', 'shell:tooltip-show', 'shell:tooltip-hide', 'shell:puntatore', 'shell:feedback-draw-state',
  'shell:rilascio-nella-chat', 'shell:link-su-scheda', 'shell:scheda-fuori', 'shell:rettangoli-schede',
  'avvisi:stato', 'avvisi:davanti', 'avvisi:sistema', 'barra:dalla-shell', 'barra:commuta', 'barra:chiudi',
  'barra:menu-maniglia', 'anteprima:mostra', 'anteprima:prepara', 'anteprima:nascondi',
  'window:minimize', 'window:toggle-maximize', 'window:close', 'window:open-incognito', 'window:open-normal', 'window:quit',
]));
const RIFIUTO = Object.freeze({ ok: false, code: 'forbidden', error: 'forbidden' });
function passaDa(canale, event) {
  if (CANALI_WEB.has(canale)) return true;
  if (CANALI_DELLA_BARRA.has(canale)) return Boolean(finestraDellaBarra(event.sender));
  const info = senderInfo(event);
  return daFilo(origineDi(info), info);
}
const ipcMain = {
  handle: (canale, fn) => elettrone.ipcMain.handle(canale, (event, ...args) => (passaDa(canale, event) ? fn(event, ...args) : RIFIUTO)),
  on: (canale, fn) => elettrone.ipcMain.on(canale, (event, ...args) => {
    if (passaDa(canale, event)) return fn(event, ...args);
    try { event.returnValue = null; } catch (_) {}
    return undefined;
  }),
};

// L'indirizzo del frame che chiede, come lo vede il main: quello che il messaggio dichiara vale solo senza frame (#1527).
function indirizzoDelFrame(event, dichiarato) {
  try { if (event && event.senderFrame && event.senderFrame.url) return String(event.senderFrame.url); } catch (_) {}
  return String(dichiarato || '');
}

// Le risposte che una pagina aspetta prima dei suoi script: finché non arrivano la pagina è ferma. Il frame
// principale le chiede tutte in una chiamata sola (`filo:avvio-pagina`, #1093); i canali singoli restano per chi ne
// chiede una dopo. Quanto ci mette ognuna lo contano i contatori anonimi (#1466), per i canali che elencano; da una
// finestra incognito no.
// `canale`: il tipo dell'evento con cui un riquadro chiede la guardia di chi lo contiene, segreto per la sessione.
// `sonda`: nelle prove la guardia si lascia riconoscere (preload/fingerprint-guard.js), fuori mai.
const CANALE_FP = 'x' + require('crypto').randomBytes(16).toString('hex');
const SONDA_FP = !!require('./variabiliDiProva').variabileDiProva('FILO_USER_DATA');
// `esenti`: nel sito del documento alcune pagine sono esenti, e la guardia non prepara da fuori chi non ha il preload.
const conCanale = (cfg, href) => (cfg && cfg.level > 0
  ? { ...cfg, canale: CANALE_FP, sonda: SONDA_FP, esenti: require('./services/fingerprint').esentiNelSito(href) } : cfg);

// La pagina in cima alla scheda di chi chiede: le eccezioni per sito (#1276.1) valgono per lei, riquadri compresi.
function paginaInCima(event, ripiego) {
  try { return (event && event.sender && event.sender.getURL()) || String(ripiego || ''); } catch (_) { return String(ripiego || ''); }
}

// Per un riquadro che vale come la pagina (`comeLaPagina`), l'indirizzo della pagina: le scelte sui permessi sono sue. ''
// per il frame principale, null per gli altri riquadri.
function sitoDelRiquadro(event) {
  const fr = event && event.senderFrame;
  if (!fr || !fr.parent) return '';
  try {
    return require('./services/permessiPagine').comeLaPagina(event.sender, fr.origin) ? event.sender.getURL() : null;
  } catch (_) { return null; }
}

const RISPOSTE_DI_AVVIO = {
  // { level, seed }: il master secret NON attraversa mai qui.
  // Per un riquadro conta la catena dei frame vista dal main, non l'indirizzo che il riquadro dichiara (#798).
  'fp-config': (event, href, opts) => {
    try {
      const F = require('./services/fingerprint');
      const ambito = ambitoIncognitoDi(senderInfo(event));
      const fr = event.senderFrame;
      if (fr ? !fr.parent : !(opts && opts.riquadro)) return conCanale(F.configForHref(href, ambito), href);
      const catena = [];
      for (let f = fr; f; f = f.parent) catena.push(String(f.url || ''));
      const web = catena.find((u) => /^https?:/i.test(u)) || '';
      return catena.length > 1 ? conCanale(F.configForFrames(catena, ambito), web) : { level: 0, seed: 0 };
    } catch (_) {
      return { level: 0, seed: 0 };
    }
  },
  // #754 — la risposta al banner dei cookie da togliere dalla memoria della pagina, se il sito ha cambiato elenco.
  'cookie-wipe': (event, href) => {
    let out = null;
    try {
      const wc = event.sender;
      const top = event.senderFrame && wc.mainFrame && event.senderFrame.frameTreeNodeId === wc.mainFrame.frameTreeNodeId;
      const { tm } = (top && require('./schedaDellaPagina').trova(wc)) || {};
      if (tm) {
        out = tm.takeCookieWipe(String(href || ''));
        // La memoria della pagina che «Resta connesso» ha portato nel jar nuovo (tabs/tabRestaConnesso.js).
        const semina = tm.takeSemina(wc, String(href || ''));
        if (semina) out = { ...(out || {}), semina: semina.locale, seminaSessione: semina.sessione, seminaDb: semina.database };
      }
    } catch (_) { out = null; }
    return out;
  },
  // #576 — i riquadri pubblicitari da nascondere, o compaiono prima.
  'adblock-css': (event, href, gate) => {
    try {
      return require('./services/adblock').cosmeticForPage(String(href || ''), gate, paginaInCima(event, href));
    } catch (_) {
      return { css: '', tokens: false };
    }
  },
  // #753 — navigator.globalPrivacyControl dice quello che dice l'header della sessione del frame. Un documento senza un
  // indirizzo web suo (srcdoc, blob:, data:) vale per la pagina web più vicina nella catena dei frame.
  gpc: (event, href) => {
    try {
      let url = String(href || '');
      if (!/^https?:/i.test(url)) {
        for (let f = event.senderFrame; f; f = f.parent) {
          const u = String(f.url || '');
          if (/^https?:/i.test(u)) { url = u; break; }
        }
      }
      return require('./services/cookies').gpcPerPagina(event.sender.session, url);
    } catch (_) {
      return false;
    }
  },
  // #755.1 — l'adattamento del canale coi lettori di YouTube deviati: lo riceve il documento, e il main lo ricorda per lui.
  'youtube-canale': (event) => {
    try { return require('./services/cookies').canaleYouTube(event.sender.session, event.senderFrame); } catch (_) { return false; }
  },
  // Cosa la pagina legge delle notifiche (#591). Un riquadro legge come lei solo se è della sua origine (#1057.4): null
  // agli altri, che restano a ciò che dice Chromium.
  'permessi-stato': (event, href) => {
    try {
      const Permessi = require('./services/permessiPagine');
      const sito = sitoDelRiquadro(event);
      if (sito === null) return null;
      return { notifiche: Permessi.statoNotifiche(event.sender.session, sito || href), gestoMs: Permessi.GESTO_MS };
    } catch (_) {
      return { notifiche: 'default' };
    }
  },
};

function rispostaDiAvvio(canale, event, href, ...args) {
  const t0 = performance.now();
  try { return RISPOSTE_DI_AVVIO[canale](event, indirizzoDelFrame(event, href), ...args); } finally {
    try {
      const C = globalThis.SN_CONTATORI_MAIN;
      if (C) C.ipcSincrono(canale, performance.now() - t0, { incognito: !!ambitoIncognitoDi({ win: null, wc: event.sender }) });
    } catch (_) {}
  }
}

function registerIpcHandlers() {
  // Niente shell orfane dopo l'uscita: alla riapertura si riparte puliti.
  app.on('before-quit', () => {
    for (const s of shellSessions.values()) { try { s.kill(); } catch (_) {} }
    shellSessions.clear();
  });

  // Un riquadro toccato mentre caricava riceve Filo da chi lo ospita, e parla passando da lui (#1438).
  require('./services/riquadriOspitati').installa({ app, ...elettrone });
  // Il controllo dei moduli in chiaro riconosce ogni documento dal suo caricamento (#1809.1).
  require('./services/safebrowse/cifratura').segui(app, elettrone.webContents);
  // I tempi di risposta delle superfici di Filo (#3181): dal cancello, che lascia passare solo Filo.
  require('./services/contatoriTempi').ascolta(() => globalThis.SN_CONTATORI_TEMPI_MAIN, ipcMain);
  require('./services/contatoriTempi').seguiNavigazioni(() => globalThis.SN_CONTATORI_TEMPI_MAIN, app);

  // SINCRONI perché il preload deve installare tutto PRIMA degli script di pagina.
  ipcMain.on('filo:avvio-pagina', (event, href, gate) => {
    event.returnValue = {
      fp: rispostaDiAvvio('fp-config', event, href),
      adblock: rispostaDiAvvio('adblock-css', event, href, gate),
      cookie: rispostaDiAvvio('cookie-wipe', event, href),
      permessi: rispostaDiAvvio('permessi-stato', event, href),
      gpc: rispostaDiAvvio('gpc', event, href),
      youtubeCanale: rispostaDiAvvio('youtube-canale', event, href),
    };
  });
  // Da soli solo quelli che il preload chiede ancora uno per uno (CANALI_WEB).
  for (const canale of Object.keys(RISPOSTE_DI_AVVIO).filter((c) => CANALI_WEB.has(`filo:${c}`))) {
    ipcMain.on(`filo:${canale}`, (event, ...args) => { event.returnValue = rispostaDiAvvio(canale, event, ...args); });
  }

  // #3179 — il tema delle pagine interne prima del loro primo disegno.
  require('./sfondoDelTema').ascolta(ipcMain);

  // #1986 — la pagina costruita prima del clic sa se è ancora al buio, prima dei suoi script.
  const PaginaPrecostruita = require('./tabs/paginaPrecostruita');
  ipcMain.on('filo:pagina-al-buio', (event, href) => {
    try { event.returnValue = PaginaPrecostruita.statoPerIlFrame(event, indirizzoDelFrame(event, href)); } catch (_) { event.returnValue = { buio: false }; }
  });
  ipcMain.on('filo:pagina-al-buio-scarta', (event, motivo) => { PaginaPrecostruita.scartaDi(event.sender, motivo === 'notifica' ? 'notifica' : 'dialogo'); });

  // #1974 — le regole che tolgono le pubblicità di YouTube: SINCRONO, devono girare prima degli script del sito.
  ipcMain.on('filo:youtube-regole', (event, href) => {
    try {
      event.returnValue = require('./services/bloccoYouTube').regolePer(indirizzoDelFrame(event, href), event.sender);
    } catch (_) {
      event.returnValue = [];
    }
  });
  // Il frame che ha ricevuto le regole vede il video rotto: la scheda torna al solo «Salta».
  ipcMain.on('filo:youtube-rotto', (event, motivo) => {
    try { require('./services/bloccoYouTube').rotto(event.sender, event.senderFrame, String(motivo || '').slice(0, 20)); } catch (_) {}
  });

  // #1277.1 — «Mostra» sul segnaposto di un riquadro di un sito bloccato: vale per un riquadro fermato in questa scheda.
  ipcMain.handle('filo:riquadro-mostra', (event, chiave) => {
    try { return require('./services/riquadriBloccati').mostra(event.sender, chiave); } catch (_) { return false; }
  });

  // Il sito vale quello del frame che chiede, non quello che il messaggio dichiara.
  ipcMain.handle('filo:adblock-tokens', (event, msg) => {
    try {
      const href = (event.senderFrame && event.senderFrame.url) || '';
      return require('./services/adblock').cosmeticForTokens(href, msg && msg.ids, msg && msg.classes, msg && msg.gate, paginaInCima(event, href));
    } catch (_) {
      return '';
    }
  });

  // Il sì vero a fotocamera, microfono o posizione, per il sito del frame che chiede e solo per lui (#1057).
  ipcMain.on('filo:permessi-si', (event, parte) => {
    try {
      const sito = sitoDelRiquadro(event);
      const url = sito === null ? '' : sito || (event.senderFrame && event.senderFrame.url) || event.sender.getURL();
      event.returnValue = require('./services/permessiPagine').siDato(event.sender.session, url, parte, event.sender);
    } catch (_) {
      event.returnValue = false;
    }
  });

  // Scrivere su un file o una cartella che la pagina ha già (#1069): la domanda, regole in services/permessiPagine.js.
  // Anche da un riquadro della stessa origine, che legge come la pagina (#1057.4).
  ipcMain.handle('filo:permessi-scrittura', (event, chi) => {
    const wc = event.sender;
    if (!event.senderFrame || sitoDelRiquadro(event) === null) return null;
    const c = chi && typeof chi === 'object' ? chi : {};
    const nome = typeof c.nome === 'string' ? c.nome.slice(0, 1024) : null;
    return require('./services/permessiPagine').chiediScrittura(wc, nome === null ? null : { nome, cartella: c.cartella === true });
  });

  // Il gesto vero dell'utente in un frame (la pagina o un suo riquadro): lì vanno le scorciatoie sulla selezione e l'Esc
  // (#405), subito a ogni cambio (#775.3), e l'utente è al computer anche se lavora solo in un riquadro (#1618.1). È
  // l'unica porta dell'orologio dell'attività (src/preload/presenza.js): lo strato sopra una pagina vale per lei.
  const gestoVeroNelFrame = (event, proprio) => {
    let wc = event.sender;
    if (proprio) { try { wc._filoActiveFrame = event.senderFrame || null; } catch (_) {} }
    try { wc = require('./stratoDeiRiquadri').paginaDelloStrato(wc)?.wc || wc; } catch (_) {}
    try {
      for (const w of BrowserWindow.getAllWindows()) {
        const tm = w._filoTabs;
        const tab = tm && tm.tabs && tm.tabs.find((t) => t.view && t.view.webContents === wc);
        if (tab) { tm.setTabActivity(tab.id, { lastInteractionAt: Date.now() }); return; }
      }
    } catch (_) {}
  };
  ipcMain.on('filo:presenza', (event) => { gestoVeroNelFrame(event, false); });

  // #810.8 — il testo che l'utente ha immesso in un elemento della pagina: lo manda il preload da eventi veri.
  ipcMain.on('filo:immesso-utente', (event, n, testo, desde) => {
    try {
      const f = event.senderFrame;
      const chiave = `${event.sender.id}:${f ? `${f.processId}-${f.routingId}` : '?'}:${String(n).slice(0, 40)}`;
      require('./services/segretiLetti').immessoDallUtente(chiave, testo, desde);
    } catch (_) {}
  });
  // #810.29 — il frame ha un testo dell'utente nell'attesa del preload: chi chiude la scheda, la finestra o Filo glielo
  // chiede e aspetta che arrivi, come le caselle.
  ipcMain.on('filo:immessi-in-attesa', (event, si) => {
    try {
      const f = event.senderFrame;
      const motivo = `immessi:${f ? `${f.processId}-${f.routingId}` : '?'}`;
      require('./tabs/chiusuraConCaselle').segna(event.sender, si === true, motivo, () => { f.send('filo:immessi-subito'); });
    } catch (_) {}
  });

  // #859.1 — un riquadro riscritto da capo: il suo Esc lo prende il main (vale solo per le schede, che lo chiedono dal loro
  // before-input-event), e il riquadro dice se i pezzi di Filo l'hanno usato.
  ipcMain.on('filo:documento-riscritto', (event) => {
    try { require('./escAiPezziDiFilo').segna(event.sender, event.senderFrame); } catch (_) {}
  });
  ipcMain.on('filo:esc-usato', (event, giro, usato) => {
    try { require('./escAiPezziDiFilo').risposta(event.sender, Number(giro), usato === true); } catch (_) {}
  });
  ipcMain.on('filo:pezzi-aperti', (event, aperti) => {
    try { require('./escAiPezziDiFilo').pezzi(event.sender, event.senderFrame, aperti === true); } catch (_) {}
  });

  // Sincroni: devono arrivare prima della finestra che la pagina chiede nello stesso clic (#737.1 giri 6 e 7).
  ipcMain.on('filo:gesto-pagina', (event, tasto, proprio, punto, da, su) => {
    const p = punto && typeof punto === 'object'
      ? { x: Number(punto.x), y: Number(punto.y), pulsante: Number(punto.pulsante), ctrl: punto.ctrl === true } : null;
    const vero = require('./services/permessiPagine').gestoDellaPagina(event.sender, event.senderFrame, tasto, p, Number(da) || 0, su);
    if (vero) gestoVeroNelFrame(event, proprio === true);
    // Vale anche per il rilevatore dei siti pericolosi, riquadri compresi: uno scaricamento che segue l'ha chiesto l'utente (#814).
    // Lo stesso gesto dei permessi: il clic che Filo dà da sé (il «Salta» delle pubblicità) non è dell'utente.
    if (vero) for (const w of BrowserWindow.getAllWindows()) {
      try { w._filoTabs?._sbGesto?.(event.sender); } catch (_) {}
    }
    event.returnValue = true;
  });
  ipcMain.on('filo:gesto-di-filo', (event) => {
    require('./services/permessiPagine').segnoDiFilo(event.sender);
    gestoVeroNelFrame(event, true);
    event.returnValue = true;
  });
  ipcMain.on('filo:schermo-vecchio', (event) => {
    require('./services/permessiPagine').schermoVecchio(event.sender, event.senderFrame);
    event.returnValue = true;
  });
  // #1608 — la diagnostica delle passkey, che scrive solo se acceso da chi lancia Filo (services/diagnosiPasskey.js).
  require('./services/diagnosiPasskey').avvia();
  ipcMain.on('filo:passkey-diagnosi', (event, testo) => { require('./services/diagnosiPasskey').registra(event, testo); });
  ipcMain.on('filo:apertura-scelta', (event, url, azione) => {
    require('./services/permessiPagine').aperturaScelta(event.sender, url, azione);
    event.returnValue = true;
  });
  ipcMain.on('filo:collegamento-a-file', (event, url) => {
    try { require('./services/aperturaRifiutata').collegamentoCliccato(event.sender, url); } catch (_) {}
    try {
      const wc = event.sender;
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs?.some((t) => t.view.webContents === wc));
      if (win) win._filoTabs.indirizzoRifiutatoDallaPagina(wc, url);
    } catch (_) {}
    event.returnValue = true;
  });
  // #965 — il clic su un link «scarica» verso un file da avviso: vero se l'avviso lo ferma prima che parta.
  ipcMain.on('filo:scaricamento-scelto', (event, url, nome) => {
    let fermo = false;
    try {
      const wc = event.sender;
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs?.some((t) => t.view.webContents === wc));
      const tab = win && win._filoTabs.tabs.find((t) => t.view.webContents === wc);
      if (tab) fermo = win._filoTabs._sbScaricamentoScelto(tab, String(url || ''), String(nome || '')) === true;
    } catch (_) {}
    event.returnValue = fermo;
  });
  const memoriaPagine = require('./services/memoriaPagineLocali');
  memoriaPagine.scriviAllaChiusura(require('electron').app);
  ipcMain.on('filo:memoria-locale', (event) => {
    let r = null;
    try { r = memoriaPagine.tutto(event.sender); } catch (e) { console.warn('[Filo] memoria delle pagine del computer:', e?.message || e); }
    event.returnValue = r;
  });
  ipcMain.on('filo:memoria-locale-cambia', (event, quale, k, v) => {
    try { memoriaPagine.cambia(event, quale, k, v); } catch (e) { console.warn('[Filo] memoria delle pagine del computer:', e?.message || e); }
  });
  // Lo dice solo per una pagina che sta davvero nella sessione di un file: un sito qualunque non lo fa comparire.
  ipcMain.on('filo:senza-rete', (event, url) => {
    try {
      const wc = event.sender;
      if (!require('./services/fileDelComputer').inSessioneDiFile(wc)) return;
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs?.some((t) => t.view.webContents === wc));
      if (win) win._filoTabs._senzaRete(win._filoTabs.tabs.find((t) => t.view.webContents === wc), String(url || ''));
    } catch (_) {}
  });
  // #1623 — le immagini lasciate sulla fila delle schede: solo dalla barra di una finestra, mai da una pagina.
  ipcMain.on('shell:rilascio-nella-chat', (event, voci) => {
    const win = finestraDellaBarra(event.sender);
    if (win) RilascioNellaChat.consegna(win, voci).catch(() => {});
  });
  // #3493 — un file lasciato sulla fila si apre come quello cliccato in chat, con le stesse regole.
  ipcMain.on('shell:file-sulla-fila', async (event, percorsi) => {
    const win = finestraDellaBarra(event.sender);
    if (!win) return;
    const F = require('./services/fileDelComputer');
    for (const p of (Array.isArray(percorsi) ? percorsi : []).filter((x) => typeof x === 'string' && x).slice(0, 50)) {
      try { await F.apriDaUnClic(win, F.indirizzoDi(p), { inFilo: true }); } catch (e) { console.warn('[Filo] file sulla fila', e?.message || e); }
    }
  });
  // #1623.1 — una pagina ha cominciato a trascinare una sua immagine: chi la riceve in chat la scarica per conto suo.
  ipcMain.on('filo:trascino-immagine', (event, url) => {
    try { require('./immagineTrascinata').ricorda(senderInfo(event), url); } catch (_) {}
  });
  // #2890.2 — un trascinamento partito o finito in un frame vale per tutta la sua scheda (src/preload/rilascio-file.js).
  ipcMain.on('filo:gesto-trascinamento', (event, partito) => {
    let frames = [];
    try { frames = event.sender.mainFrame.framesInSubtree || []; } catch (_) { frames = []; }
    for (const f of frames) { try { f.send('filo:gesto-in-scheda', partito === true); } catch (_) {} }
  });
  // #2393 — un collegamento lasciato sulla fila delle schede: solo dalla barra della sua finestra.
  ipcMain.on('shell:link-su-scheda', (event, dati) => {
    const win = finestraDellaBarra(event.sender);
    if (!win) return;
    try { LinkSuScheda.ricevi(win._filoTabs, dati); } catch (e) { console.warn('[Filo] link sulla fila', e?.message || e); }
  });
  // #2084 — una scheda trascinata fuori dalla fila: solo dalla barra della sua finestra.
  ipcMain.on('shell:scheda-fuori', (event, dati) => {
    const win = finestraDellaBarra(event.sender);
    if (!win) return;
    let z = 1;
    try { z = event.sender.getZoomFactor() || 1; } catch (_) {}
    try { SchedaTrascinata.riceve(win, dati, z); } catch (e) { console.warn('[Filo] scheda trascinata', e?.message || e); }
  });
  // #3492 — audio lasciati sulla pagina, che non li ha voluti: si aprono nel lettore. Solo dalla scheda che si vede.
  ipcMain.on('filo:rilascio-audio', (event, percorsi) => {
    const wc = event.sender;
    const win = BrowserWindow.getAllWindows().find((w) => { const t = w._filoTabs; return t?.tabs?.some((x) => x.id === t.activeId && x.view.webContents === wc); });
    if (win) RilascioNellaChat.audio(win, percorsi).catch(() => {});
  });
  // #3492 — un collegamento diretto a un audio: la scheda passa al lettore. L'indirizzo lo legge il main, non chi scrive.
  ipcMain.on('filo:audio-diretto', (event, tipo) => {
    const wc = event.sender;
    if (event.senderFrame !== wc.mainFrame) return;
    setImmediate(() => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs?.some((t) => t.view.webContents === wc));
      try { if (win && !wc.isDestroyed()) require('./services/lettoreAudio').daScheda(win._filoTabs, win._filoTabs.tabs.find((t) => t.view.webContents === wc), tipo); } catch (e) { console.warn('[Filo] audio diretto', e?.message || e); }
    });
  });
  // Da un riquadro incorporato in un sito: il pannello sta nel frame principale della sua scheda.
  ipcMain.on('filo:rilascio-riquadro', (event, voci) => {
    try {
      const wc = event.sender;
      if (!event.senderFrame || !wc.mainFrame || event.senderFrame.frameTreeNodeId === wc.mainFrame.frameTreeNodeId) return;
      for (const w of BrowserWindow.getAllWindows()) {
        const tab = w._filoTabs?.tabs?.find((t) => t.view.webContents === wc);
        if (tab) { RilascioNellaChat.dalRiquadro(tab, voci, { incognito: !!w._filoIncognito }).catch(() => {}); return; }
      }
    } catch (_) {}
  });

  // #1585 — il dizionario del correttore (dizionarioDiFilo.js). La pagina chiede sincrona (decide i segni mentre li
  // disegna) e aspetta il thread del dizionario, il principale no. `null` finché non è pronto: risponde il browser.
  const dalDizionario = (event, chiedi) => {
    let p = null;
    try { p = chiedi(require('./services/dizionarioDiFilo')); } catch (_) {}
    Promise.resolve(p).catch(() => null).then((out) => { try { event.returnValue = out ?? null; } catch (_) {} });
  };
  // `lingua`: quella del testo che la pagina ha riconosciuto (#2756); una che il dizionario non ha vale le lingue di serie.
  ipcMain.on('filo:dizionario-sbagliate', (event, parole, lingua) => dalDizionario(event, (D) => D.sbagliate(parole, lingua)));
  ipcMain.on('filo:dizionario-proposte', (event, parola, lingua) => dalDizionario(event, (D) => D.proposte(parola, lingua)));
  ipcMain.on('filo:dizionario-non-indirizzi', (event, nomi, lingua) => dalDizionario(event, () => require('./services/puntoAttaccato').nonIndirizzi(nomi, lingua)));

  // Il menu di Filo nella pagina non è partito (page-preload.js): si apre quello di riserva (#1122).
  ipcMain.on('filo:menu-di-riserva', (event, richiesta) => {
    try { MenuDiRiserva.chiesto(event, richiesta); } catch (_) {}
  });

  // Una finestra chiesta di nuovo, o riportata davanti, dalla pagina che la tiene (preload/finestra-per-nome.js, #737.8).
  ipcMain.on('filo:finestra-davanti', (event, richiesta) => {
    try {
      const wc = event.sender;
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs?.some((t) => t.view.webContents === wc));
      if (win) win._filoTabs.richiamataDallaPagina(wc, event.senderFrame, richiesta);
    } catch (_) {}
  });

  // window.close() di una pagina web (page-preload.js): chiude la sua scheda, mai la finestra di Filo; una finestrella
  // di accesso, che è una finestra sua, si chiude come prima.
  ipcMain.on('filo:chiudi-pagina', (event) => {
    try {
      if (!event.senderFrame || event.senderFrame.parent) return;
      const wc = event.sender;
      const sua = require('./schedaDellaPagina').trova(wc);
      if (sua) { sua.tm.chiusaDallaPagina(wc); return; }
      const propria = BrowserWindow.fromWebContents(wc);
      // Chi segue la finestrella deve sapere che l'ha chiusa la pagina, non l'utente (tabs/tabRestaConnesso.js).
      if (propria && !propria._filoTabs && propria.webContents === wc) { propria._chiusaDallaPagina = true; propria.close(); }
    } catch (_) {}
  });

  // #685.1 — Cmd+freccia che la pagina non ha usato: decide la scheda (tabs.cmdFrecciaNonUsata).
  ipcMain.on('filo:cmd-freccia', (event, verso) => {
    if (verso !== 'indietro' && verso !== 'avanti') return;
    for (const w of BrowserWindow.getAllWindows()) {
      if (w._filoTabs?.tabs?.some((t) => t.view.webContents === event.sender)) {
        try { w._filoTabs.cmdFrecciaNonUsata(event.sender, verso); } catch (_) {}
        return;
      }
    }
  });

  // #1343 — un trascinamento sulla pagina contro il bordo alto, o via da lì: a schermo intero chiama le schede.
  ipcMain.on('filo:trascina-bordo', (event, stato) => {
    // Anche da un riquadro: in cima alla pagina può esserci quello di un altro sito. Il bordo lo misura il preload.
    if (!event.senderFrame) return;
    for (const w of BrowserWindow.getAllWindows()) {
      try { w._filoTabs?.schedeInAlto?.dalTrascinamento(event.sender, stato === 'bordo' || stato === 'via' ? stato : 'fine'); } catch (_) {}
    }
  });

  // È la chiave a essere stata rifiutata (credito finito compreso, moderazione
  // no)? Lo decide SN_WALLET, una volta sola; qui viaggia con l'errore perché
  // chi lo mostra possa offrire la pagina Crediti invece del solo «Riprova».
  const rifiutoDellaChiave = (err) => {
    try { return Boolean(globalThis.SN_WALLET?.keyRefusalOf?.(err)); } catch (_) { return false; }
  };

  // Tetto, finestra e taglio viaggiano con l'errore: la frase e il tasto per le Preferenze si ricompongono da qui (#1097.3).
  const dettagliDelTetto = (err) => globalThis.SN_CHAT_ERRORS.dettagliDelTetto(err);

  ipcMain.handle('filo:message', async (event, msg) => {
    // Una pagina nella chat (#2385) parla solo dalla sua porta, mai da qui.
    if (event.sender && event.sender._filoPaginaBolla) return { ok: false, code: 'forbidden', error: 'forbidden' };
    const info = senderInfo(event);
    // In incognito avvolgiamo l'handler in runIncognito(): ogni lettura/scrittura
    // dello storage che ne discende (anche dopo await) finisce nell'overlay in
    // RAM invece che su disco. Copre TUTTE le azioni di memoria senza dover
    // gattare ogni singolo case.
    // Ogni stato che la richiesta salva diventa un evento del filo che dice da dove è venuto (#867).
    const gestisci = () => handleMessage(msg, info);
    // Le due richieste che portano a un modello ciò che si legge nella pagina: il lettore audio può averla vietata (#3492).
    const { AI_REQUEST, TTS_SYNTH } = globalThis.SN_MSG.MSG;
    const conPagina = [AI_REQUEST, TTS_SYNTH].includes(msg?.type) ? () => require('./services/lettoreAudioDivieto').perConto(info.url, gestisci) : gestisci;
    const run = () => require('./services/registroCambi').con(provenienzaDi(info), conPagina);
    try {
      return info.isIncognito ? await DiskStorage.runIncognito(run) : await run();
    } catch (err) {
      // Un rifiuto del servizio è già nella diagnosi dei feedback (httpError): due righe uguali la riempirebbero il doppio.
      (err && err.inDiagnosi ? console.warn : console.error)('[Filo IPC] handler error', msg?.type, err);
      return { ok: false, error: err.message || String(err), code: err.code || 'UNKNOWN', keyRefused: rifiutoDellaChiave(err), ...dettagliDelTetto(err) };
    }
  });

  ipcMain.handle('ai-stream:start', async (event, { requestId, action, payload: chiesto }) => {
    const incognito = senderInfo(event).isIncognito;
    // Lo stesso confine di filo:message (#592.3): da un sito solo le funzioni di Filo, senza un prompt già fatto.
    const daUnSitoQui = daUnSito(origineDi(senderInfo(event)), senderInfo(event));
    const payload = daUnSitoQui ? richiestaAIDaUnSito(action, chiesto, { aPezzi: true }) : chiesto;
    if (!payload && daUnSitoQui) {
      try { (event.senderFrame || event.sender).send(`ai-stream:${requestId}:error`, { message: 'forbidden', code: 'forbidden' }); } catch (_) {}
      return { ok: false, code: 'forbidden', error: 'forbidden' };
    }
    const ac = new AbortController();
    inFlightStreams.set(requestId, ac);
    // #405 — lo stream torna al FRAME che l'ha chiesto: mandato al principale,
    // il riquadro che aspettava girerebbe a vuoto per sempre.
    const target = event.senderFrame || event.sender;
    const send = (suffix, data) => {
      try {
        const t = (target && target.detached) ? event.sender : target;
        t.send(`ai-stream:${requestId}:${suffix}`, data);
      } catch (_) {}
    };
    // Canale SEPARATO da filo:message, quindi l'incognito va rimesso anche qui:
    // cache AI e conteggio dei costi devono restare effimeri.
    const anticipata = Boolean(payload && payload.anticipata === true);
    const { condivisa: Sospesi, CODICE: SOSPESO } = require('./services/anticipiSospesi');
    const work = async () => {
      try {
        // La spiegazione di un link aperta dal tasto destro parte da sola: i livelli di privacy decidono se aspetta il clic (#1589).
        if (anticipata) {
          if (Sospesi.sospesa(action)) throw Object.assign(new Error('Dopo un rifiuto la spiegazione aspetta che la chieda tu'), { code: SOSPESO });
          // In modalità leggera (#3148) nemmeno lei si prepara: aspetta il clic.
          const IE = require('./services/impostazioniEffettive');
          if (IE.leggeraPer(await IE.getEffectiveSettings())) throw Object.assign(new Error('In modalità leggera la spiegazione aspetta che la chieda tu'), { code: 'CHIEDI_PRIMA', motivo: 'leggera' });
          const info = senderInfo(event);
          const url = String(info.tab?.url || info.url || '');
          const motivo = await globalThis.SN_DELICATE.chiede(url, { incognito, tipo: 'testo', wc: event.sender }).catch(() => 'campi');
          if (motivo) throw Object.assign(new Error('La pagina aspetta che la spiegazione la chieda tu'), { code: 'CHIEDI_PRIMA', motivo });
        }
        if (payload && typeof payload === 'object') delete payload.anticipata;
        const meta = {};
        // Chi legge lo stream (il riquadro di «spiega») scrive da sé la riga del ripiego (#662).
        const K = globalThis.SN_WALLET_MAIN;
        const conDetto = (fn) => (K && K.conRipiegoDetto ? K.conRipiegoDetto(fn) : fn());
        const result = await conDetto(() => handleStream({
          action, payload, origin: senderInfo(event).url, daUnSito: daUnSitoQui,
          signal: ac.signal,
          onMeta: (m) => { Object.assign(meta, m); send('meta', m); },
          onDelta: (delta) => send('delta', { delta }),
          // #273 — se il ripiego parte dopo dei delta, il renderer deve buttare
          // il testo parziale del tentativo fallito.
          onReset: () => send('reset', {}),
        }));
        send('done', { ...result });
      } catch (err) {
        if (anticipata) Sospesi.fallita(action, err);
        if (!err || (err.code !== 'CHIEDI_PRIMA' && err.code !== SOSPESO)) console.warn('[Filo IPC] stream error', requestId, err);
        // Lo stream dice quello che dice la risposta di `filo:message`: senza
        // status, fornitore e frase già scritta chi mostra l'errore non può
        // ricomporlo e finisce per stampare la riga grezza del servizio (#663).
        send('error', {
          message: err.message || String(err),
          code: err.code || 'UNKNOWN',
          status: Number(err && err.status) || 0,
          provider: (err && err.provider) || '',
          userMessage: (err && typeof err.userMessage === 'string') ? err.userMessage : '',
          keyRefused: rifiutoDellaChiave(err),
          ...dettagliDelTetto(err),
          ...(err && err.motivo ? { motivo: String(err.motivo) } : {}),
        });
      } finally {
        inFlightStreams.delete(requestId);
      }
    };
    const conPagina = () => require('./services/lettoreAudioDivieto').perConto(senderInfo(event).url, work);
    if (incognito) await DiskStorage.runIncognito(conPagina); else await conPagina();
    return { ok: true };
  });

  ipcMain.on('ai-stream:abort', (_event, { requestId }) => {
    const ac = inFlightStreams.get(requestId);
    if (ac) {
      try { ac.abort(); } catch (_) {}
      inFlightStreams.delete(requestId);
    }
  });

  // ─── shell (modalità terminale della dashboard) ──────────────────────────
  // Esegue un comando in streaming su una shell PERSISTENTE per scheda. SOLO
  // per le pagine interne fidate (filo://): le pagine web esterne NON devono
  // poter avviare una shell.
  // #892.1 — un comando scritto a mano passa dai livelli di autonomia come quelli di Filo. La pagina chiede qui
  // cosa serve prima di mostrarlo; `shell:start` rifà la stessa domanda, e quello che chiede parte solo col gettone.
  const cartellaDellaSessione = (key, shell, cwd) => {
    const s = shellSessions.get(key);
    return s && !s.dead && s.shell === resolveShell(shell) ? s.cwd : cwd;
  };
  ipcMain.handle('shell:vaglia', async (event, { command, cwd, shell, daFuori } = {}) => {
    if (!(event.sender.getURL() || '').startsWith('filo://')) return { ok: false, error: 'forbidden' };
    if (typeof command !== 'string') return { ok: false, error: 'bad-args' };
    const v = await decisioneComandoAMano({ comando: command, cwd: cartellaDellaSessione(event.sender.id, shell, cwd), shell: resolveShell(shell), daFuori });
    if (v.risposta === 'si') { contaSe('confermaDecisa', 'ESEGUI_COMANDO', v.contati, 'automatica'); return { ok: true, risposta: 'si' }; }
    if (v.risposta === 'no') { contaSe('confermaDecisa', 'ESEGUI_COMANDO', v.contati, 'negata'); return { ok: true, risposta: 'no', no: v.no }; }
    const gettone = `comando:${require('node:crypto').randomBytes(12).toString('hex')}`;
    const ora = Date.now();
    for (const [g, c] of comandiDaConfermare) if (c.scade < ora) comandiDaConfermare.delete(g);
    comandiDaConfermare.set(gettone, { chi: event.sender.id, comando: command.trim(), daFuori, scade: ora + CONFERMA_COMANDO_MS });
    contaSe('confermaChiesta', gettone, 'ESEGUI_COMANDO', v.contati);
    return { ok: true, risposta: v.risposta, digita: v.digita === true, parti: v.parti, gettone, ...(v.avviso ? { avviso: v.avviso } : {}) };
  });
  ipcMain.on('shell:annulla', (event, { gettone } = {}) => {
    const c = comandiDaConfermare.get(gettone);
    if (!c || c.chi !== event.sender.id) return;
    comandiDaConfermare.delete(gettone);
    contaSe('confermaRisposta', gettone, 'rifiutata');
  });

  ipcMain.handle('shell:start', async (event, { execId, command, cwd, shell, chat, gettone, daFuori } = {}) => {
    const url = event.sender.getURL() || '';
    if (!url.startsWith('filo://')) return { ok: false, error: 'forbidden' };
    if (!execId || typeof command !== 'string') return { ok: false, error: 'bad-args' };
    const send = (suffix, data) => {
      try { event.sender.send(`shell:${execId}:${suffix}`, data); } catch (_) {}
    };
    const key = event.sender.id;
    // Un comando incollato resta incollato fino alla partenza: il gettone ricorda com'era quando è stato chiesto.
    const daFuoriAllaDomanda = !!gettone && comandiDaConfermare.get(gettone)?.daFuori === true;
    const v = await decisioneComandoAMano({ comando: command, cwd: cartellaDellaSessione(key, shell, cwd), shell: resolveShell(shell), daFuori: daFuoriAllaDomanda || daFuori });
    if (v.risposta !== 'si') {
      const c = gettone ? comandiDaConfermare.get(gettone) : null;
      const valido = v.risposta !== 'no' && !!c && c.chi === key && c.comando === command.trim() && c.scade >= Date.now();
      if (!valido) {
        send('error', { message: v.risposta === 'no' ? v.no : 'Questo comando aspetta la tua conferma: premi di nuovo Invio.' });
        return { ok: false, error: 'conferma' };
      }
      comandiDaConfermare.delete(gettone);
      contaSe('confermaRisposta', gettone, 'approvata');
    }
    // Come per i comandi di Filo (#1313): prima il cestino per ciò che il comando sostituirebbe, poi la fiducia data.
    const Fiducia = require('./services/terminaleFiducia');
    const prima = await Fiducia.primaDiLanciare(command, v.perimetro);
    if (!prima.ok) { send('error', { message: prima.errore }); return { ok: false, error: 'cestino' }; }
    // L'esito di un comando a mano arriva più tardi, dalla sessione: ciò che porta dentro si ricorda già adesso.
    try { await Fiducia.dopoIlLancio(prima.dettaglio, { riuscito: true }); } catch (_) {}
    // La shell EFFETTIVA su questo sistema: fuori da Windows «powershell» e
    // «cmd» non esistono e diventano la shell di sistema. Si confronta quella,
    // non quella chiesta, altrimenti su Linux e Mac la sessione risulterebbe
    // sempre «diversa» e verrebbe ricreata a ogni comando (addio `cd`).
    const wantShell = resolveShell(shell);
    let session = shellSessions.get(key);
    // La `cwd` passata serve solo al primo avvio: in una sessione viva la
    // directory la tiene la sessione, e un `cd` deve restare.
    if (!session || session.dead || session.shell !== wantShell) {
      if (session) { try { session.kill(); } catch (_) {} }
      session = createSession({ shell: wantShell, cwd });
      shellSessions.set(key, session);
      // Chiudere la scheda è il modo più intuitivo di uccidere il processo.
      event.sender.once('destroyed', () => {
        const s = shellSessions.get(key);
        if (s) { try { s.kill(); } catch (_) {} shellSessions.delete(key); }
      });
    }
    // Quello che stampa un comando lanciato a mano è testo letto da fuori: la chat riaperta lo rilegge come
    // una frase di Filo, e la porta delle uscite deve saperlo (#810). Si tiene la coda, dove finisce l'esito.
    const stampato = [];
    let quanto = 0;
    const ambito = require('./services/downloads').scopeOfWindow(senderInfo(event).win);
    const fineLavoro = require('./services/lavoriInCorso').inizia({ tipo: 'comando', chat, testo: command, wc: event.sender, ambito });
    const chiave = `${key}:${execId}`;
    const comando = { chi: key, voce: null, chiudi: null };
    comando.chiudi = () => { fineLavoro(); if (comandiInCorso.get(chiave) === comando) comandiInCorso.delete(chiave); };
    comandiInCorso.set(chiave, comando);
    const chiudi = comando.chiudi;
    comando.voce = session.exec(command, {
      // La casella del testo al comando compare quando il comando parte, non quando entra in coda (#892.6).
      onStart: () => send('start', { testoAlComando: session.testoAlComando === true }),
      onData: (d) => {
        const pezzo = String((d && d.chunk) || '');
        stampato.push(pezzo);
        quanto += pezzo.length;
        while (quanto > MAX_STAMPATO && stampato.length > 1) quanto -= stampato.shift().length;
        send('data', d);
      },
      onExit: (e) => { chiudi(); SegretiLetti.ricorda(stampato.join(''), "dall'output di un comando"); send('exit', e); },
      onError: (e) => { chiudi(); send('error', e); },
    });
    return { ok: true, testoAlComando: session.testoAlComando === true };
  });

  // Serve a colorare di rosso un "/comando" inesistente mentre lo si scrive.
  ipcMain.handle('shell:which', async (event, { command, shell, cwd } = {}) => {
    const url = event.sender.getURL() || '';
    if (!url.startsWith('filo://')) return { ok: false, error: 'forbidden' };
    try {
      const exists = await commandExists({ shell, cwd, command });
      return { ok: true, exists };
    } catch (_) {
      // Un controllo andato storto non sa niente: `null` lascia il comando senza colore, mai rosso (#1176).
      return { ok: false, exists: null };
    }
  });

  // #968 — un percorso con spazi incollato nel comando prende le virgolette, e sotto un comando fallito per quelle
  // mancanti c'è la versione giusta. Qui si risponde e basta: cambia la riga la pagina, sotto gli occhi dell'utente.
  ipcMain.handle('shell:virgolette-incolla', async (event, opzioni = {}) => {
    if (!(event.sender.getURL() || '').startsWith('filo://')) return { ok: false, error: 'forbidden' };
    try { return { ok: true, sostituzione: await virgoletteIncollando(opzioni || {}) }; } catch (_) { return { ok: false }; }
  });
  ipcMain.handle('shell:proposta-virgolette', async (event, opzioni = {}) => {
    if (!(event.sender.getURL() || '').startsWith('filo://')) return { ok: false, error: 'forbidden' };
    try { return { ok: true, proposta: await propostaVirgolette(opzioni || {}) }; } catch (_) { return { ok: false }; }
  });

  // Questo "/dominio.tld" esiste davvero? Usato dalla barra comando della
  // dashboard per (a) colorare di rosso un sito inesistente mentre si scrive e
  // (b) non navigare a vuoto verso una pagina bianca quando lo si invia. Solo
  // pagine interne filo:// (come shell:which). In caso di dubbio torna
  // resolves:true così non blocca mai una navigazione legittima.
  ipcMain.handle('net:resolves', async (event, { host } = {}) => {
    const url = event.sender.getURL() || '';
    if (!url.startsWith('filo://')) return { ok: false, error: 'forbidden' };
    // Un sito che l'utente ha già aperto comunque, o di cui si fida, non si rimette in dubbio (#967).
    try {
      const SB = globalThis.SN_SAFEBROWSE;
      if (SB && SB.fidato(SB.voceFidata(String(host || '').slice(0, 300)))) return { ok: true, resolves: true, fidato: true };
    } catch (_) {}
    try {
      const stato = await statoHost(host);
      // `offline`: il dubbio non è sul sito ma sulla rete, e la home lo dice invece di «Non trovo» (#2988).
      return { ok: true, resolves: stato !== 'non_esiste', ...(stato === 'senza_rete' ? { offline: true } : {}) };
    } catch (_) {
      return { ok: true, resolves: true };
    }
  });

  ipcMain.handle('shell:home', () => {
    try { return { ok: true, cwd: defaultCwd() }; } catch (_) { return { ok: false }; }
  });

  // Testo grezzo verso lo stdin del comando della casella, e di nessun altro (#892.6).
  ipcMain.on('shell:input', (event, { execId, text } = {}) => {
    const c = comandiInCorso.get(`${event.sender.id}:${execId}`);
    const s = shellSessions.get(event.sender.id);
    if (c && s) s.write(String(text == null ? '' : text), c.voce);
  });

  // Uccide la shell intera, non il solo comando: su Windows è l'unico modo di
  // interrompere in modo affidabile. Costo accettato: le variabili si perdono.
  // Un comando ancora in coda esce solo dalla coda: lo Stop sotto di lui non ferma quello che gira (#892.6).
  ipcMain.on('shell:abort', (event, { execId } = {}) => {
    const key = event.sender.id;
    const c = comandiInCorso.get(`${key}:${execId}`);
    const s = shellSessions.get(key);
    if (c && s && s.togli(c.voce)) { c.chiudi(); return; }
    for (const altro of [...comandiInCorso.values()]) if (altro.chi === key) altro.chiudi();
    if (s) { try { s.kill(); } catch (_) {} shellSessions.delete(key); }
  });

  // Solo la barra parla su questi canali, e agisce sulla sua finestra: mai su un'altra per ripiego (#1527).
  const winFor = (event) => finestraDellaBarra(event.sender);
  function contaPaginaDallaBarra(url, win) {
    const T = globalThis.SN_CONTATORI_STRADE;
    const incognito = !!win._filoIncognito;
    Strade.misura('pagina', url, 'barra', { finestra: win._filoTabs, incognito });
    const azione = T && T.AZIONE_DELLA_PAGINA[T.paginaDi(url)];
    if (azione) Strade.misura('azione', azione, 'barra', { incognito });
  }
  // I gesti della barra delle schede sono azioni contate (#1461): fino alla pagina visibile e caricata.
  const gesto = (win, azione, fn) => AzioniContate.azione(azione, fn, { incognito: !!(win && win._filoIncognito) });
  // `via` (#1468): la shell dice se la scheda nuova viene dal suo pulsante o dal tasto.
  // Le stesse strade della fila a schermo intero (tabs/gestiFila.js); «aperta da Filo» lo dice solo la barra di Filo.
  ipcMain.handle('tabs:open', (event, { url, via } = {}) => {
    const win = winFor(event);
    if (!win || !win._filoTabs) return { ok: false };
    return { ok: true, id: GestiFila.apri(win._filoTabs, url, via) };
  });
  ipcMain.handle('tabs:close', (event, { id, via } = {}) => {
    const win = winFor(event);
    if (win?._filoTabs) GestiFila.chiudi(win._filoTabs, id, via);
    return { ok: true };
  });
  ipcMain.handle('tabs:activate', (event, { id }) => {
    const win = winFor(event);
    if (win?._filoTabs) win._filoTabs.activate(id);
    return { ok: true };
  });
  ipcMain.handle('tabs:navigate', (event, { id, url }) => {
    const win = winFor(event);
    if (win?._filoTabs) gesto(win, 'address-bar', () => win._filoTabs.navigate(id, url));
    return { ok: true };
  });
  ipcMain.handle('tabs:move', (event, { id, toIndex } = {}) => {
    const win = winFor(event);
    const moved = win?._filoTabs ? gesto(win, 'reorder-tabs', () => win._filoTabs.moveTab(id, toIndex)) : false;
    return { ok: true, moved };
  });
  ipcMain.handle('tabs:reserve-top', (event, { px }) => {
    const win = winFor(event);
    if (win?._filoTabs) win._filoTabs.setTopInset(px);
    return { ok: true };
  });
  // Fuori dalla home la shell nasconde la barra indirizzi: la vista della
  // scheda deve risalire a coprire lo spazio, o resta una striscia vuota.
  ipcMain.handle('tabs:set-chrome-compact', (event, { on } = {}) => {
    const win = winFor(event);
    if (win?._filoTabs) win._filoTabs.setChromeCompact(!!on);
    return { ok: true };
  });
  ipcMain.handle('tabs:back', (event, { id }) => {
    const win = winFor(event);
    if (win?._filoTabs) gesto(win, 'navigate-back-forward', () => win._filoTabs.goBack(id));
    return { ok: true };
  });
  ipcMain.handle('tabs:forward', (event, { id }) => {
    const win = winFor(event);
    if (win?._filoTabs) gesto(win, 'navigate-back-forward', () => win._filoTabs.goForward(id));
    return { ok: true };
  });
  ipcMain.handle('tabs:reload', (event, { id, via } = {}) => {
    const win = winFor(event);
    if (via === 'scorciatoia' && win && finestraDellaBarra(event.sender)) Strade.misura('azione', 'reload', via, { incognito: !!win._filoIncognito });
    if (win?._filoTabs) gesto(win, 'reload', () => win._filoTabs.reload(id));
    return { ok: true };
  });
  // `muted` assente = toggle.
  ipcMain.handle('tabs:set-muted', (event, { id, muted } = {}) => {
    const win = winFor(event);
    if (win?._filoTabs) {
      if (muted === undefined) win._filoTabs.toggleMute(id);
      else win._filoTabs.setMuted(id, muted);
    }
    return { ok: true };
  });
  ipcMain.handle('tabs:ascolto', (event, { id, comando } = {}) => {
    const tab = winFor(event)?._filoTabs?.tabs.find((t) => t.id === id);
    if (!['alterna', 'indietro3', 'avanti'].includes(comando)) return { ok: false };
    return { ok: require('./services/lettoreAudioAscolto').comandaScheda(tab, comando) };
  });
  ipcMain.handle('tabs:duplicate', async (event, { id } = {}) => {
    const win = winFor(event);
    if (!win?._filoTabs) return { ok: false };
    const newId = await win._filoTabs.duplicateTab(id);
    return { ok: !!newId, id: newId };
  });
  // #2086 — solo la cornice: il menu della linguetta e il tasto «Sblocca e chiudi» dell'avviso.
  ipcMain.handle('tabs:blocca', (event, { id, on, chiudi } = {}) => {
    const win = finestraDellaBarra(event.sender);
    const tm = win && win._filoTabs;
    if (!tm || !tm.tabs.some((t) => t.id === id)) return { ok: false };
    if (chiudi === true) {
      gesto(win, 'close-tab', () => tm.closeTab(id, { via: 'tasto_destro_scheda', sblocca: true }));
      return { ok: true, chiusa: true };
    }
    const bloccata = tm.bloccaScheda(id, on === true);
    return { ok: bloccata !== null, bloccata };
  });
  // Ctrl/Cmd+Shift+T e Ctrl/Cmd+L con la barra a fuoco (#1476): solo la cornice. `via: 'menu'`: le voci dei menu
  // della linguetta e del «+» (#1695), che non sono il tasto.
  ipcMain.handle('tabs:riapri-chiusa', async (event, { via } = {}) => {
    const win = finestraDellaBarra(event.sender);
    if (!win) return { ok: false };
    const tasto = via === 'menu' ? '' : 'ctrl_shift_t';
    return { ok: !!(await gesto(win, 'reopen-closed-tab', () => win._filoTabs.riapriChiusa({ tasto }))) };
  });
  ipcMain.handle('tabs:ci-sono-chiuse', async (event) => {
    const win = finestraDellaBarra(event.sender);
    return !!(win && await win._filoTabs.ciSonoChiuse());
  });
  ipcMain.handle('tabs:scrivi-indirizzo', async (event) => {
    const win = finestraDellaBarra(event.sender);
    if (!win) return { ok: false };
    await gesto(win, 'address-bar', () => win._filoTabs.vaiAScrivereUnIndirizzo({ tasto: 'ctrl_l' }));
    return { ok: true };
  });
  ipcMain.handle('tabs:help', (event, { id } = {}) => {
    const win = winFor(event);
    if (win?._filoTabs) {
      // L'Aiuto aperto su una scheda precisa (gli spec lo aprono così); sotto l'avviso del sito è la domanda dell'avviso.
      const tm = win._filoTabs;
      const tab = tm.tabs.find((t) => t.id === id);
      const incognito = !!win._filoIncognito;
      Strade.misura('azione', 'help', 'menu_scheda', { incognito });
      if (tab) Strade.misura('aiuto', tm.avvisoSito && tm.avvisoSito.coperta() === tab ? 'avviso_sito' : 'menu_scheda', { incognito });
    }
    if (win?._filoTabs) gesto(win, 'help-sidebar', () => win._filoTabs.openHelp(id));
    return { ok: true };
  });
  ipcMain.handle('tabs:set-active-visible', (event, { visible } = {}) => {
    const win = winFor(event);
    if (win?._filoTabs) win._filoTabs.setActiveVisible(visible !== false);
    return { ok: true };
  });
  ipcMain.handle('tabs:snapshot', (event) => {
    const win = winFor(event);
    if (!win?._filoTabs) return { activeId: null, tabs: [] };
    return win._filoTabs.snapshot();
  });
  require('./services/microfonoDiFilo').registra({ ipcMain: elettrone.ipcMain, BrowserWindow });
  const audioSchede = require('./services/audioSchede');
  ipcMain.handle('filo:volume-lettore', audioSchede.lettore);
  ipcMain.handle('filo:volume-uscite', audioSchede.apreUscite);
  ipcMain.on('filo:volume-legge', audioSchede.leggePagina);
  ipcMain.on('filo:volume-fatto', audioSchede.fatto);
  // Solo la cornice risponde a una domanda di permesso: è l'unico posto dove l'ha vista l'utente (#591.1).
  ipcMain.handle('tabs:permesso-risposta', (event, { id, si, fonte, unaVolta } = {}) => {
    if (!finestraDellaBarra(event.sender) || !id) return { ok: false };
    return { ok: require('./services/permessiPagine').rispondi(String(id), si === true, typeof fonte === 'string' ? fonte.slice(0, 200) : undefined, { unaVolta: unaVolta === true }) };
  });
  // Le scelte ricordate per il sito di una scheda: il suo menu le mostra e le toglie (#591.1).
  const paginaDiScheda = (event, id) => {
    const t = winFor(event)?._filoTabs?.tabs?.find((x) => x.id === id);
    const wc = t && t.view && t.view.webContents;
    return wc && !wc.isDestroyed() ? wc : null;
  };
  ipcMain.handle('tabs:permessi', (event, { id } = {}) => {
    const wc = paginaDiScheda(event, id);
    if (!wc) return { scelte: [] };
    const Permessi = require('./services/permessiPagine');
    const { origine, scelte } = Permessi.scelteDi(wc);
    const riga = ({ parte, si, riquadro }) => (riquadro ? { parte, si, riquadro, sito: Permessi.sitoDaMostrare(riquadro) } : { parte, si });
    return { scelte: scelte.map(riga), ...(origine ? Permessi.nomeDaMostrare(origine) : {}) };
  });
  // `parte`: la riga cliccata nel menu della scheda toglie quella scelta sola (#2087); `riquadro`: quella di un riquadro.
  ipcMain.handle('tabs:permessi-dimentica', (event, { id, parte, riquadro } = {}) => {
    const wc = paginaDiScheda(event, id);
    // Intera, senza accorciarla: quella di una cartella porta il percorso (#1069.2), e accorciata non trova più niente.
    const una = typeof parte === 'string' && parte ? parte : undefined;
    const di = typeof riquadro === 'string' && riquadro ? riquadro : null;
    return wc ? require('./services/permessiPagine').dimentica(wc, una, di) : { tolte: 0, cera: false };
  });
  // Il pulsante dell'avviso «Vuoi aprire Zoom?» (tabs.js, chiediAppDaFilo): solo dalla cornice, e col numero dell'avviso.
  ipcMain.handle('tabs:apri-app', (event, { id } = {}) => {
    const win = winFor(event);
    if (!win?._filoTabs || typeof id !== 'string') return { ok: false };
    return { ok: win._filoTabs.apriAppChiesta(id) };
  });
  ipcMain.handle('tabs:open-blocked-popup', (event, { url, apriComunque, daScheda } = {}) => {
    const win = winFor(event);
    if (!win?._filoTabs || !url) return { ok: false };
    // Scavalcare la lista lo chiede solo la shell, dove stanno la notifica «Sito bloccato» e la chip dei popup (#590).
    const shell = event.sender === win.webContents;
    win._filoTabs.openBlockedPopup(url, {
      apriComunque: apriComunque === true && shell,
      daScheda: shell && typeof daScheda === 'string' ? daScheda : null,
    });
    return { ok: true };
  });
  // Proxy di UNA scheda sola: nella UI è "Apri da un altro paese".
  ipcMain.handle('tabs:set-proxy', async (event, { id, country, tier } = {}) => {
    const win = winFor(event);
    if (!win?._filoTabs) return { ok: false, error: 'no_tab' };
    return require('./services/registroCambi').con({ via: 'interfaccia', dove: 'menu-scheda' }, () => win._filoTabs.setTabProxy(id, country, { tier }));
  });
  ipcMain.handle('tabs:clear-proxy', (event, { id } = {}) => {
    const win = winFor(event);
    if (!win?._filoTabs) return { ok: false, error: 'no_tab' };
    return require('./services/registroCambi').con({ via: 'interfaccia', dove: 'menu-scheda' }, () => win._filoTabs.clearTabProxy(id));
  });
  // #759 — «Resta connesso qui» dal menu della scheda (id) o dalla proposta dopo un accesso (sito). Solo dalla
  // shell e solo nel profilo normale: l'incognito non ha jar persistenti.
  ipcMain.handle('tabs:resta-connesso', async (event, { id, on, sito } = {}) => {
    const win = finestraDellaBarra(event.sender);
    if (!win || win._filoIncognito || !win._filoTabs) return { ok: false, error: 'forbidden' };
    const dove = sito ? 'proposta-accesso' : 'menu-scheda';
    return require('./services/registroCambi').con({ via: 'interfaccia', dove },
      () => win._filoTabs.restaConnesso({ tabId: id, sito: typeof sito === 'string' ? sito : null, on: !!on }));
  });
  // #756.1 — «Dimentica questo sito adesso» dal menu della scheda. Solo dalla shell, che è dell'utente.
  ipcMain.handle('tabs:dimentica-sito', async (event, { id } = {}) => {
    const win = finestraDellaBarra(event.sender);
    if (!win || !win._filoTabs) return { ok: false, error: 'forbidden' };
    return win._filoTabs.dimenticaSito(id, { chiedi: true });
  });
  // #2876 — l'osservazione di una scheda, accesa o spenta dal menu o dall'occhio della linguetta. Solo dalla shell.
  ipcMain.handle('tabs:osserva', async (event, { id } = {}) => {
    const win = finestraDellaBarra(event.sender);
    if (!win || !win._filoTabs) return { ok: false, error: 'forbidden' };
    const tab = win._filoTabs.tabs.find((t) => t.id === id);
    if (!tab) return { ok: false, motivo: 'La scheda non c\'è più.' };
    const Osserva = require('./services/osservaScheda');
    if (tab.osservata) return { ...(await Osserva.spegni(id)), acceso: false };
    return { ...(await Osserva.accendi(id)), acceso: true };
  });
  // #2984 — in un'app di messaggi, quali chat: { modo: 'aperta' | 'tutte' } o { aggiungi | togli: nome }. Solo dalla
  // shell; accende se la scheda non era osservata.
  ipcMain.handle('tabs:osserva-chat', async (event, { id, op } = {}) => {
    const win = finestraDellaBarra(event.sender);
    if (!win || !win._filoTabs) return { ok: false, error: 'forbidden' };
    if (!win._filoTabs.tabs.some((t) => t.id === id)) return { ok: false, motivo: 'La scheda non c\'è più.' };
    const o = op && typeof op === 'object' ? op : {};
    const nome = (k) => (typeof o[k] === 'string' ? o[k].slice(0, 200) : '');
    const scelta = o.modo === 'tutte' || o.modo === 'aperta' ? { modo: o.modo }
      : nome('aggiungi') ? { aggiungi: nome('aggiungi') } : nome('togli') ? { togli: nome('togli') } : null;
    if (!scelta) return { ok: false, error: 'bad_args' };
    const r = await require('./services/osservaScheda').accendi(id, { scelta });
    return { ...r, acceso: !r.spenta };
  });
  ipcMain.handle('tabs:osserva-info', async (event, { id } = {}) => {
    const win = finestraDellaBarra(event.sender);
    if (!win || !win._filoTabs) return null;
    return require('./services/osservaScheda').infoChat(id);
  });
  // #754 — dal menu della scheda: rivedere i banner dei cookie su questo sito (show) o ridarli a Filo.
  // Solo dalla shell: scrive le impostazioni.
  ipcMain.handle('tabs:cookie-banners', async (event, { id, show } = {}) => {
    const win = finestraDellaBarra(event.sender);
    if (!win) return { ok: false, error: 'forbidden' };
    // In incognito l'elenco dei siti si scrive nella memoria della sessione, non sul disco.
    const run = () => require('./services/registroCambi').con({ via: 'interfaccia', dove: 'menu-scheda' }, () => win._filoTabs.setCookieBanners(id, !!show));
    return win._filoIncognito ? DiskStorage.runIncognito(run) : run();
  });
  // Stato per il menu della shell: la voce compare solo se un endpoint è
  // configurato; defaultCountry = ultima location usata, altrimenti il default.
  ipcMain.handle('tabs:proxy-status', async () => {
    const ProxyTab = require('./services/proxyTab');
    let settings = null;
    try { settings = await globalThis.SN_STORAGE?.getSettings?.(); } catch (_) {}
    const p = (settings && settings.proxy) || {};
    return {
      configured: ProxyTab.isConfigured(settings),
      locations: ProxyTab.LOCATIONS,
      defaultCountry: ProxyTab.normalizeCountry(p.lastCountry)
        || ProxyTab.normalizeCountry(p.defaultCountry) || 'us',
    };
  });

  // `prepara`: il nome del menu di cui preparare la voce più usata (#1129); solo dalla barra, che lo nomina.
  ipcMain.handle('shell:popup-menu', (event, { entries, x, y, prepara } = {}) => {
    const win = winFor(event);
    if (!win?._filoTabs) return { ok: false };
    const menu = prepara === 'impostazioni' && finestraDellaBarra(event.sender) ? prepara : '';
    showPopupMenu(win, entries, x, y, (value) => {
      if (menu && typeof value === 'string' && /^filo:/i.test(value)) {
        VociMenuUsate.servizio().conta(menu, globalThis.SN_URL_NAV.canonicalizeFiloUrl(value), { incognito: !!win._filoIncognito });
      }
      // `@action:` torna al renderer che l'ha chiesto, tutto il resto è un url.
      if (typeof value === 'string' && value.startsWith('@action:')) {
        try { event.sender.send('shell:menu-action', value.slice('@action:'.length)); } catch (_) {}
      } else if (value) {
        // I menu App e Impostazioni stanno nella barra laterale: una pagina di Filo scelta lì parte dalla barra (#1468).
        if (/^filo:/i.test(value) && finestraDellaBarra(event.sender)) contaPaginaDallaBarra(value, win);
        // La voce di un menu si sceglie solo col clic o col tasto dell'utente.
        win._filoTabs.openTab(value, finestraDellaBarra(event.sender) ? { origine: { tipo: 'filo', gesto: true } } : {});
      }
    });
    if (menu) win._filoTabs.preparaDalMenu(menu, entries);
    return { ok: true };
  });

  // ─── avvisi della barra (sopra le WebContentsView, #588.5) ────────────────
  // Solo la shell della finestra manda la sua pila: una scheda non deve poter disegnare lì.
  ipcMain.on('avvisi:stato', (event, stato) => {
    const win = finestraDellaBarra(event.sender);
    if (win && win._filoTabs.avvisi) win._filoTabs.avvisi.aggiorna(stato);
  });
  // #2390 — con Filo non davanti l'avviso della shell diventa una notifica del sistema; se non può, resta nella finestra.
  const AvvisoSistema = require('./services/avvisoSistema');
  AvvisoSistema.avvia();
  ipcMain.handle('avvisi:davanti', () => AvvisoSistema.davanti());
  ipcMain.handle('avvisi:sistema', (event, d) => {
    const win = finestraDellaBarra(event.sender);
    if (!win || !d || typeof d !== 'object') return false;
    const testo = (v) => (typeof v === 'string' ? v : '');
    return AvvisoSistema.mostra(win, { uid: testo(d.uid).slice(0, 80), testo: testo(d.testo), titolo: testo(d.titolo), chiave: testo(d.chiave).slice(0, 200) });
  });

  // ─── conferme di Filo chieste da un sito (sopra la sua scheda, #592.6) ───────
  ipcMain.handle('filo:conferma', (event, richiesta) => chiediConferma(event, richiesta));
  ipcMain.on('filo:conferma-ritira', (event, d) => ritiraConferma(event, d));

  // ─── barra laterale (#871) ────────────────────────────────────────────────
  // Solo la shell della propria finestra: tema e profilo che mostra, e la maniglia.
  const barraDellaShell = (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed() || win.webContents !== event.sender) return null;
    return win._filoTabs?.barra || null;
  };
  ipcMain.on('barra:dalla-shell', (event, dati) => { barraDellaShell(event)?.dallaShell(dati); });
  // La maniglia non è una strada contata, la voce del tasto destro sulla fila sì (#2097).
  ipcMain.on('barra:commuta', (event, dati) => { barraDellaShell(event)?.commuta('clic', dati?.via === 'tasto_destro_altro' ? dati.via : ''); });
  ipcMain.on('barra:chiudi', (event) => { barraDellaShell(event)?.chiudi(); });
  ipcMain.on('barra:menu-maniglia', (event, dati) => { barraDellaShell(event)?.menuDellaManiglia(dati); });

  // ─── tooltip custom (sopra le WebContentsView) ───────────────────────────
  ipcMain.on('shell:tooltip-show', (event, { text, x, y }) => {
    const win = winFor(event);
    if (!win) return;
    showTooltip(win, String(text || ''), Number(x) || 0, Number(y) || 0);
  });
  ipcMain.on('shell:tooltip-hide', () => hideTooltip());

  // ─── puntatore fuori dal documento della barra (#428) ────────────────────
  // In coordinate della barra (px CSS), per dirle se è ancora sulla fila delle schede.
  ipcMain.handle('shell:puntatore', (event) => {
    const win = finestraDellaBarra(event.sender);
    return require('./puntoNellaBarra').nellaBarra(require('electron').screen.getCursorScreenPoint(), win);
  });

  // #3059 — le zone della fila che si cliccano, per riconoscere un clic che il sistema ha dato alla cornice.
  ipcMain.on('shell:rettangoli-schede', (event, dati) => {
    const win = finestraDellaBarra(event.sender);
    if (win) require('./clicNellaCornice').zone(win, dati);
  });

  // #430 — solo la barra della finestra chiede la carta, e solo per le sue schede.
  ipcMain.on('anteprima:mostra', (event, dati) => {
    const win = finestraDellaBarra(event.sender);
    if (win) CartaAnteprima.mostra(win, dati);
  });
  ipcMain.on('anteprima:prepara', (event) => {
    const win = finestraDellaBarra(event.sender);
    if (win) CartaAnteprima.prepara(win);
  });
  ipcMain.on('anteprima:nascondi', (event, dati) => {
    const win = finestraDellaBarra(event.sender);
    if (win) CartaAnteprima.nascondi(win, { clic: !!(dati && dati.clic === true) });
  });

  // ─── disegno annotazione sulla barra in alto (shell) ─────────────────────
  // La shell ci dice se c'è un disegno sulla sua barra: lo rilanciamo ai content
  // script (box feedback) così "Cancella disegno" compare anche quando si è
  // disegnato SOLO sulla barra e l'invio allega lo screenshot annotato.
  ipcMain.on('shell:feedback-draw-state', (event, { has } = {}) => {
    try {
      // Il disegno è dell'utente sulla barra: solo con questo un sito ne riceve la foto (impostazioniPerOrigine.js).
      const w = finestraDellaBarra(event.sender);
      if (w) w._filoDisegnoSullaBarra = Boolean(has);
      const { MSG } = globalThis.SN_MSG;
      broadcastToTabs({ type: MSG.FEEDBACK_DRAW_STATE, topbar: !!has });
    } catch (_) {}
  });

  ipcMain.handle('window:minimize', (event) => {
    const win = winFor(event); if (win) win.minimize();
    return { ok: true };
  });
  ipcMain.handle('window:toggle-maximize', (event) => {
    const win = winFor(event); if (win) ComandiFinestra.alterna(win);
    return { ok: true };
  });
  ipcMain.handle('window:close', (event) => {
    ComandiFinestra.esegui(winFor(event), 'close');
    return { ok: true };
  });
  // #2097 — dal tasto destro sulla fila: la finestra normale (dall'incognito) e l'uscita, come la barra dei menu.
  ipcMain.handle('window:open-normal', (event) => ComandiFinestra.esegui(winFor(event), 'normal_window'));
  ipcMain.handle('window:quit', (event) => ComandiFinestra.esegui(winFor(event), 'quit'));

  // Require pigro: window.js richiede questo file, e al boot sarebbe un ciclo.
  ipcMain.handle('window:open-incognito', () => {
    try {
      const { createIncognitoWindow } = require('./window');
      createIncognitoWindow();
      return { ok: true };
    } catch (err) {
      console.error('[Filo IPC] open-incognito', err);
      return { ok: false, error: err.message || String(err) };
    }
  });
}

async function openInternalPage(name) {
  // La prima finestra può essere una figlia (tooltip, menu) senza schede: si
  // cerca quella che le possiede. Stessa cura di filoWin() in handlers.js.
  const wins = BrowserWindow.getAllWindows();
  const win = wins.find((w) => w._filoTabs) || wins[0];
  if (!win || !win._filoTabs) return;
  const url = `filo://${name}/${name}.html`;
  win._filoTabs.openTab(url);
}

// Quello che una pagina nella chat chiede (#2385) parte come una richiesta della home che la contiene: la sua finestra,
// il suo incognito, la sua provenienza nel registro dei cambi.
function comeDallaPagina(host) {
  const info = senderInfo({ sender: host, senderFrame: host.mainFrame });
  const esegui = (fn) => {
    const run = () => require('./services/registroCambi').con(provenienzaDi(info), fn);
    return info.isIncognito ? DiskStorage.runIncognito(run) : run();
  };
  return { sender: info, esegui };
}

module.exports = { registerIpcHandlers, openInternalPage, comeDallaPagina };
