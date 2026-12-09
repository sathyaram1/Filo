// Le guardie sulle navigazioni: siti bloccati, apri comunque, la lista dei bloccati e i riquadri nascosti.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const { indirizzoCanonico, permessiApriComunque, siteBlockSiteOf } = require('./comuni');
const { navigazioneVersoFilo, paginaDeiBloccati } = require('../services/navigazioneVersoFilo');
require('../../shared/urlNav');
const { normalizeUrl, indirizzoDaCaricare, canonicalizeFiloUrl } = globalThis.SN_URL_NAV;
// Il salto dalla pagina d'errore al sito è un «Riprova» premuto se arriva entro questo tempo da un input vero (#1469).
const RIPROVA_GESTO_MS = 5_000;
// Esito di una scheda aperta da NAVIGA (#590): quanto si aspetta, dopo l'arrivo della prima pagina,
// che la pagina si sposti da sé su un sito della lista. Tetto e margine dopo il caricamento.
const ASSESTAMENTO_MS = 1500;
const DOPO_CARICAMENTO_MS = 300;
// Dopo l'attesa, un blocco sulla stessa scheda arriva lo stesso alla chat che l'ha aperta,
// finché l'utente non la tocca e per questo tempo al massimo.
const SEGUI_APERTURA_MS = 60_000;
// Il rinvio che la pagina dichiara di sé (meta refresh), in secondi, o -1.
const RINVIO_DICHIARATO_JS = '(()=>{try{const m=document.querySelector(\'meta[http-equiv="refresh" i]\');const s=m?parseFloat(m.getAttribute("content")):NaN;return Number.isFinite(s)&&s>=0?s:-1;}catch(e){return -1;}})()';

// La lista dei bloccati si salva mentre si scrive (#590.2): una riga a metà non sposta le schede aperte,
// né verso la pagina «Sito bloccato» né fuori. La seguono quando la lista sta ferma per questo tempo, o quando l'utente le guarda.
const LISTA_FERMA_MS = 3000;

// Una pagina di una categoria bloccata (#984) non lascia tracce: niente contatori, errori visti né notifiche contate.
function bloccoSenzaTracce(decision) {
  return !!decision && decision.reason === 'categoria';
}

class GuardieSchede {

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
      decision = require('../services/siteBlock').shouldBlockNavigation(target);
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
    const Eccezioni = require('../services/eccezioniSiti');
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
}

module.exports = { GuardieSchede };
