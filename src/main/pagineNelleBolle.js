// Le pagine nelle bolle della chat (#2385): una vista per pagina, in sandbox, nella partizione senza rete, posata dove la
// home dice che sta la bolla e ritagliata dalla colonna. Non decide cosa una pagina può fare: lo fa la porta
// (src/main/services/portaPagine.js). Regole: src/shared/pagineBolle.js; prove: tests/pagine-nelle-bolle.spec.mjs.

const path = require('node:path');
const { app, session, WebContentsView, View } = require('electron');

const PRELOAD = path.join(__dirname, '..', 'preload', 'pagina-bolla-preload.js');
const PB = () => globalThis.SN_PAGINE_BOLLE;
const MSG = () => globalThis.SN_MSG.MSG;
const vivo = (wc) => !!wc && !wc.isDestroyed();
const metriche = () => { try { return app.getAppMetrics(); } catch (_) { return []; } };

// Il codice delle pagine aperte, che il protocollo della partizione serve: id → html. Uno per id, anche fra finestre.
const codici = new Map();

// Rete zero per la partizione intera: la CSP non copre navigazioni, WebRTC né la risoluzione anticipata dei nomi.
let sessione = null;
function laSessione() {
  if (sessione) return sessione;
  const P = PB();
  // Il marchio fa negare ogni permesso alla nascita (permessiPagine), prima che una pagina possa chiedere.
  const ses = require('./services/sessioni').diPagineBolle(() => session.fromPartition(P.PARTIZIONE, { cache: false }));
  // Ogni connessione che sfuggisse a webRequest (preconnect, dns-prefetch, ICE) va a un proxy che non c'è: niente esce.
  // Nessuna pagina si carica prima che il proxy valga: se non si applica, la pagina non si apre.
  ses._filoPagineSenzaRete = Promise.resolve(ses.setProxy({ proxyRules: 'socks5://127.0.0.1:9', proxyBypassRules: '<-loopback>' }));
  const prefisso = `${P.SCHEMA}:`;
  ses.webRequest.onBeforeRequest((d, cb) => {
    const id = String(d.url || '').startsWith(prefisso) ? d.url.slice(prefisso.length) : '';
    cb({ cancel: !(d.resourceType === 'mainFrame' && codici.has(id)) });
  });
  ses.protocol.handle(P.SCHEMA, (req) => {
    const html = codici.get(String(req.url || '').slice(prefisso.length));
    if (html == null) return new Response('', { status: 404 });
    return new Response(html, {
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': P.CSP, 'x-content-type-options': 'nosniff' },
    });
  });
  try { ses.setDevicePermissionHandler(() => false); } catch (_) {}
  for (const ev of ['select-hid-device', 'select-serial-port', 'select-usb-device']) {
    try {
      ses.on(ev, (e, ...resto) => {
        e.preventDefault();
        const cb = resto.find((x) => typeof x === 'function');
        if (cb) { if (ev === 'select-serial-port') cb(''); else cb(); }
      });
    } catch (_) {}
  }
  ses.on('will-download', (e, item) => { e.preventDefault(); try { item.cancel(); } catch (_) {} });
  sessione = ses;
  return ses;
}

class PagineNelleBolle {
  // `vistaDi(wc)`: la vista della scheda che contiene quella home; `davanti(wc)`: se è la scheda che si vede.
  constructor(win, { vistaDi, davanti }) {
    this.win = win;
    this.vistaDi = vistaDi;
    this.davanti = davanti;
    this.vive = new Map(); // id → stato della pagina aperta
    this.controllo = null;
  }

