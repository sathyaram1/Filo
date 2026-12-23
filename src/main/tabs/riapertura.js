// Le schede chiuse: l'archivio, la pila da riaprire, le schede che suonavano e l'audio.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const { letturaNota } = require('./comuni');
require('../../shared/audioState');
const { ultimoSuono } = globalThis.SN_AUDIO_STATE;
const Lettori = require('./lettoriDellaPagina');
const { randomUUID } = require('node:crypto');
const FileDelComputer = require('../services/fileDelComputer');
const ChiusuraConCaselle = require('./chiusuraConCaselle');
const TestoPagina = require('./testoPagina');
const ContatoriFinestra = require('../services/contatoriFinestra');
const Strade = require('../services/contatoriStrade');
const Storia = require('./storia');
const SchedeChiuse = require('./schedeChiuse');
const { riquadroArrivato } = require('../services/riquadroArrivato');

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

class RiaperturaSchede {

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
          ...(tab.favicon ? {} : { faviconDaChiedere: require('../services/iconeVecchie').dichiarataDa(tab, url) }),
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
    const { voci, daPila } = await this._prossimeChiuse({ prendi: true });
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
      const id = daPila ? await this._riapriDallaPila(v, opts) : await this.riapriDallArchivio(v, opts);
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

  // Quali schede chiuse tornano adesso: l'unica scelta, per chi le riapre e per chi le nomina prima (#2371.1). `prendi`
  // le toglie dalla pila prima di ogni attesa, o due tasti di fila riaprirebbero le stesse.
  async _prossimeChiuse({ prendi = false } = {}) {
    const pila = this._pilaChiuse();
    const voci = prendi ? pila.prendiGruppo() : pila.guardaGruppo();
    if (voci.length) return { voci, daPila: true };
    const e = await this._chiusaDallArchivio();
    return { voci: e ? await this._gruppoDallArchivio(e) : [], daPila: false };
  }

  // Quella che `riapriChiuse` porterebbe davanti adesso, senza riaprirla: { chiave, url, titolo, quante }, o null.
  async prossimaChiusa() {
    const { voci } = await this._prossimeChiuse();
    const v = SchedeChiuse.davantiFra(voci);
    return v ? { chiave: v.chiave || v.id, url: v.url || '', titolo: v.titolo || v.title || '', quante: voci.length } : null;
  }

  // Se `riapriChiusa` ridarebbe qualcosa adesso: la voce «Riapri scheda chiusa» è spenta senza (#1695).
  async ciSonoChiuse() {
    return (await this._prossimeChiuse()).voci.length > 0;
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
}

module.exports = { RiaperturaSchede };
