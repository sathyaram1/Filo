// Le schede ferme riposano: il processo della pagina si spegne e la scheda resta, con titolo, foto e cronologia.
// Cosa l'utente perderebbe lo dice riordino.js (_qualcosaDaPerdere); qui solo chi riposa, come e come si sveglia.
// Regole: tests/unit/riposoSchede.test.mjs; prova dell'app: tests/schede-a-riposo.spec.mjs

const Permessi = require('../services/permessiPagine');
const TestoPagina = require('./testoPagina');
const { letturaNota, sullaPaginaNata, chiavePagina, chiaveFrame } = require('./comuni');
const Invii = require('./inviiDellaPagina');
const Domande = require('./domandeAlRiposo');
const { senzaTogliere } = require('./tastieraDiPrima');
const { riquadroArrivato } = require('../services/riquadroArrivato');

const GIRO_MS = 30_000;
// Una scheda riaperta con Filo e mai guardata riposa appena la pagina ha dato titolo, icona, testo e foto.
const DOPO_CARICO_MS = 1_500;
// Una pagina ancora occupata non risponde alla prima domanda: si riprova così, senza aspettare il giro.
const TENTATIVI_SUBITO = 6;
// Le ultime usate restano sveglie comunque: sono quelle a cui si torna.
const SVEGLIE = 3;
// Una pagina che cambia titolo da sola dopo questo tempo sta parlando all'utente («(2) Posta»): non si zittisce.
const TITOLO_VIVO_MS = 10_000;
const RISVEGLIO_TETTO_MS = 20_000;
const DOMANDA_TETTO_MS = 1_000;
// Una domanda che la pagina non chiude mai non può tenerla sveglia per sempre: la più lunga di Filo sta sotto.
const DOMANDA_VIVA_MS = 180_000;
const CHIEDONO = ['executeJavaScript', 'executeJavaScriptInIsolatedWorld', 'capturePage'];

// Sfiorata sulla linguetta e non aperta, torna a riposare dopo questo tempo.
const SFIORATA_MS = 60_000;
// Una pagina che ha detto «qui c'è da perdere» non se lo sente chiedere a ogni giro.
const RICHIEDI_MS = 10 * 60_000;

// L'ultima volta che è servita a qualcuno: davanti, lasciata, toccata, letta da Filo. Aperta dietro e mai guardata, da
// quando è nata. Riaperta con Filo e mai guardata vale 0: riposa per conto suo (maiVista).
const uso = (t) => Math.max(...[t.lastActiveAt, t._lasciataAlle, t.lastInteractionAt, t._lettaDaFilo].map((n) => Number(n) || 0))
  || (t._dallaSessione ? 0 : Date.parse(t.openedAt) || 0);

// Chi può riposare adesso, dal meno usato. `schede`: { id, protetta, maiVista, pronta, usata }.
function daAddormentare(schede, { ora, minuti }) {
  const perUso = [...schede].sort((a, b) => b.usata - a.usata);
  const sveglie = new Set(perUso.slice(0, SVEGLIE).map((s) => s.id));
  return perUso.filter((s) => {
    if (s.protetta || !s.pronta || sveglie.has(s.id)) return false;
    return s.maiVista || ora - s.usata >= minuti * 60_000;
  }).map((s) => s.id).reverse();
}

function processiDi(wc) {
  const out = new Set();
  try { for (const f of wc.mainFrame.framesInSubtree) if (f.osProcessId) out.add(f.osProcessId); } catch (_) {}
  return out;
}

// Due pagine dello stesso sito possono stare in un processo solo: spegnerlo spegnerebbe anche l'altra.
function processoSoloSuo(wc) {
  const { webContents } = require('electron');
  let pid = 0;
  try { pid = wc.getOSProcessId(); } catch (_) {}
  if (!pid || pid === process.pid) return 0;
  for (const altra of webContents.getAllWebContents()) {
    if (altra === wc || altra.isDestroyed()) continue;
    if (processiDi(altra).has(pid)) return 0;
  }
  return pid;
}

// Le domande in volo di ogni pagina: spento il processo non hanno più risposta, né un rifiuto, e chi aspetta resta appeso.
const domande = new WeakMap();
function contaLeDomande(wc) {
  if (domande.has(wc)) return;
  const inVolo = new Set();
  domande.set(wc, inVolo);
  for (const nome of CHIEDONO) {
    const vera = wc[nome].bind(wc);
    wc[nome] = (...a) => {
      const p = vera(...a);
      const segno = { da: Date.now(), nome };
      inVolo.add(segno);
      const fine = () => inVolo.delete(segno);
      Promise.resolve(p).then(fine, fine);
      return p;
    };
  }
  // Una domanda al documento di prima non avrà più risposta: contarla terrebbe sveglia la pagina nuova per niente.
  wc.on('did-navigate', () => { for (const d of inVolo) if (d.nome !== 'capturePage') inVolo.delete(d); });
}
const domandeInVolo = (wc) => [...(domande.get(wc) || [])].some((d) => Date.now() - d.da < DOMANDA_VIVA_MS);