  // La home dice quali pagine sono in vista o vicine: quelle si aprono, e una che nessuna home vuole più si chiude.
  // La stessa chat può stare in due home (due schede, la chat accanto a un sito): la pagina è una, e sta in quella che
  // si vede (`posti`: home → dove sta la bolla lì).
  async posaDa(host, elenco) {
    if (!vivo(host)) return;
    const voluti = new Map();
    for (const x of Array.isArray(elenco) ? elenco.slice(0, PB().LIMITI.viveMax) : []) {
      if (x && PB().idValido(x.id)) voluti.set(x.id, x);
    }
    for (const [id, v] of [...this.vive]) if (!voluti.has(id)) this._lascia(v, host);
    for (const [id, x] of voluti) {
      if (!this.vive.has(id)) {
        const pagina = await require('./services/portaPagine').trova(id, typeof x.chatId === 'string' ? x.chatId : '');
        if (!pagina || !vivo(host)) continue;
        if (!this.vive.has(id)) this._nuova(host, pagina);
      }
      const v = this.vive.get(id);
      const nuovo = !v.posti.has(host);
      v.posti.set(host, {
        x: +x.x || 0, y: +x.y || 0, larghezza: Math.max(0, +x.larghezza || 0), altezza: Math.max(0, +x.altezza || 0),
        ritaglio: x.ritaglio && typeof x.ritaglio === 'object' ? x.ritaglio : null, coperta: x.coperta === true,
      });
      if (nuovo) {
        this._segui(host);
        if (v.altezza) this._dici(v, { altezza: v.altezza }, [host]);
        if (v.ferma) this._dici(v, { ferma: true }, [host]);
      }
      if (!v.vista && !v.ferma) this._apri(v);
    }
    this.posa();
  }

  riprova(host, id) {
    const v = this.vive.get(id);
    if (!v || !v.posti.has(host) || !v.ferma) return false;
    v.ferma = false;
    this._apri(v);
    this.posa();
    return true;
  }

  _nuova(host, pagina) {
    const v = { id: pagina.id, pagina, host, posti: new Map(), vista: null, cornice: null, wc: null, ferma: false, fonti: [], letti: [], gesti: PB().gesti(), battito: 0, altezza: 0 };
    this.vive.set(v.id, v);
    return v;
  }

  _segui(host) {
    if (host._filoPagineSeguita) return;
    host._filoPagineSeguita = true;
    const via = () => { for (const v of [...this.vive.values()]) this._lascia(v, host); };
    host.once('destroyed', via);
    host.on('did-navigate', via);
    host.on('render-process-gone', via);
  }

  _lascia(v, host) {
    if (!v.posti.delete(host)) return;
    if (!v.posti.size) this._chiudi(v);
    else if (v.host === host) this._passa(v, v.posti.keys().next().value);
  }

  // La pagina cambia home: i gesti e le conferme di prima erano di quella di prima.
  _passa(v, host) {
    v.host = host;
    v.gesti = PB().gesti();
    if (!v.cornice) return;
    try { this.win.contentView.removeChildView(v.cornice); } catch (_) {}
    this._inserisci(v);
  }

