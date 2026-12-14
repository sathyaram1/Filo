// I tempi di risposta (#3181): i gesti che le superfici di Filo misurano e le attese fra più viste (pagina interna aperta,
// menu e riquadri, scheda nuova, cambio di scheda), con la classe del PC. Passa al servizio dei contatori, che tiene
// interruttore e incognito, solo chiavi degli elenchi chiusi di src/shared/contatoriTempi.js; mai un indirizzo o un testo.

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// Il mondo isolato dove si aspetta il fotogramma di una scheda: un requestAnimationFrame, niente della pagina si legge.
const MONDO = 3181;
const FOTOGRAMMA_JS = 'new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(performance.timeOrigin + performance.now()), 0)))';
// Un lotto di gesti da una superficie: oltre, una pagina che ne manda di più sta sbagliando, e il resto si scarta col log.
const LOTTO_MAX = 200;
// Un'apertura chiesta dal main da meno di così è la stessa navigazione che parte: non se ne registra un'altra.
const GIA_CHIESTA_MS = 5000;

function crea(dip = {}) {
  const contatori = dip.contatori;
  const T = dip.T || globalThis.SN_CONTATORI_TEMPI;
  const adesso = dip.adesso || (() => Date.now());
  const log = dip.log || ((...a) => console.warn('[contatori tempi]', ...a));
  const misuraPc = dip.pc || (() => {
    const os = require('node:os');
    const core = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
    return T.classePc(os.totalmem(), core);
  });
  let pc = null;
  const classe = () => {
    if (!pc) { try { pc = misuraPc(); } catch (_) { pc = { ram: T.IGNOTA, core: T.IGNOTA }; } }
    return pc;
  };
  // `incognito` vero salta; altrimenti decide anche il contesto della chiamata, come per ogni altro conto.
  const scrivi = (fn, incognito) => contatori.tempi(fn, { incognito: incognito ? true : null });
  const conti = (campo, chiavi, incognito) => {
    const l = chiavi.filter(Boolean);
    if (!l.length) return false;
    const reg = campo === 'gesti' ? T.registraGesto : T.registraAttesa;
    scrivi((ora) => l.map((k) => reg(ora, k, classe())).some(Boolean), incognito);
    return true;
  };
  const ms = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= T.ATTESA_MAX_MS ? v : null);

  // `pagina`: la superficie del mittente, decisa dal main dal suo indirizzo. Ogni voce è { e, g, ms } (un gesto) o
  // { a, ms } (un'attesa che solo la pagina vede): il resto del messaggio non entra.
  function gesti(pagina, lista, { incognito = false } = {}) {
    if (!T.PAGINE.includes(pagina) || !Array.isArray(lista)) return false;
    if (lista.length > LOTTO_MAX) log(`${lista.length} gesti in un lotto da ${pagina}: contati i primi ${LOTTO_MAX}`);
    const g = [];
    const a = [];
    for (const v of lista.slice(0, LOTTO_MAX)) {
      if (!v || typeof v !== 'object') continue;
      const t = ms(v.ms);
      if (t == null) continue;
      if (has(v, 'a')) {
        if (v.a === 'barra_home' && pagina === 'newtab') a.push(T.chiaveBarra(t));
        continue;
      }
      g.push(T.chiaveGesto(pagina, typeof v.e === 'string' ? v.e : '', v.g, t));
    }
    const fatto = conti('gesti', g, incognito);
    return conti('attese', a, incognito) || fatto;
  }

  // ── La pagina interna che si apre: dal gesto (l'apertura chiesta al main) al primo disegno e a quando si usa ───────
  const aperture = new WeakMap();
  const giaAperte = new Set();
  // `wc`: la vista della scheda; `riserva`: la pagina era già pronta e nascosta; `schedaNuova`: una scheda che nasce, che
  // sulla home è la scheda nuova (Ctrl+T, +).
  function apertura(wc, url, { riserva = false, schedaNuova = false, incognito = false, t0 = null } = {}) {
    const pagina = T.paginaDi(url);
    if (!wc || typeof wc !== 'object' || !T.PAGINE_APERTE.includes(pagina)) return false;
    const a = {
      pagina, riserva: !!riserva, schedaNuova: !!schedaNuova && pagina === 'newtab', incognito: !!incognito,
      t0: typeof t0 === 'number' ? t0 : adesso(),
    };
    // La pagina già pronta era caricata e ferma: disegna e si usa al primo fotogramma in vista, che si aspetta da qui.
    // Dalla pagina non si aspetta niente, perché una vista nascosta può dirsi visibile e aver già parlato al carico.
    if (a.riserva) {
      aperture.delete(wc);
      return dopoIlFotogramma(wc, a.t0, (d) => chiaviPagina(a, d, d), a.incognito);
    }
    aperture.set(wc, a);
    return true;
  }
  function chiaviPagina(a, disegno, usabile) {
    const prima = !giaAperte.has(a.pagina);
    giaAperte.add(a.pagina);
    const quale = { prima, riserva: a.riserva };
    return [
      T.chiavePagina(a.pagina, { ...quale, fase: 'disegno', ms: disegno }),
      T.chiavePagina(a.pagina, { ...quale, fase: 'usabile', ms: Math.max(usabile, disegno) }),
      a.schedaNuova ? T.chiaveSchedaNuova(a.riserva, disegno) : '',
    ];
  }
  // Dalla pagina: le ore (del sistema) del primo disegno e di quando si usa.
  function paginaPronta(wc, url, d) {
    const a = wc ? aperture.get(wc) : null;
    if (!a || T.paginaDi(url) !== a.pagina || !d || typeof d !== 'object') return false;
    aperture.delete(wc);
    const disegno = ms(Number(d.disegno) - a.t0);
    const usabile = ms(Number(d.usabile) - a.t0);
    if (disegno == null || usabile == null) return false;
    const prima = !giaAperte.has(a.pagina);
    giaAperte.add(a.pagina);
    const quale = { prima, riserva: a.riserva };
    return conti('attese', [
      T.chiavePagina(a.pagina, { ...quale, fase: 'disegno', ms: disegno }),
      T.chiavePagina(a.pagina, { ...quale, fase: 'usabile', ms: Math.max(usabile, disegno) }),
      a.schedaNuova ? T.chiaveSchedaNuova(a.riserva, disegno) : '',
    ], a.incognito);
  }

  // Il primo fotogramma di `wc` dopo adesso, come ora del sistema; null se non arriva (la finestra ridotta a icona non
  // disegna): allora non si conta niente, non era un'attesa della persona.
  const fotogramma = dip.fotogramma || ((wc) => wc.executeJavaScriptInIsolatedWorld(MONDO, [{ code: FOTOGRAMMA_JS }]));
  function dopoIlFotogramma(wc, t0, chiave, incognito) {
    if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return false;
    let timer = null;
    const scade = new Promise((r) => { timer = setTimeout(() => r(null), T.ATTESA_MAX_MS); });
    if (timer && typeof timer.unref === 'function') timer.unref();
    Promise.race([Promise.resolve().then(() => fotogramma(wc)), scade]).then((t) => {
      clearTimeout(timer);
      const d = t == null ? null : ms(Number(t) - t0);
      if (d != null) conti('attese', [].concat(chiave(d)), incognito);
    }, () => clearTimeout(timer));
    return true;
  }

  // ── Menu e riquadri che passano dal main: dal gesto alla vista che si vede o se ne va ─────────────────────────
  // `sotto`: la scheda che torna a vedersi quando lo strato se ne va; la chiusura finisce al suo fotogramma.
  function strato(nome, verso, t0, { incognito = false, sotto = null } = {}) {
    const inizio = Number(t0);
    if (!(inizio > 0)) return false;
    if (sotto) return dopoIlFotogramma(sotto, inizio, (d) => T.chiaveStrato(nome, verso, d), incognito);
    const t = ms(adesso() - inizio);
    return t != null && conti('attese', [T.chiaveStrato(nome, verso, t)], incognito);
  }

  // ── Il cambio di scheda: da activate al primo fotogramma della scheda, con l'età della scheda ─────────────────
  function cambio(wc, etaMs, { incognito = false } = {}) {
    if (!(Number(etaMs) >= 0)) return false;
    return dopoIlFotogramma(wc, adesso(), (d) => T.chiaveCambio(Number(etaMs), d), incognito);
  }

  // Una pagina interna che una pagina di Filo apre da sé (un link, l'Editor che passa a un altro documento): il main
  // non l'ha chiesta, e l'apertura parte dalla navigazione. Quelle chieste dal main sono già registrate.
  function navigazione(wc, url, { incognito = false } = {}) {
    const pagina = T.paginaDi(url);
    if (!wc || !T.PAGINE_INTERNE.includes(pagina)) return false;
    const a = aperture.get(wc);
    if (a && a.pagina === pagina && adesso() - a.t0 < GIA_CHIESTA_MS) return false;
    return apertura(wc, url, { incognito });
  }

  return { gesti, apertura, paginaPronta, strato, cambio, navigazione, classe };
}

