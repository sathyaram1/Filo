// Handler di dominio: rilevamento siti pericolosi e cookie/consenso.
// Il verdetto safebrowse vive nel TabManager (per scheda: bypass e chiusura); i pulsanti dell'avviso non passano di
// qui ma dalla sua vista (src/main/avvisoSito.js): una pagina non può confermarsi da sola.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG, winOf } = ctx;
  const Storage = globalThis.SN_STORAGE;

  on(MSG.SAFEBROWSE_GET, async (msg, sender, origin) => {
    const win = winOf(sender);
    const tabId = sender?.tab?.id;
    if (!win || !win._filoTabs || !tabId) return { ok: true, level: 'safe', message: null };
    const SB = globalThis.SN_SAFEBROWSE;
    const insecureForm = SB ? SB.moduloInChiaro(msg, sender?.frame) : !!msg.insecureForm;
    const ctxPage = { hasPassword: !!msg.hasPassword, hasPayment: !!msg.hasPayment, insecureForm, chiaveApi: !!msg.chiaveApi };
    // #758 — un campo password nella PAGINA (non in un riquadro, che nominerebbe un sito non suo) è una pagina di
    // accesso: il sito vale quello della scheda.
    if (msg.hasPassword) {
      const top = sender.wc && !sender.wc.isDestroyed() && sender.wc.mainFrame;
      const suo = top && sender.frame && sender.frame.frameTreeNodeId === top.frameTreeNodeId;
      if (suo) { try { require('../cookieIncorporati').paginaDiAccesso(sender.tab.url, { forte: true }); } catch (_) {} }
    }
    return win._filoTabs.safebrowseGet(tabId, msg.url || origin, ctxPage);
  });

  // #965 — i link della pagina della scheda (un riquadro no: i suoi link si giudicano al clic). Un link lunghissimo resta
  // fuori dall'esame anticipato, non dall'avviso: al clic si giudica comunque.
  on(MSG.SAFEBROWSE_LINKS, async (msg, sender) => {
    const win = winOf(sender);
    const tabId = sender?.tab?.id;
    const top = sender?.wc && !sender.wc.isDestroyed() && sender.wc.mainFrame;
    const suo = top && sender.frame && sender.frame.frameTreeNodeId === top.frameTreeNodeId;
    if (!win || !win._filoTabs || !tabId || !suo) return { ok: false };
    const urls = msg && Array.isArray(msg.urls) ? msg.urls : null;
    if (!urls) return { ok: false, error: 'formato' };
    const max = globalThis.SN_SAFEBROWSE?.links?.LOTTO_MAX || 500;
    if (urls.length > max) return { ok: false, error: 'troppi', max };
    return win._filoTabs.safebrowseLinks(tabId, urls.filter((u) => typeof u === 'string' && u.length <= 16384));
  });

  // Un campo password o carta a schermo, nella pagina o in un suo riquadro: vale per la pagina della scheda, che dà il
  // main (sender.url), mai il riquadro. Chi si dichiara delicato può solo mandare meno ai modelli (#1004).
  on(MSG.CAMPI_DELICATI, async (msg, sender) => {
    const win = winOf(sender);
    if (!win || !win._filoTabs || !sender?.tab?.id || !sender.url) return { ok: false };
    if (!msg || !(msg.hasPassword || msg.hasPayment)) return { ok: true };
    globalThis.SN_DELICATE?.mostraCampi?.(sender.wc, sender.url);
    await globalThis.SN_DELICATE?.segnaCampi(sender.url, { incognito: !!win._filoTabs.incognito })?.catch?.(() => {});
    return { ok: true };
  });

  on(MSG.SAFEBROWSE_GIUDIZIO_STATO, soloFilo(async () => {
    const SB = globalThis.SN_SAFEBROWSE;
    return { ok: true, ...(SB && SB.controllaFermo ? await SB.controllaFermo() : { fermo: false }) };
  }));

  on(MSG.PAGINE_DELICATE_CAMPI, soloFilo(async () => {
    const D = globalThis.SN_DELICATE;
    const PD = globalThis.SN_PAGINE_DELICATE;
    const segnati = D ? await D.elencoCampi() : [];
    const tolti = PD ? PD.nonDelicati(await Storage.getSettings()) : [];
    const siti = [...new Set([...segnati, ...tolti])].sort().map((sito) => ({ sito, tolto: tolti.includes(sito) }));
    return { ok: true, siti };
  }));

  // Il sito è quello della scheda, non uno detto dalla pagina; un riquadro non conta (l'accesso vale nella scheda sua).
  on(MSG.ACCESSO_CREDENZIALI, async (msg, sender) => {
    const top = sender && sender.wc && !sender.wc.isDestroyed() && sender.wc.mainFrame;
    const suo = top && sender.frame && sender.frame.frameTreeNodeId === top.frameTreeNodeId;
    if (!suo || !sender.tab || !sender.tab.url) return { ok: false };
    try { require('../cookieIncorporati').credenziali(sender.tab.url); } catch (_) {}
    return { ok: true };
  });

  // La home aperta dal tasto destro sull'avviso del sito pericoloso prende la domanda o la segnalazione che il main le
  // ha lasciato (#813.5). Solo pagine di Filo: un sito non deve poter leggere né consumare la richiesta.
  on(MSG.CASA_RICHIESTA, soloFilo(async (msg, sender) => {
    const win = winOf(sender);
    const tabId = sender?.tab?.id;
    if (!win || !win._filoTabs || !tabId) return { ok: true, richiesta: null };
    return { ok: true, richiesta: win._filoTabs.richiestaCasa(tabId) };
  }));

  // #967 — un sito entra fra quelli fidati solo col nome che ne ricava il main (`indirizzo`); ne escono le voci dette.
  // In incognito non entra niente: la scelta resta nella scheda.
  on(MSG.SITI_FIDATI_IMPOSTA, soloFilo(async (msg, sender) => {
    const Fidati = require('../sitiFidati');
    const win = winOf(sender);
    if (msg && msg.fidato === true) {
      const SB = globalThis.SN_SAFEBROWSE;
      const voce = SB && typeof msg.indirizzo === 'string' ? SB.voceFidata(msg.indirizzo.slice(0, 2048)) : null;
      if (!voce) return { ok: false, code: 'sito', error: 'Non è l\'indirizzo di un sito' };
      return Fidati.fidati(voce, { win: msg.avvisa === true ? win : null, incognito: !!(sender && sender.isIncognito) });
    }
    const voci = Array.isArray(msg && msg.voci) ? msg.voci.filter((v) => typeof v === 'string').slice(0, 500) : [];
    return { ok: true, ...(await Fidati.cambia({ togli: voci })) };
  }));

  // Geo-block accettato: instrada la tab dal paese indicato; il tabId arriva dal sender.
  on(MSG.GEO_PROPOSE_ACCEPT, async (msg, sender, origin) => {
    const win = winOf(sender);
    const tabId = sender?.tab?.id;
    if (!win || !win._filoTabs || !tabId) return { ok: false };
    return win._filoTabs.geoProposeAccept(tabId, msg.country, { soloProposta: require('./origine').daUnSito(origin, sender) });
  });

  // Geo-block: proposta rifiutata o chiusa → non riproporla per questo dominio nel tab.
  on(MSG.GEO_PROPOSE_DISMISS, async (msg, sender, origin) => {
    const win = winOf(sender);
    const tabId = sender?.tab?.id;
    if (!win || !win._filoTabs || !tabId) return { ok: false };
    return win._filoTabs.geoProposeDismiss(tabId, msg.url || origin);
  });

  // La pagina Sicurezza mostra il riquadro «da un altro paese» solo se la funzione
  // esiste: la stessa domanda che fanno il tasto destro e la chat (#771).
  on(MSG.PROXY_STATUS, soloFilo(async () => {
    const ProxyTab = require('../proxyTab');
    let settings = null;
    try { settings = await Storage.getSettings(); } catch (_) {}
    return { ok: true, configured: ProxyTab.isConfigured(settings), providerHost: ProxyTab.providerHost(settings) };
  }));

  // Il content script di ogni frame chiede cosa fare sulla pagina. Aperto ai siti di proposito (vedi messages.js):
  // la modalità e le regole sono le stesse per tutti, e il sito vale quello della scheda, non quello del riquadro.
  on(MSG.COOKIES_CONFIG, async (msg, sender, origin) => {
    const Cookies = require('../cookies');
    const settings = await Storage.getSettings();
    const mode = Cookies.getMode(settings);
    if (mode === Cookies.MODES.MANUAL) return { ok: true, mode };
    const topUrl = String((sender && sender.url) || origin || '');
    const win = winOf(sender);
    const hold = !!(win && win._filoTabs && sender.tab && win._filoTabs.cookieHold(sender.tab.id));
    const off = hold || Cookies.isBannerSiteIn(Cookies.getBannerSites(settings), topUrl);
    // Dove la rete devia gli embed di YouTube (#755) la pagina non li riscrive: ricaricherebbe un riquadro già partito.
    let rete = false;
    try { rete = Cookies.deviaInRete(sender && sender.wc && sender.wc.session); } catch (_) {}
    const res = { ok: true, mode, off, topUrl, rete };
    if (off) return res;
    res.seen = win && win._filoTabs ? win._filoTabs.cookieSeen(topUrl) : null;
    res.index = require('../consentRules').detectIndex(topUrl);
    if (msg && msg.frame !== 'sub') {
      let host = '';
      try { host = new URL(topUrl).hostname; } catch (_) {}
      res.cosmetic = host ? require('../cookieBanners').forHost(host) : null;
    }
    return res;
  });

  on(MSG.COOKIES_SITES, async (msg, sender, origin) => {
    if (!String(origin || '').startsWith('filo://')) return { ok: false, error: 'forbidden' };
    const win = winOf(sender);
    if (!win || !win._filoTabs) return { ok: true, sites: [] };
    return { ok: true, sites: win._filoTabs.cookieSites() };
  });

  on(MSG.COOKIES_RULE, async (msg) => {
    const rule = require('../consentRules').getRule(msg && msg.name);
    return rule ? { ok: true, rule } : { ok: false };
  });

  on(MSG.COOKIES_BANNER_TOKENS, async (msg, sender, origin) => {
    let host = '';
    try { host = new URL(String((sender && sender.url) || origin || '')).hostname; } catch (_) {}
    if (!host) return { ok: false };
    const clean = (arr) => (Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.length <= 120) : []);
    return { ok: true, selectors: require('../cookieBanners').matchTokens(host, clean(msg && msg.ids), clean(msg && msg.classes)) };
  });

  // Il riquadro che l'ha detto può stare più giù nell'albero: la pagina vede solo il suo figlio diretto.
  on(MSG.COOKIES_FRAME_BANNER, async (msg, sender) => {
    const wc = sender && sender.wc;
    const frame = sender && sender.frame;
    const top = wc && !wc.isDestroyed() && wc.mainFrame;
    const same = (a, b) => a === b || !!(a && b && a.frameTreeNodeId === b.frameTreeNodeId);
    if (!top || !frame || same(frame, top)) return { ok: false };
    let f = frame;
    while (f.parent && !same(f.parent, top)) f = f.parent;
    if (!f.parent) return { ok: false };
    try {
      top.send('filo:broadcast', { type: MSG.COOKIES_HIDE_FRAME, url: String(f.url || ''), origin: String(f.origin || '') });
    } catch (_) { return { ok: false }; }
    return { ok: true };
  });

  // La risposta arriva prima del clic: la foto la fa il mondo dei content script della pagina, e qui la si aspetta.
  on(MSG.COOKIES_ANSWER_BASE, async (msg, sender) => {
    const wc = sender && sender.wc;
    const top = wc && !wc.isDestroyed() && wc.mainFrame;
    if (!top || !sender.frame || sender.frame.frameTreeNodeId === top.frameTreeNodeId) return { ok: false };
    try {
      const fatta = await wc.executeJavaScriptInIsolatedWorld(require('../../../preload/mondo-esente').MONDO,
        [{ code: '!!(globalThis.SN_COOKIES_CS && globalThis.SN_COOKIES_CS.frameBase())' }]);
      return { ok: !!fatta };
    } catch (_) { return { ok: false }; }
  });

  on(MSG.COOKIES_ACCESSO, async (msg, sender) => {
    const win = winOf(sender);
    const tabId = sender && sender.tab && sender.tab.id;
    const top = sender && sender.wc && !sender.wc.isDestroyed() && sender.wc.mainFrame;
    if (!win || !win._filoTabs || !tabId || !top || !sender.frame) return { ok: false };
    return win._filoTabs.accessoTentato(tabId);
  });
  // #760 — il riquadro rotto dai cookie: servizio e pagina li ricava riquadriRotti.js dal mittente.
  on(MSG.RIQUADRO_COOKIE_SEGNALA, async (msg, sender) => require('../riquadriRotti').segnala(msg, sender));
  on(MSG.RIQUADRO_COOKIE_STATO, async (msg, sender) => require('../riquadriRotti').stato(sender));
  on(MSG.RIQUADRO_COOKIE_CAMBIA, async (msg, sender) => require('../riquadriRotti').cambia(msg, sender));
  on(MSG.RIQUADRO_COOKIE_RISPOSTA, async (msg, sender) => require('../riquadriRotti').risposta(msg, sender));

  on(MSG.COOKIES_OUTCOME, async (msg, sender) => {
    const win = winOf(sender);
    const tabId = sender && sender.tab && sender.tab.id;
    if (!win || !win._filoTabs || !tabId) return { ok: false };
    // La risposta del sito la guarda solo la pagina: un riquadro non sceglie quali cookie del sito togliere.
    if (msg && msg.outcome === 'answer') {
      const top = sender.wc && !sender.wc.isDestroyed() && sender.wc.mainFrame;
      if (!top || !sender.frame || sender.frame.frameTreeNodeId !== top.frameTreeNodeId) return { ok: false };
    }
    return win._filoTabs.cookieOutcome(tabId, msg && msg.outcome, msg);
  });
};