const aiutoInUso = (a) => !!a && (a.pannello !== 'chiuso' || (a.voce !== 'pronto' && a.voce !== 'avvio'));

// Chi condivide lo schermo può mostrare una scheda dietro. `isBeingCaptured` non basta: è vero anche col solo debugger.
function schermoCondiviso() {
  const { webContents } = require('electron');
  return webContents.getAllWebContents().some((wc) => Permessi.segniDi(wc)?.usati.includes('schermo'));
}

const inLinea = () => { try { return require('electron').net.isOnline() !== false; } catch (_) { return true; } };

class RiposoSchede {
  impostaRiposo(v) {
    this._riposo = globalThis.SN_CONST.schedeFerme(v);
    if (this._riposo.attivo && !this._giroRiposoTimer) {
      this._giroRiposoTimer = setInterval(() => this._giroRiposo(), GIRO_MS);
      this._giroRiposoTimer.unref?.();
    } else if (!this._riposo.attivo) this._fineRiposo();
  }

  // Spento l'interruttore le schede a riposo non si ricaricano tutte insieme: ognuna quando la si apre.
  _fineRiposo() {
    clearInterval(this._giroRiposoTimer);
    this._giroRiposoTimer = null;
  }

  // Una spunta, una tendina, un'opzione scelta a mano: per frame, finché il modulo parte o la pagina cambia (#3636).
  _moduloToccato(tab, k, { toccato, invioToccato, altriToccati, prove }) {
    tab._toccati ||= new Set();
    const id = tab.view.webContents.id;
    // Toccato di nuovo mentre l'invio è in viaggio: quello che arriva non porta la scelta nuova.
    if (toccato === true) { tab._toccati.add(k); Invii.nonAttendere(id); } else if (toccato === false) tab._toccati.delete(k);
    if (!invioToccato) return;
    const { registrableOf } = require('../services/cookies');
    const [toccati, sito] = [tab._toccati, registrableOf(tab.url)];
    Invii.attendi(id, (r) => registrableOf(r.url) === sito && Invii.porta(r, prove), () => { if (!altriToccati) toccati.delete(k); });
  }

  // Un segno messo da un frame vale finché quel frame c'è.
  _segnato(tab, segni) {
    if (!segni?.size) return false;
    try { return segni.has('') || tab.view.webContents.mainFrame.framesInSubtree.some((f) => segni.has(chiaveFrame(f))); } catch (_) { return true; }
  }

  // Quello che Filo ha fatto alla pagina su richiesta e che ricaricandola sparirebbe: la traduzione (si paga) e lo stile.
  _cambiataDaFilo(tab) {
    return this._segnato(tab, tab._tradotta) || !!tab._filoStyleKeys?.length;
  }