// Per gli agganci: una misura che non c'è o che si rompe non ferma mai chi la chiama.
function misura(nome, ...args) {
  try {
    const m = globalThis.SN_CONTATORI_TEMPI_MAIN;
    return m && typeof m[nome] === 'function' ? m[nome](...args) : undefined;
  } catch (_) { return undefined; }
}

// L'incognito di chi manda: la finestra che lo tiene. Le viste accanto alle schede (barra, menu, avvisi, riquadri) hanno
// la sessione di sempre anche in una finestra incognito: per loro decide la finestra.
function incognitoDelMittente(wc) {
  try {
    const { BrowserWindow } = require('electron');
    const dentro = (v) => !!v && (v.webContents === wc || ((v.children || []).some(dentro)));
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w || w.isDestroyed()) continue;
      if (w.webContents === wc || dentro(w.contentView)) return !!w._filoIncognito;
    }
    return !!(wc && wc.session && typeof wc.session.isPersistent === 'function' && !wc.session.isPersistent());
  } catch (_) { return false; }
}

// I due canali delle superfici, col cancello di src/main/ipc.js: solo dal frame principale di un documento filo://, e la
// superficie si ricava dal suo indirizzo. `servizio`: chi dà il servizio dei tempi, creato dopo i canali.
function ascolta(servizio, cancello) {
  const T = globalThis.SN_CONTATORI_TEMPI;
  const mittente = (e) => {
    const f = e && e.senderFrame;
    const wc = e && e.sender;
    // Anche il frame principale che sta lasciando il posto a un'altra pagina di Filo: i gesti che l'hanno portata via
    // partono mentre se ne va, e il suo indirizzo è ancora quello della pagina dove sono nati.
    let principale = false;
    try { principale = !!f && !!wc && (f === wc.mainFrame || f.parent == null); } catch (_) { principale = false; }
    if (!principale) return null;
    const url = String(f.url || '');
    const pagina = T.paginaDi(url);
    return pagina ? { wc, url, pagina } : null;
  };
  cancello.on('filo:tempi', (e, lista) => {
    const m = mittente(e);
    const tempi = servizio();
    if (m && tempi) tempi.gesti(m.pagina, lista, { incognito: incognitoDelMittente(m.wc) });
  });
  cancello.on('filo:tempi-pagina', (e, d) => {
    const m = mittente(e);
    const tempi = servizio();
    if (m && tempi) tempi.paginaPronta(m.wc, m.url, d);
  });
}

// Le navigazioni che una pagina di Filo fa da sé verso un'altra pagina di Filo (#3181): le altre aperture le registra
// chi le chiede (tabs/apertura.js, tabs/navigazione.js).
function seguiNavigazioni(servizio, app) {
  if (!app || typeof app.on !== 'function') return;
  app.on('web-contents-created', (_e, wc) => {
    wc.on('did-start-navigation', (a, url, inPagina, principale) => {
      const d = a && typeof a === 'object' && typeof a.url === 'string' ? a : { url, isSameDocument: inPagina, isMainFrame: principale };
      if (!d.isMainFrame || d.isSameDocument) return;
      let da = '';
      try { da = String(wc.getURL() || ''); } catch (_) { da = ''; }
      const T = globalThis.SN_CONTATORI_TEMPI;
      const tempi = servizio();
      if (!T || !tempi || !T.paginaDi(da)) return;
      tempi.navigazione(wc, String(d.url || ''), { incognito: incognitoDelMittente(wc) });
    });
  });
}

module.exports = { crea, misura, ascolta, seguiNavigazioni, incognitoDelMittente, MONDO, LOTTO_MAX };
