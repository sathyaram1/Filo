// Una scheda che la pagina apre col clic dell'utente nasce nascosta finché il modello dice se è pubblicità (#3254).
// Metodi del TabManager nati da tabs.js (`this` è il gestore delle schede); il giudizio e la memoria: src/main/services/schedeGiudizio.js.
// Finché è nascosta sta in `inGiudizio`, non in `tabs`: chi cerca una scheda anche lì passa da `_viva` o `_schedaPerId`.

const Cookies = require('../services/cookies');
const { schede, trova } = require('../schedaDellaPagina');
const Giudizio = require('../services/schedeGiudizio');
const Permessi = require('../services/permessiPagine');
const Scritto = require('../services/scrittoDallUtente');
const ProxyTab = require('../services/proxyTab');
const { popupConsentito } = require('../services/eccezioniSiti');
const { riquadroArrivato } = require('../services/riquadroArrivato');
const { siVedeOra } = require('../services/primoDisegno');
const ChiusuraConCaselle = require('./chiusuraConCaselle');
require('../../shared/authPopup');
require('../../shared/stessoSito');

const { isAuthPopup } = globalThis.SN_AUTH_POPUP;
const SITO = /^https?:\/\//i;
const VUOTA = /^(?:about:blank(?:[?#].*)?)?$/i;
// Una finestra aperta vuota (`w = window.open(''); w.location = …`): finché è vuota non c'è niente da mostrare e si
// aspetta dove va; appena la pagina ci scrive un documento suo compare. Dopo la segue _seguiVuota.
const ATTESA_VUOTA_MS = 1000;
const GUARDA_VUOTA_MS = 100;
const AVVISI_RICORDATI = 50;
const ATTESA_RIPRESA_MS = 2000;

const entro = (promessa, ms) => new Promise((risolvi) => {
  const timer = setTimeout(() => risolvi(null), ms);
  promessa.catch(() => null).then((v) => { clearTimeout(timer); risolvi(v); });
});

// Chi clicca un indirizzo scritto a schermo ha scelto lui dove andare, come con un collegamento vero.
const nonSiGiudica = (pagina, url, gesto) => globalThis.SN_STESSO_SITO.stessoSito(pagina, url) || isAuthPopup(url)
  || Giudizio.eIndirizzoToccato(gesto, url);

// Chromium ferma la pagina che apre una finestra finché quella non risulta mostrata: distrutta prima, la pagina resta
// bloccata per sempre. Quando i suoi riquadri rispondono, la scheda si può chiudere.
const pagineRiprese = async (wc) => {
  await Promise.allSettled(wc.mainFrame.framesInSubtree.filter(riquadroArrivato).map((f) => f.executeJavaScript('0')));
};

const nellaPagina = (frame, codice) => { try { return frame.executeJavaScript(codice); } catch (_) { return Promise.resolve(null); } };
const SCRITTA = '!!(document.title || (document.body && document.body.childNodes.length))';

// Le schede comparse ancora vuote, di ogni finestra. La richiesta con cui una va su un altro sito si tiene ferma finché
// il modello non dice la sua: lo vede la rete, che aspetta, e non l'evento della navigazione, che non può aspettare.
const seguite = new Set();
Cookies.trattieniRichieste((d) => {
  if (!seguite.size || d.resourceType !== 'mainFrame') return null;
  const sua = trova(d.webContents);
  return sua && seguite.has(sua.tab) ? sua.tm._vuotaCheParte(sua.tab, String(d.url || '')) : null;
});

// alert() e confirm() sono finestre del sistema: da una pagina che nessuno vede comparirebbero dal nulla.
function trattieniDialoghi(wc) {
  const veri = wc.listeners('-run-dialog');
  if (!veri.length) return;
  wc.removeAllListeners('-run-dialog');
  wc.on('-run-dialog', (info, rispondi) => {
    const mostra = () => { for (const f of veri) f.call(wc, info, rispondi); };
    if (wc._filoInGiudizio) wc._filoInGiudizio.aspetta(mostra, () => rispondi(false, ''));
    else mostra();
  });
}

class SchedeInGiudizio {

  _viva(tab) { return schede(this).includes(tab); }

  _schedaPerId(id) { return (id && schede(this).find((t) => t.id === id)) || null; }

  // Cosa fare di un'apertura che oggi passerebbe: null (si apre), 'pubblicita' (già giudicata), o i dati per giudicarla.
  // `dichiarata`: l'indirizzo l'ha scelto l'utente (un collegamento, un modulo, il menu di Filo), da leggere prima di
  // Permessi.perUnaFinestra, che la spende. Col blocco dei popup spento l'utente li vuole tutti: niente giudizio.
  _daGiudicare(wc, url, { gesto, dichiarata, accesso, scheda = null, origine = null } = {}) {
    if (!this.security.blockPopups || gesto !== true || dichiarata || accesso || !Giudizio.attivo()) return null;
    const vuota = VUOTA.test(String(url || ''));
    if (!vuota && !SITO.test(url)) return null;
    let pagina = '';
    try { pagina = wc.getURL() || ''; } catch (_) { return null; }
    if (!SITO.test(pagina) || popupConsentito(pagina)) return null;
    const suCosa = Permessi.gestoSu(wc);
    if (!vuota) {
      if (nonSiGiudica(pagina, url, suCosa)) return null;
      const noto = Giudizio.noto(pagina, url, { finestra: this.incognito ? this : null });
      if (noto === Giudizio.PUBBLICITA) return noto;
      if (noto) return null;
    }
    let titolo = '';
    try { titolo = wc.getTitle() || ''; } catch (_) {}
    return { pagina, titolo, url: vuota ? '' : String(url), gesto: suCosa, scritte: Scritto.di(wc, pagina), apritrice: wc, scheda, origine };
  }

  // Quello che la scheda nascosta chiede si tiene qui: si rifà quando compare, si butta se era pubblicità.
  _iniziaGiudizio(tab, dati, davanti) {
    tab._giudizio = { ...dati, davanti, attiva: this.activeId, coda: [], wc: null };
    this.inGiudizio.push(tab);
  }

  // Per ogni vista della scheda nascosta, anche quella ricreata per un altro paese.
  _vistaInGiudizio(tab) {
    const g = tab._giudizio;
    const wc = tab.view.webContents;
    g.wc = wc;
    wc._filoInGiudizio = {
      aspetta: (rifai, butta = null, opz = {}) => { g.coda.push({ rifai, butta, ...opz }); },
      // Dove si chiede qualcosa se questa vista non c'è più: la scheda comparsa, o quella che l'aveva aperta.
      altraPagina: () => {
        const sua = this.tabs.includes(tab) ? tab : this.tabs.find((t) => t.id === g.scheda);
        try { const altra = sua && sua.view.webContents; return altra && !altra.isDestroyed() ? altra : null; } catch (_) { return null; }
      },
    };
    this.visite.sospendi(wc);
    try { wc.setAudioMuted(true); } catch (_) {}
    trattieniDialoghi(wc);
    // La pagina che l'ha aperta la chiude mentre è ancora nascosta: se ne va senza dire niente. Con un file che aspetta
    // decide il giudizio: chi scarica con una finestra spesso la richiude da sé.
    wc.once('destroyed', () => setImmediate(() => {
      if (tab._giudizio === g && g.wc === wc && !g.coda.some((x) => x.senzaPagina)) this._buttaInGiudizio(tab);
    }));
  }

  // Con le misure che avrà: una pagina disegnata a 0×0 si rifarebbe sotto gli occhi appena compare.
  _nascondiInGiudizio(tab) {
    try {
      tab.view.setVisible?.(false);
      tab.view.setBounds(tab._giudizio.davanti ? this._areaPagina() : { x: 0, y: 0, width: 0, height: 0 });
    } catch (_) {}
  }

  async _giudicaScheda(tab) {
    const g = tab._giudizio;
    try {
      if (!g.url) {
        const meta = await this._primaMeta(g);
        if (tab._giudizio !== g) return;
        if (!meta) { this._mostraGiudicata(tab); this._seguiVuota(tab, g); return; }
        if (nonSiGiudica(g.pagina, meta, g.gesto)) { this._mostraGiudicata(tab); return; }
        g.url = meta;
      }
      const esito = await entro(Giudizio.giudica(
        { pagina: g.pagina, titolo: g.titolo, gesto: g.gesto, url: g.url, scritte: g.scritte },
        { finestra: this.incognito ? this : null, wc: g.apritrice },
      ), Giudizio.attesaMs());
      if (tab._giudizio !== g) return;
      if (esito === Giudizio.PUBBLICITA) {
        await entro(pagineRiprese(g.apritrice), ATTESA_RIPRESA_MS);
        if (tab._giudizio !== g) return;
        this._buttaInGiudizio(tab);
        this._notifyPopupBlocked(g.scheda, g.url, g.apritrice, { chiesta: g.pagina, delClic: true });
        return;
      }
    } catch (e) { console.warn('[Filo] giudizio della scheda', e?.message || e); }
    if (tab._giudizio === g) this._mostraGiudicata(tab);
  }

  _primaMeta(g) {
    return new Promise((risolvi) => {
      const wc = g.wc;
      let timer = null;
      let giro = null;
      const fine = (url) => {
        clearTimeout(timer);
        clearInterval(giro);
        try { wc.removeListener('did-start-navigation', visto); } catch (_) {}
        risolvi(url);
      };
      const visto = (d) => { if (d && d.isMainFrame !== false && !d.isSameDocument && SITO.test(String(d.url || ''))) fine(String(d.url)); };
      timer = setTimeout(() => fine(''), ATTESA_VUOTA_MS);
      giro = setInterval(() => {
        if (wc.isDestroyed()) { fine(''); return; }
        nellaPagina(wc.mainFrame, SCRITTA).then((scritta) => { if (scritta) fine(''); }, () => {});
      }, GUARDA_VUOTA_MS);
      wc.on('did-start-navigation', visto);
    });
  }

  // Comparsa senza sapere dove andrà: se la pagina la porta da sé su un altro sito, si giudica allora.
  _seguiVuota(tab, g) {
    if (!this.tabs.includes(tab)) return;
    tab._vuotaSeguita = { ...g, alle: Date.now() };
    seguite.add(tab);
    // Ricreata per un altro sito resta seguita; chiusa no.
    tab.view.webContents.once('destroyed', () => { if (!this.tabs.includes(tab)) seguite.delete(tab); });
  }

  // Un clic dato alla scheda ancora bianca non la rende dell'utente: se si vede qualcosa lo dice una foto al momento del
  // clic, come per i gesti (primoDisegno.js).
  _toccataLaVuota(tab, wc) {
    const s = tab._vuotaSeguita;
    if (!s || s.guarda) return;
    s.guarda = true;
    const prima = s.sguardo;
    s.sguardo = siVedeOra(wc).catch(() => false).then(async (si) => { s.guarda = false; return si || !!(await prima); });
  }

  // null se la richiesta può partire subito, se no una promessa vera per fermarla.
  _vuotaCheParte(tab, url) {
    const s = tab._vuotaSeguita;
    const toccata = () => { try { return tab.view.webContents._filoGestoVeroAlle || 0; } catch (_) { return 0; } };
    // Toccata dall'utente, o portata altrove da lui con la barra: da lì in poi è una scheda come le altre. Solo gesti
    // caduti qui: `_sbGestoAlle` conta anche quello della pagina che l'ha aperta, che è il clic da giudicare. Un clic
    // dentro un riquadro non dà lo sguardo, e vale: lì qualcosa si vede.
    const suo = async () => (tab._gestoFiloAt || 0) > s.alle || (s.sguardo ? s.sguardo : toccata() > s.alle);
    seguite.delete(tab);
    if (!this.tabs.includes(tab) || !SITO.test(url) || !Giudizio.attivo() || nonSiGiudica(s.pagina, url, s.gesto)) { tab._vuotaSeguita = null; return null; }
    const finestra = this.incognito ? this : null;
    const giudica = async () => (await suo() ? null : entro(Giudizio.giudica(
      { pagina: s.pagina, titolo: s.titolo, gesto: s.gesto, url, scritte: s.scritte }, { finestra, wc: s.apritrice },
    ), Giudizio.attesaMs()));
    return giudica()
      .then(async (esito) => {
        if (esito !== Giudizio.PUBBLICITA || !this.tabs.includes(tab) || await suo()) return false;
        // Dopo che la rete ha avuto il suo no: distrutta prima, la richiesta resterebbe appesa.
        setImmediate(() => {
          this._dropTab(tab);
          this._notifyPopupBlocked(s.scheda, url, s.apritrice, { chiesta: s.pagina, delClic: true });
        });
        return true;
      })
      .catch(() => false)
      .finally(() => { if (tab._vuotaSeguita === s) tab._vuotaSeguita = null; });
  }

  _staccaGiudizio(tab) {
    const i = tab ? this.inGiudizio.indexOf(tab) : -1;
    if (i < 0) return null;
    this.inGiudizio.splice(i, 1);
    const g = tab._giudizio;
    tab._giudizio = null;
    try { if (g.wc) g.wc._filoInGiudizio = null; } catch (_) {}
    return g;
  }

  // Compare come sarebbe comparsa al clic: davanti, se intanto l'utente non è passato a un'altra scheda.
  _mostraGiudicata(tab) {
    const g = this._staccaGiudizio(tab);
    if (!g) return;
    let wc = null;
    try { wc = tab.view.webContents; } catch (_) {}
    if (!wc || wc.isDestroyed()) {
      this._smonta(tab);
      for (const x of g.coda) { try { if (x.senzaPagina) x.rifai(); else if (x.butta) x.butta(); } catch (_) {} }
      return;
    }
    // Diventata subito un file o un'app da aprire: la scheda serve solo a farli partire, davanti non c'è niente da guardare.
    const senzaPagina = !tab._everNavigated && g.coda.some((x) => x.senzaPagina);
    const davanti = g.davanti && !senzaPagina && this.activeId === g.attiva;
    try { wc.setAudioMuted(!!tab.muted); } catch (_) {}
    this.tabs.push(tab);
    this._nelFilo('schedaAperta', tab, { davanti });
    this.visite.riprendi(wc);
    if (davanti) this.activate(tab.id);
    else {
      try { tab.view.setVisible?.(true); } catch (_) {}
      this.anteprime.nataDietro(tab);
      this.layout();
      if (!tab.loading) this.anteprime.caricata(tab);
      this._broadcast();
    }
    for (const x of g.coda) { try { x.rifai(); } catch (_) {} }
  }

  // Chiusa senza traccia: nessuno l'ha vista, quindi né archivio né «Riapri».
  _buttaInGiudizio(tab) {
    const g = this._staccaGiudizio(tab);
    if (!g) return false;
    for (const x of g.coda) { try { if (x.butta) x.butta(); } catch (_) {} }
    this._smonta(tab);
    return true;
  }

  _smonta(tab) {
    this._esitoApertura(tab, null);
    try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
    try { ChiusuraConCaselle.chiudi(tab.view.webContents); } catch (_) {}
    ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
  }

  // Quale pagina aveva chiesto la finestra dell'avviso: «Apri» arriva dopo, e la pagina può non essere più quella.
  _ricordaAvviso(tabId, url, pagina) {
    if (!SITO.test(pagina) || !SITO.test(String(url || ''))) return;
    if (!this._pagineDegliAvvisi) this._pagineDegliAvvisi = new Map();
    const m = this._pagineDegliAvvisi;
    const k = `${tabId || ''}\n${url}`;
    m.delete(k);
    m.set(k, pagina);
    if (m.size > AVVISI_RICORDATI) m.delete(m.keys().next().value);
  }

  // «Apri» sull'avviso: la volta dopo questa pagina apre quel sito senza chiedere.
  _segnaApertaDallAvviso(tabId, url) {
    const pagina = this._pagineDegliAvvisi && this._pagineDegliAvvisi.get(`${tabId || ''}\n${url}`);
    if (pagina) Giudizio.segnaVoluta(pagina, url, { finestra: this.incognito ? this : null });
  }
}

module.exports = { SchedeInGiudizio, trattieniDialoghi };