  _protettaDalRiposo(tab) {
    if (this._segnato(tab, tab._toccati) || this._cambiataDaFilo(tab)) return true;
    if (this._intoccabileDalTriage(tab) || tab._rinviata || tab._riposa || tab.isInternal) return true;
    if (!/^https?:\/\//i.test(tab.url || '')) return true;
    if (tab._sfiorataAlle && Date.now() - tab._sfiorataAlle < SFIORATA_MS) return true;
    if (tab._daPerdereAlle && Date.now() - tab._daPerdereAlle < RICHIEDI_MS) return true;
    if (tab.osservata || tab._sorvegliante || aiutoInUso(tab.aiuto) || tab.pannelloApp || tab._titoloVivo || tab._adottataAlle) return true;
    if (this.tabs.some((t) => t._adottataAlle && t._apertaDa === tab.id)) return true;
    try {
      const wc = tab.view.webContents;
      if (wc.isDestroyed() || wc.isCrashed() || wc.isCurrentlyAudible() || wc.isDevToolsOpened()) return true;
      if (Permessi.segniDi(wc) || Permessi.statoNotifiche(wc.session, wc.getURL()) === 'granted') return true;
      // Una spiegazione, una modifica o un feedback di Filo aperti sopra la pagina morirebbero con lei.
      if (this.riquadri?.stato(wc)?.aperti) return true;
      if (Invii.staMandando(wc.id) || Invii.nataDaUnModulo(wc.id, wc.getURL())) return true;
      // La pagina d'errore e «Sito bloccato» stanno su un indirizzo loro.
      if (!/^https?:\/\//i.test(wc.getURL())) return true;
    } catch (_) { return true; }
    return false;
  }

  _giroRiposo() {
    if (!this._riposo?.attivo || !this.win || this.win.isDestroyed() || schermoCondiviso()) return;
    // Senza rete una pagina spenta non tornerebbe più. Windows, appena aperto Filo, può dirsi senza rete per un attimo.
    if (!inLinea()) {
      this._giriSenzaRete = (this._giriSenzaRete || 0) + 1;
      if (this._giriSenzaRete < TENTATIVI_SUBITO) this._ripassaFraPoco();
      return;
    }
    this._giriSenzaRete = 0;
    if (this._restoring || this._triageRunning) { this._ripassaFraPoco(); return; }
    const schede = this.tabs.map((t) => ({
      id: t.id,
      usata: t.id === this.activeId ? Infinity : uso(t),
      maiVista: !!t._dallaSessione && !t._vistaDavanti && !t._lettaDaFilo,
      pronta: !t.loading && !this.anteprime.tieneSveglia(t),
      protetta: this._protettaDalRiposo(t),
    }));
    // Una foto ancora da finire tiene sveglia la pagina qualche secondo: si ripassa, non al prossimo giro.
    if (schede.some((s) => s.maiVista && !s.pronta && !s.protetta)) this._ripassaFraPoco();
    const adesso = daAddormentare(schede, { ora: Date.now(), minuti: this._riposo.minuti });
    // Pronta e non fra chi riposa resta accesa: non tiene il posto a quelle ancora da ricaricare.
    for (const s of schede) if (s.pronta && !adesso.includes(s.id)) this.codaRiapertura.lascia(this.tabs.find((t) => t.id === s.id));
    for (const id of adesso) {
      this.addormenta(id).catch(() => false).then((riposa) => { if (!riposa) this._riprovaIlRiposo(id); });
    }
  }

  _riprovaIlRiposo(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || !tab._dallaSessione || tab._vistaDavanti || tab._riposa) return;
    tab._provatoARiposare = (tab._provatoARiposare || 0) + 1;
    if (tab._provatoARiposare < TENTATIVI_SUBITO) this._ripassaFraPoco();
  }

  // Riaperta con Filo e mai guardata: appena ha foto e testo si spegne.
  _riposera(tab) {
    return !!this._riposo?.attivo && tab._dallaSessione && !tab._vistaDavanti && tab.id !== this.activeId && !this._protettaDalRiposo(tab);
  }

  // Alla fine di un caricamento dietro: durante la riapertura le schede riposano man mano, e il picco non sale.
  _riposaDopoIlCarico(tab) {
    if (this._riposo?.attivo && tab._dallaSessione && !tab._vistaDavanti) this._ripassaFraPoco();
  }

  _ripassaFraPoco() {
    if (this._riposoFraPoco) return;
    this._riposoFraPoco = setTimeout(() => { this._riposoFraPoco = null; this._giroRiposo(); }, DOPO_CARICO_MS);
    this._riposoFraPoco.unref?.();
  }

  async addormenta(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || tab._siAddormenta || this._protettaDalRiposo(tab)) return false;
    const wc = tab.view.webContents;
    const url = tab.url;
    tab._siAddormenta = true;
    try {
      // Il testo per l'archivio e il riordino si legge adesso: dopo non c'è più nessuno a cui chiederlo.
      await TestoPagina.delCaricamento(tab);
      const stato = await Domande.statoDi(wc, DOMANDA_TETTO_MS);
      if (!stato || stato.suona || stato.fuori || stato.scritto || domandeInVolo(wc)) return false;
      if (!(await Domande.sipuoLasciare(wc, DOMANDA_TETTO_MS))) { tab._daPerdereAlle = Date.now(); return false; }
      if (domandeInVolo(wc)) return false;
      if (!this.tabs.includes(tab) || tab.view.webContents !== wc || tab.url !== url || tab.loading || this._protettaDalRiposo(tab)) return false;
      const pid = processoSoloSuo(wc);
      if (!pid) return false;
      const nota = letturaNota(tab);
      // Punto e lettura sono di questa pagina, anche se la scheda era nata su un'altra e ci si è arrivati da un link.
      if (!sullaPaginaNata(tab)) { tab._mediaSalvata = null; tab.restoreScrollPct = null; }
      tab._salvataPer = tab.url;
      // Mai guardata, è stata riportata al suo punto dietro, in una finestra alta zero: la pagina ne direbbe un altro.
      const daRimettere = typeof tab.restoreScrollPct === 'number';
      tab._punto = !daRimettere && tab._vistaDavanti ? { ...stato.punto, pct: stato.pct } : null;
      if (!daRimettere) tab.restoreScrollPct = tab._vistaDavanti ? stato.pct : nota ?? stato.pct;
      // La lettura di prima vale finché l'utente non la tocca di nuovo, come per una scheda riaperta col riavvio.
      tab._letturaSalvata = nota;
      tab._scrollIgnoto = true;
      tab._anteprimaSegui = null;
      tab._videoAMeta = stato.video;
      tab._riposa = true;
      wc._filoRiposa = true;
      setImmediate(() => this.codaRiapertura.lascia(tab));
      this._svegliaChiLegge(tab, wc);
      // Il processo si chiude e basta: `forcefullyCrashRenderer` scrive anche il resoconto di un guasto.
      wc._filoSpento = true;
      wc.once('render-process-gone', () => setImmediate(() => { wc._filoSpento = false; }));
      try { process.kill(pid, 'SIGKILL'); } catch (_) { wc._filoSpento = false; this._sveglio(tab, wc); return false; }
      return true;
    } finally {
      tab._siAddormenta = false;
    }
  }