  // Ogni apertura riparte da capo, dallo stato del turno che ha scritto la pagina.
  _apri(v) {
    const ses = laSessione();
    const vista = new WebContentsView({
      webPreferences: {
        session: ses, preload: PRELOAD, sandbox: true, contextIsolation: true, nodeIntegration: false,
        nodeIntegrationInSubFrames: false, nodeIntegrationInWorker: false, webviewTag: false, spellcheck: false,
        backgroundThrottling: false, disableDialogs: true, navigateOnDragDrop: false, autoplayPolicy: 'document-user-activation-required',
      },
    });
    const cornice = new View();
    cornice.addChildView(vista);
    cornice.setVisible(false);
    try { vista.setBorderRadius(8); } catch (_) {}
    const wc = vista.webContents;
    wc._filoPaginaBolla = true;
    Object.assign(v, { vista, cornice, wc, fonti: [], letti: [], compito: null, gesti: PB().gesti(), gestoAlle: 0, tastoAlle: 0, battito: Date.now(), altezza: 0, fuori: 0, fuoriPrima: null });
    try { wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); } catch (_) {}
    const link = (url) => { this._link(v, url); };
    wc.setWindowOpenHandler((d) => { link(d.url); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { e.preventDefault(); link(url); });
    wc.on('will-frame-navigate', (e) => { if (!e.isMainFrame) e.preventDefault(); });
    wc.on('will-redirect', (e) => e.preventDefault());
    wc.on('will-attach-webview', (e) => e.preventDefault());
    wc.on('select-bluetooth-device', (e, _elenco, cb) => { e.preventDefault(); cb(''); });
    wc.on('enter-html-full-screen', () => { try { wc.executeJavaScript('document.exitFullscreen().catch(()=>{})'); } catch (_) {} });
    const segna = () => { v.gesti.segna(); v.gestoAlle = Date.now(); };
    wc.on('input-event', (_e, input) => {
      const g = PB().eGesto(input);
      if (g === 'clic') segna();
      else if (g === 'tasto') v.tastoAlle = Date.now();
    });
    // Invio o spazio valgono un clic solo su un bottone o un link: lo dice la porta, e solo subito dopo il tasto vero.
    wc.ipc.on('pagina-bolla:tasto', (e) => {
      if (e.sender !== wc || !v.tastoAlle || Date.now() - v.tastoAlle > PB().LIMITI.tastoMs) return;
      v.tastoAlle = 0;
      segna();
    });
    // La rotella che la pagina non usa scorre la chat, come sopra ogni altra bolla.
    wc.ipc.on('pagina-bolla:rotella', (e, d) => {
      if (e.sender !== wc) return;
      const dy = Math.max(-5000, Math.min(5000, Math.round(+(d && d.dy) || 0)));
      if (dy) this._dici(v, { rotella: dy }, [v.host]);
    });
    wc.on('render-process-gone', () => this._ferma(v));
    wc.on('unresponsive', () => this._ferma(v));
    // Una pagina che si chiude da sé (window.close) smette di funzionare come una caduta: la bolla offre di riprovare.
    wc.once('destroyed', () => { if (v.wc === wc) this._ferma(v); });
    try { require('./shortcuts').collegaScorciatoie(wc, this.win); } catch (_) {}
    wc.ipc.on('pagina-bolla:battito', (e) => { if (e.sender === wc) v.battito = Date.now(); });
    wc.ipc.on('pagina-bolla:altezza', (e, h) => {
      if (e.sender !== wc) return;
      v.battito = Date.now();
      const n = Math.max(0, Math.min(100000, Math.round(+h || 0)));
      if (n === v.altezza) return;
      v.altezza = n;
      this._dici(v, { altezza: n });
    });
    // La porta risponde solo alla vista di questa pagina, dal suo frame principale.
    wc.ipc.handle('pagina-bolla:porta', async (e, m) => {
      if (e.sender !== wc || e.senderFrame !== wc.mainFrame || v.wc !== wc) return { ok: false, errore: 'Mittente non riconosciuto.' };
      const Porta = require('./services/portaPagine');
      const op = m && m.op;
      try {
        if (op === 'azione') return await Porta.azione(v, m.a, m.b);
        if (op === 'chiedi') return await Porta.chiedi(v, m.a);
        if (op === 'leggi') return await Porta.leggi(v, m.a);
      } catch (err) {
        console.warn('[Filo] porta della pagina', op, err?.message || err);
        return { ok: false, errore: 'Non è riuscito.' };
      }
      return { ok: false, errore: 'Richiesta sconosciuta.' };
    });
    codici.set(v.id, PB().conDoctype(v.pagina.html));
    ses._filoPagineSenzaRete.then(
      () => { if (v.wc === wc && vivo(wc)) wc.loadURL(`${PB().SCHEMA}:${v.id}`).catch(() => {}); },
      () => { if (v.wc === wc) this._ferma(v); },
    );
    this._inserisci(v);
    this._sorveglia();
  }

  // Subito sopra la scheda che contiene la home: sotto menu, avvisi e conferme di Filo, che restano sopra.
  _inserisci(v) {
    const sotto = this.vistaDi(v.host);
    const figli = this.win.contentView.children;
    const i = sotto ? figli.indexOf(sotto) : -1;
    try { this.win.contentView.addChildView(v.cornice, i >= 0 ? i + 1 : undefined); } catch (_) {}
  }

