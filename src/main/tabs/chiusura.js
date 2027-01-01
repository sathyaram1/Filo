// La chiusura di una scheda e il suo posto nella fila: chiudere, bloccare, spostare, la scheda attiva più recente.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const ProxyTab = require('../services/proxyTab');
const EditorDalCampo = require('../services/editorDalCampo');
const GuardiaAppunti = require('../services/guardiaAppunti');
const PuliziaArchivi = require('../services/archivi/pulizia');
const ChiusuraConCaselle = require('./chiusuraConCaselle');
const ContatoriFinestra = require('../services/contatoriFinestra');
const ContatoriHomePagina = require('../services/contatoriHomePagina');
const Strade = require('../services/contatoriStrade');
const AscoltoAudio = require('../services/lettoreAudioAscolto');
// Come si chiude una scheda (#1470) → da quale strada parte la chiusura (#1468); le altre vie non sono un gesto su una scheda.
const STRADA_DELLA_CHIUSURA = Object.freeze({
  pulsante_x: 'pulsante_scheda', clic_centrale: 'clic_centrale', ctrl_w: 'scorciatoia', barra: 'barra',
  tasto_destro_riga: 'tasto_destro_riga', tasto_destro_scheda: 'menu_scheda',
});

class ChiusuraSchede {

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
    if (idx < 0) { this._buttaInGiudizio(this._schedaPerId(id)); return; }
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
      if (this._testoNonInviato(tab)) return 'testo';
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
    GuardiaAppunti.lasciata(this.win, tab);
    AscoltoAudio.schedaVia(tab);
    this._recentiSenza(id);
    Strade.misura('chiusa', this, tab);
    this._avvisaSorvegliante(tab, 'chiusa');
    ContatoriHomePagina.misura('proposteVia', tab._proposte);
    this._nelFilo('schedaChiusa', tab);
    EditorDalCampo.schedaChiusa(id);
    try { globalThis.SN_OSSERVA_MAIN?.schedaChiusa(id); } catch (_) {}
    try { require('../updater').schedaChiusa(id); } catch (_) {}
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
    PuliziaArchivi.schedaChiusa();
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
      GuardiaAppunti.lasciata(this.win, tab);
      ContatoriFinestra.misura('chiusa', tab, 'chiudi_tutto', { incognito: this.incognito });
      this._avvisaSorvegliante(tab, 'chiusa');
      this._nelFilo('schedaChiusa', tab);
      this._archiveClosedTab(tab, 'manual', { voce: this._ricordaChiusa(tab) }); // §3.1 — anche "chiudi tutto" archivia
      ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
      try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
      ChiusuraConCaselle.chiudi(tab.view.webContents);
    }
    PuliziaArchivi.schedaChiusa();
    this.tabs = [];
    this.activeId = null;
    this.openTab('filo://newtab/');
  }

  // Toglie una scheda che non ha mai mostrato niente di suo (ponte di un
  // download, redirect bloccato): senza archiviarla, a differenza di closeTab.
  _dropTab(tab) {
    const idx = this.tabs.findIndex((t) => t.id === tab.id);
    if (idx < 0) return this._buttaInGiudizio(tab);
    Strade.misura('chiusa', this, tab);
    this._avvisaSorvegliante(tab, 'chiusa');
    ContatoriHomePagina.misura('proposteVia', tab._proposte);
    this._nelFilo('schedaChiusa', tab, { come: 'servizio' });
    this._esitoApertura(tab, null);
    try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
    ChiusuraConCaselle.chiudi(tab.view.webContents);
    ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
    PuliziaArchivi.schedaChiusa();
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
}

module.exports = { ChiusuraSchede };