  // Chi legge o fotografa una scheda dietro (la chat, lo schermo) non sa che riposa: chiederle qualcosa la sveglia.
  _svegliaChiLegge(tab, wc) {
    wc._filoSveglia = Object.fromEntries(CHIEDONO.map((nome) => [nome, wc[nome]]));
    for (const nome of CHIEDONO) wc[nome] = async (...a) => { tab._lettaDaFilo = Date.now(); await this.sveglia(tab); return wc[nome](...a); };
  }

  _sveglio(tab, wc) {
    if (!wc || !wc._filoRiposa) return;
    wc._filoRiposa = false;
    Object.assign(wc, wc._filoSveglia);
    if (tab.view && tab.view.webContents === wc) tab._riposa = false;
  }

  _titoloDaDietro(tab, wc, titolo) {
    if (!titolo || tab.id === this.activeId || !tab._caricataAlle || titolo === tab.title) return;
    if (Date.now() - tab._caricataAlle > TITOLO_VIVO_MS && tab.view && tab.view.webContents === wc) tab._titoloVivo = true;
  }

  svegliaPer(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || !tab._riposa) return;
    tab._sfiorataAlle = Date.now();
    this.sveglia(tab);
  }

  // Si risolve a pagina caricata, o passato il tetto.
  sveglia(tab) {
    if (!tab || !tab._riposa) return Promise.resolve(false);
    const wc = tab.view.webContents;
    // Aperta mentre il processo sta ancora morendo: ricaricata adesso cadrebbe con lui, e una domanda fatta adesso non
    // avrebbe mai risposta. Chi chiede intanto aspetta questo risveglio.
    if (wc._filoSpento) {
      tab._attesaRisveglio ||= new Promise((r) => {
        for (const ev of ['render-process-gone', 'destroyed']) wc.once(ev, () => setImmediate(r));
      }).then(() => { tab._attesaRisveglio = null; return wc.isDestroyed() ? false : this.sveglia(tab); });
      return tab._attesaRisveglio;
    }
    this._sveglio(tab, wc);
    if (this._maybeBlockNavigation(tab, tab.url)) return Promise.resolve(false);
    tab._gestoFiloAt = Date.now();
    tab.loading = true;
    tab._risvegliata = true;
    return new Promise((fatto) => {
      const fine = () => { clearTimeout(tetto); tab._risvegliata = false; try { wc.removeListener('did-stop-loading', fine); } catch (_) {} fatto(true); };
      const tetto = setTimeout(fine, RISVEGLIO_TETTO_MS);
      wc.once('did-stop-loading', fine);
      const video = tab._videoAMeta;
      tab._videoAMeta = null;
      const punto = tab._punto;
      tab._punto = null;
      wc.once('did-navigate', (_e, url) => {
        if (!riquadroArrivato(wc.mainFrame)) return;
        wc.mainFrame.executeJavaScript(Domande.risveglioJs(video)).catch(() => {});
        // Rimandata altrove (l'accesso scaduto) non salta al punto dell'altra. Preso qui, a fine caricamento non si ripete.
        if (punto && chiavePagina(url) === chiavePagina(tab._salvataPer)) {
          wc.mainFrame.executeJavaScript(Domande.puntoJs(punto)).then((preso) => { if (preso) tab.restoreScrollPct = null; }, () => {});
        }
      });
      Permessi.navigazioneDiFilo(wc);
      if (tab.id === this.activeId) wc.reload();
      else senzaTogliere(wc, () => wc.reload());
    });
  }
}

module.exports = { RiposoSchede, uso, contaLeDomande, domandeInVolo, daAddormentare, SVEGLIE, TITOLO_VIVO_MS, GIRO_MS };