  _link(v, url) {
    // Un collegamento nella pagina non apre niente da solo: dopo un clic è la stessa azione che apre un indirizzo in chat.
    if (!/^https?:\/\//i.test(String(url || ''))) return;
    if (!v.gesti.c_e() || Date.now() - (v.gestoAlle || 0) > PB().LIMITI.linkMs) return;
    require('./services/portaPagine').azione(v, 'NAVIGA', { url: String(url) }).catch(() => {});
  }

  _dici(v, extra, home = [...v.posti.keys()]) {
    for (const h of home) {
      if (!vivo(h)) continue;
      try { require('./services/impostazioniPerOrigine').spingiAllaScheda(h, { type: MSG().PAGINE_BOLLE_STATO, id: v.id, ...extra }); } catch (_) {}
    }
  }

  // Un ciclo infinito o la memoria piena fermano solo la pagina: si chiude, e la bolla offre di riprovare.
  _ferma(v) {
    if (v.ferma) return;
    this._stacca(v, { forza: true });
    v.ferma = true;
    this._dici(v, { ferma: true });
  }

  _sorveglia() {
    if (this.controllo) return;
    const L = PB().LIMITI;
    let prima = PB().misura(metriche());
    this.controllo = setInterval(() => {
      for (const v of this.vive.values()) if (v.wc && !vivo(v.wc)) this._ferma(v);
      const aperte = [...this.vive.values()].filter((v) => v.wc && vivo(v.wc));
      if (!aperte.length) { clearInterval(this.controllo); this.controllo = null; return; }
      const adesso = Date.now();
      const ora = PB().misura(metriche());
      const { cresciuta, pid: colpevole } = PB().cresciutaFuori(prima, ora);
      for (const v of aperte) {
        if (adesso - v.battito > L.silenzioMs) { this._ferma(v); continue; }
        let pid = 0;
        try { pid = v.wc.getOSProcessId(); } catch (_) {}
        if (v.fuoriPrima == null) v.fuoriPrima = prima.fuori;
        if (pid && pid === colpevole) v.fuori += cresciuta;
        const altrove = Math.min(v.fuori, Math.max(0, ora.fuori - v.fuoriPrima));
        if ((ora.dentro.get(pid) || 0) + altrove > L.memoriaMB * 1024) this._ferma(v);
      }
      prima = ora;
    }, L.controlloMs);
  }

  posa() {
    for (const v of this.vive.values()) {
      if (!v.cornice) continue;
      const davanti = [...v.posti.keys()].find((h) => vivo(h) && this.davanti(h));
      if (davanti && davanti !== v.host) this._passa(v, davanti);
      const area = davanti ? this.vistaDi(davanti) : null;
      const d = v.posti.get(v.host);
      const r = d && d.ritaglio;
      if (!area || !d || d.coperta || !r || !(r.larghezza > 0) || !(r.altezza > 0)) { v.cornice.setVisible(false); continue; }
      const b = area.getBounds();
      let z = 1;
      try { z = v.host.getZoomFactor() || 1; } catch (_) {}
      const px = (n) => Math.round(n * z);
      v.cornice.setBounds({ x: b.x + px(r.x), y: b.y + px(r.y), width: px(r.larghezza), height: px(r.altezza) });
      v.vista.setBounds({ x: px(d.x - r.x), y: px(d.y - r.y), width: px(d.larghezza), height: px(d.altezza) });
      try { if (v.wc.getZoomFactor() !== z) v.wc.setZoomFactor(z); } catch (_) {}
      v.cornice.setVisible(true);
    }
  }

  _stacca(v, { forza = false } = {}) {
    const { cornice, wc } = v;
    v.vista = null;
    v.cornice = null;
    v.wc = null;
    codici.delete(v.id);
    try { if (cornice) this.win.contentView.removeChildView(cornice); } catch (_) {}
    if (vivo(wc)) {
      try { if (forza) wc.forcefullyCrashRenderer(); } catch (_) {}
      try { wc.close(); } catch (_) {}
    }
  }

  _chiudi(v) {
    this._stacca(v);
    this.vive.delete(v.id);
  }

  // Le pagine aperte, per le prove e per chi conta i processi.
  aperte() { return [...this.vive.values()].filter((v) => v.wc && vivo(v.wc)).map((v) => v.id); }
}

module.exports = { PagineNelleBolle, laSessione };
