// Rilevamento geo-block (livello 1 deterministico + livello 2 LLM) e regole d'azione (#151):
// retry via proxy, proposta inline, escalation. Spec: docs/proxy-per-tab-spec.md §4-§5.
// Mixin sul prototype di TabManager: `this` è l'istanza, come quando stava in tabs.js.

const ProxyTab = require('../services/proxyTab');
const GeoBlock = require('../services/geoBlock');
const GeoBlockRules = require('../services/geoBlockRules');
const ContatoriHomePagina = require('../services/contatoriHomePagina');
const TestoPagina = require('./testoPagina');

const geoBlockMethods = {
  // Qui solo rilevamento, segnale interno e azione (#151). Un segnale solo per navigazione:
  // vince la prima fonte che matcha (status > redirect > testo).

  _geoBlockDetected(tab, url, source, detail) {
    if (tab.geoBlock && tab.geoBlock.url === url) return; // già segnalato
    let host = '';
    try { host = new URL(url).hostname; } catch (_) {}
    tab.geoBlock = { url, host, source, detail, at: Date.now() };
    this._contaNavigazione((N) => N.geoRilevato(source));
    GeoBlock.emitDetected({ tabId: tab.id, url, host, source, detail, at: tab.geoBlock.at });
    // Il livello decisionale vive nello stesso TabManager che possiede il tab, quindi si chiama
    // diretto; il registro onDetected resta per i consumatori esterni. Mai bloccante.
    Promise.resolve().then(() => this._geoActOnDetected(tab)).catch(() => {});
  },

  // Dato un geo-block: retry silenzioso via datacenter, proposta inline se c'è un login
  // attivo, niente se il sito è flaggato; escalation a residenziale UNA volta (spec §5).
  async _geoActOnDetected(tab) {
    if (!tab || !tab.geoBlock) return;
    const host = tab.geoBlock.host || '';
    const url = tab.geoBlock.url || '';
    if (!host || !/^https?:\/\//i.test(url)) return;
    // L'utente ha già rifiutato la proposta per questo dominio nel tab: non
    // riproporre, non riprovare.
    this._geoState(tab);
    if (tab.geoDismissed.has(host)) return;

    // Stadio del retry per QUESTO host (geoBlockRules.STAGES).
    const gr = tab.geoRetry;
    const sameHost = gr && gr.host === host;
    if (sameHost && gr.stage === 'settled') return; // già gestito per questo host
    let stage = GeoBlockRules.STAGES.INITIAL;
    if (sameHost && gr.stage === 'datacenter_tried') stage = GeoBlockRules.STAGES.DATACENTER_FAILED_IPBLOCK;
    else if (sameHost && gr.stage === 'residential_tried') stage = GeoBlockRules.STAGES.RESIDENTIAL_FAILED;

    // Input reali della matrice.
    let settings = null;
    try { settings = await this._readSettings(); } catch (_) {}
    const proxyConfigured = ProxyTab.isConfigured(settings);
    const flaggedDangerous = tab.sbLevel === 'sospetto' || tab.sbLevel === 'pericoloso';
    let hasLoginCookies = false;
    try {
      const ses = tab.view && tab.view.webContents && tab.view.webContents.session;
      if (ses && ses.cookies) {
        const cookies = await ses.cookies.get({ url });
        hasLoginCookies = GeoBlockRules.hasLoginCookie(cookies);
      }
    } catch (_) {}

    const decision = GeoBlockRules.decideGeoAction({ flaggedDangerous, hasLoginCookies, proxyConfigured, stage });
    this._contaNavigazione((N) => N.geoDecisione(decision.reason));

    // Paese di destinazione: ultima location usata, altrimenti default, altrimenti USA.
    const p = (settings && settings.proxy) || {};
    const country = ProxyTab.normalizeCountry(p.lastCountry) || ProxyTab.normalizeCountry(p.defaultCountry) || 'us';
    const label = this._geoCountryLabel(country);

    if (decision.action === GeoBlockRules.ACTIONS.NONE) {
      tab.geoRetry = { host, stage: 'settled' };
      return;
    }

    if (decision.action === GeoBlockRules.ACTIONS.PROPOSE) {
      this._geoBroadcastPropose(tab, url, country, label);
      tab.geoRetry = { host, stage: 'settled' };
      return;
    }

    // SILENT_RETRY: riapri la tab proxata sul tier deciso. Se l'applicazione del
    // proxy fallisce del tutto (es. tier non configurato), non c'è retry: si propone.
    const tier = decision.tier;
    let res = { ok: false };
    try { res = await this.setTabProxy(tab.id, country, { tier, daSola: 'automazione' }); } catch (_) { res = { ok: false }; }
    if (res && res.ok) {
      // Informare, non chiedere (spec §5): toast discreto. La ri-rilevazione del
      // blocco dopo il reload proxato (se l'IP è bloccato) farà scattare l'escalation.
      this._geoToast(`Aperto da ${label}`);
      tab.geoRetry = { host, stage: tier === GeoBlockRules.TIERS.RESIDENTIAL ? 'residential_tried' : 'datacenter_tried' };
    } else {
      // Il proxy non si è potuto applicare: niente loop, si propone all'utente.
      this._geoBroadcastPropose(tab, url, country, label);
      tab.geoRetry = { host, stage: 'settled' };
    }
  },

  // Etichetta leggibile del paese; per quelli fuori dalla lista curata il codice maiuscolo,
  // perché il linguaggio naturale (#152) può chiederne altri.
  _geoCountryLabel(code) {
    const c = String(code || '').toLowerCase();
    const hit = (ProxyTab.LOCATIONS || []).find((l) => l.code === c);
    return hit ? hit.label : c.toUpperCase();
  },

  // Toast discreto nella shell ("Aperto da {paese}"): informa senza chiedere.
  _geoToast(text) {
    try { this.win.webContents.send('shell:toast', { text, opts: { tipo: 'aperta_da_paese' } }); } catch (_) {}
  },

  // Proposta inline al content script (login attivo, o retry esaurito): l'avviso dice che in
  // questa scheda non sarà loggato, perché il cookie jar è separato.
  _geoBroadcastPropose(tab, url, country, label) {
    const T = (globalThis.SN_MSG && globalThis.SN_MSG.MSG && globalThis.SN_MSG.MSG.GEO_PROPOSE) || 'geo_propose';
    try {
      tab.view.webContents.send('filo:broadcast', { type: T, url, country, countryLabel: label });
    } catch (_) {}
    tab._geoInAttesa = { country: String(country || '').toLowerCase() };
    // I contatori (#1473): la risposta, o la pagina che se ne va senza (tabs.js); mai il sito né il paese.
    if (!tab._proposte) tab._proposte = {};
    ContatoriHomePagina.misura('propostaMostrata', tab._proposte, 'apri_da_altro_paese', {
      chiave: url, incognito: !!(this.incognito || (this.win && this.win._filoIncognito)),
    });
  },

  _geoState(tab) {
    if (!tab.geoDismissed) tab.geoDismissed = new Set(); // host con proposta rifiutata
    return tab;
  },

  // L'utente ha accettato la proposta inline: instrada la tab dal paese indicato
  // (cookie jar separato → nella tab proxata non sarà loggato, come avvertito).
  // `soloProposta`: chi accetta è la pagina (#1527), e vale solo la proposta mostrata a quella scheda, per quel paese.
  async geoProposeAccept(tabId, country, { soloProposta = false } = {}) {
    const tab = this.tabs.find((t) => t.id === tabId);
    if (!tab) return { ok: false, error: 'no_tab' };
    const inAttesa = tab._geoInAttesa;
    if (soloProposta && !(inAttesa && inAttesa.country === String(country || '').toLowerCase())) return { ok: false, error: 'forbidden' };
    tab._geoInAttesa = null;
    // Accettando, l'host esce dallo stato "settled/dismissed": è una scelta esplicita.
    let host = '';
    try { host = tab.geoBlock ? tab.geoBlock.host : (tab.url ? new URL(tab.url).hostname : ''); } catch (_) {}
    this._geoState(tab);
    if (host) tab.geoDismissed.delete(host);
    tab.geoRetry = { host, stage: 'settled' }; // scelta presa: niente auto-escalation
    ContatoriHomePagina.misura('propostaRisposta', tab._proposte, 'apri_da_altro_paese', 'accettata');
    return this.setTabProxy(tabId, country);
  },

  // L'utente ha rifiutato/chiuso la proposta: non riproporla per questo dominio
  // nel tab (simmetrico al dismiss del banner "sospetto").
  geoProposeDismiss(tabId, url) {
    const tab = this.tabs.find((t) => t.id === tabId);
    if (!tab) return { ok: false, error: 'no_tab' };
    this._geoState(tab);
    tab._geoInAttesa = null;
    let host = '';
    try { host = url ? new URL(url).hostname : (tab.geoBlock ? tab.geoBlock.host : ''); } catch (_) {}
    if (host) tab.geoDismissed.add(host);
    tab.geoRetry = { host, stage: 'settled' };
    ContatoriHomePagina.misura('propostaRisposta', tab._proposte, 'apri_da_altro_paese', 'rifiutata');
    return { ok: true };
  },

  // Campiona titolo e testo visibile e applica i pattern noti. Best-effort, mai bloccante:
  // ricontrolla che la scheda non abbia navigato altrove nel frattempo. Il testo è la lettura del caricamento che
  // anche l'archivio usa (#1095); `nuova` per il campione ritardato.
  _geoTextCheck(tab, { nuova = false } = {}) {
    const wc = tab.view && tab.view.webContents;
    if (!wc || (wc.isDestroyed && wc.isDestroyed())) return;
    let url = '';
    try { url = wc.getURL() || ''; } catch (_) { return; }
    if (!/^https?:\/\//i.test(url)) return;
    if (tab.geoBlock && tab.geoBlock.url === url) return; // già rilevato
    try {
      TestoPagina.delCaricamento(tab, { nuova }).then((r) => {
        if (!r) return;
        // L'inizio della pagina com'è, non il principale prima: l'avviso sta spesso nel lettore sopra l'articolo.
        const txt = `${r.titolo}\n${r.inizio || r.testo}`;
        const hit = GeoBlock.matchText(txt);
        let current = '';
        try { current = wc.getURL() || ''; } catch (_) { return; }
        if (current !== url) return; // nel frattempo ha navigato altrove
        if (hit) { this._geoBlockDetected(tab, url, GeoBlock.SOURCES.TEXT, hit); return; }
        // Niente pattern deterministico: passa la coda ambigua al livello 2
        // (classificatore LLM). Best-effort, mai bloccante.
        this._geoLevel2Check(tab, url, txt);
      }).catch(() => {});
    } catch (_) {}
  },

  // Livello 2 del rilevamento geo-block (docs/proxy-per-tab-spec.md §4): per i casi
  // che i pattern deterministici non risolvono (403, pagina sostanzialmente
  // vuota, "non disponibile" generico) chiede al classificatore LLM cosa sia
  // il blocco. Il gate (shouldClassify) evita la chiamata sui casi non ambigui,
  // quindi nella stragrande maggioranza delle pagine NON si chiama il modello.
  // Solo `geo_block` emette il segnale (con SOURCES.LLM); le altre classi
  // (paywall/login_wall/bot_block/errore_generico) non attivano nulla.
  // Senza fornitore la matrice scarterebbe ogni esito (not_configured): niente
  // crediti né testo della pagina mandati al modello per niente (#771).
  _geoLevel2Check(tab, url, text) {
    const classify = globalThis.SN_GEO_CLASSIFY;
    if (typeof classify !== 'function') return;
    if (tab.geoBlock) return; // già rilevato (livello 1)
    // In incognito il testo della pagina non parte da solo verso il modello (#591): resta il livello 1, che è locale.
    if (this.incognito) return;
    let host = '';
    try { host = new URL(url).hostname; } catch (_) { return; }
    const input = { title: tab.title || '', text, statusCode: tab._lastStatus || 0, host, url, budgetUrl: tab._urlNavigato };
    // Dove il livello di privacy chiede prima (#1589) la pagina d'errore non parte: resta il livello 1, locale.
    const parte = () => Promise.resolve().then(() => (globalThis.SN_DELICATE || require('../services/pagineDelicate.js')).chiede(url))
      .then((m) => !m, () => false);
    this.proxyAvailable()
      .then((ok) => (ok ? parte() : false))
      .then((ok) => (ok ? classify(input) : null))
      .then((res) => {
        this._contaNavigazione((N) => N.geoClasse(res));
        if (!res || res.skipped) return;
        if (!res.route || !res.route.proxy) return; // solo geo_block agisce
        const wc = tab.view && tab.view.webContents;
        if (!wc || (wc.isDestroyed && wc.isDestroyed())) return;
        let current = '';
        try { current = wc.getURL() || ''; } catch (_) { return; }
        if (current !== url) return; // nel frattempo ha navigato altrove
        if (tab.geoBlock) return; // livello 1 nel frattempo ha vinto
        this._geoBlockDetected(tab, url, GeoBlock.SOURCES.LLM, res.class);
      })
      .catch(() => {});
  },
};

function installGeoBlock(TabManager) {
  Object.assign(TabManager.prototype, geoBlockMethods);
}

module.exports = { installGeoBlock, geoBlockMethods };
