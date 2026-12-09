// Il proxy per scheda e le regole per dominio.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const { WebContentsView, Menu, MenuItem, session, shell, BrowserWindow, screen, webFrameMain, webContents } = require('electron');
const Cookies = require('../services/cookies');
const Sito = require('../../shared/stessoSito');
const ProxyTab = require('../services/proxyTab');
const { registerFiloProtocolForSession } = require('../protocol');
const Sessioni = require('../services/sessioni');

class ProxySchede {

  // ─── proxy per-tab ("Apri da un altro paese", vedi docs/proxy-per-tab-spec.md) ──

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
      try { require('../services/accaduti').azioneDalPunto('PROXY_TAB', paese ? { country: paese } : {}, esito, { incognito: this.incognito, daSola }); } catch (_) {}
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
    try { require('../services/accaduti').azioneDalPunto('RIMUOVI_PROXY', { country: tab.proxy.country }, { eseguita: true }, { incognito: this.incognito }); } catch (_) {}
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
}

module.exports = { ProxySchede };
