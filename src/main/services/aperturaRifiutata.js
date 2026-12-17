// Se un file: o un data: che Chromium rifiuta a una pagina web era un'apertura dell'utente (#1318.3): lo dicono i
// segnali di Chromium e il clic vero, mai la pagina né una ricerca nel suo DOM dopo il fatto. Non mostra avvisi: li
// mostra chi lo chiama. Prove: tests/unit/aperturaRifiutata.test.mjs, tests/indirizzo-fermato-avvisa.spec.mjs.

const { indirizzoRifiutatoDaChromium } = require('./indirizzoFermato');

// Il diario si accende al primo segno di vita dell'utente sulla pagina e si spegne dopo questa pausa: acceso sempre
// costerebbe un ascolto per ogni scheda, acceso al clic arriverebbe dopo il rifiuto.
const ACCESO_MS = 10_000;
// Il clic su un collegamento lo riferisce il preload in modo sincrono; il rifiuto arriva da un altro canale.
const ATTESA_MS = 60;
const INPUT_CHE_ACCENDONO = new Set(['mouseMove', 'mouseDown', 'mouseUp', 'rawKeyDown', 'keyDown', 'touchStart', 'gestureTap', 'gestureTapDown']);

// Chromium accorcia gli indirizzi lunghi nel messaggio con «...» in mezzo.
function stessoIndirizzo(pieno, scritto) {
  const a = String(pieno || '');
  const b = String(scritto || '');
  if (!a || !b) return false;
  if (a === b) return true;
  const i = b.indexOf('...');
  return i > 100 && a.length > b.length && a.startsWith(b.slice(0, i));
}

// Dove nasce nello script un riquadro o un rifiuto, come la dice Chromium: due eventi dalla stessa riga sono lo stesso gesto.
function firma(pila) {
  const f = pila && Array.isArray(pila.callFrames) ? pila.callFrames[0] : null;
  return f ? `${f.scriptId}:${f.lineNumber}:${f.columnNumber}` : '';
}

// PURA. `rifiuto`: { url, fonte, script, firma }; `segni`, raccolti dal gesto in poi: `navigazioni` [{ frameId, url }]
// che Chromium ha messo in programma, `radice` l'id della pagina intera, `riquadri` le firme dei riquadri nati,
// `collegamenti` gli indirizzi dei collegamenti cliccati davvero.
// Un'apertura cambia la pagina intera o apre una finestra; un riquadro, un'immagine, un suono, una richiesta no.
function eApertura(rifiuto, segni = {}) {
  if (!rifiuto || !rifiuto.url) return false;
  const nav = (segni.navigazioni || []).filter((n) => stessoIndirizzo(n.url, rifiuto.url));
  if (nav.length) return nav.some((n) => !!segni.radice && n.frameId === segni.radice);
  if (rifiuto.fonte !== 'security') return false;
  if ((segni.collegamenti || []).some((u) => stessoIndirizzo(u, rifiuto.url))) return true;
  // Senza navigazione in programma resta una finestra nuova (da script) o un caricamento dentro la pagina. Un riquadro
  // nato col file dentro è rifiutato dalla stessa riga che lo inserisce: un altro riquadro dello stesso clic non conta.
  if (rifiuto.firma && (segni.riquadri || []).includes(rifiuto.firma)) return false;
  return !!rifiuto.script;
}

function diario(wc) {
  if (!wc._filoDiarioRifiuti) wc._filoDiarioRifiuti = { navigazioni: [], riquadri: [], collegamenti: [], radice: '', acceso: false, pronto: 0, mio: false, spegni: null, da: 0 };
  return wc._filoDiarioRifiuti;
}

// Il collegamento a un file o a un data: che l'utente ha cliccato davvero (il preload lo riferisce prima che parta).
function collegamentoCliccato(wc, url) {
  const s = String(url || '');
  if (!wc || !/^(?:file|data):/i.test(s) || s.length > 65536) return;
  const d = diario(wc);
  d.collegamenti = d.collegamenti.filter((c) => Date.now() - c.t < ACCESO_MS).slice(-7);
  d.collegamenti.push({ url: s, t: Date.now() });
}

// `paginaWeb(wc)`: se la pagina è un sito; `gestoDa(wc)`: l'istante in cui è cominciato l'ultimo gesto vero, o 0;
// `suApertura(wc, url)`: chiamato per ogni rifiuto che era un'apertura dell'utente.
function segui(wc, { paginaWeb, gestoDa, suApertura }) {
  if (!wc || wc._filoRifiutiSeguiti) return;
  wc._filoRifiutiSeguiti = true;
  const d = diario(wc);
  const dbg = wc.debugger;
  const su = (_e, metodo, p) => {
    if (metodo === 'Page.frameScheduledNavigation' || metodo === 'Page.frameRequestedNavigation') {
      d.navigazioni.push({ frameId: String(p.frameId || ''), url: String(p.url || ''), t: Date.now() });
      d.navigazioni = d.navigazioni.slice(-20);
    } else if (metodo === 'Page.frameAttached') {
      d.riquadri.push({ t: Date.now(), firma: firma(p.stack) });
      d.riquadri = d.riquadri.slice(-20);
    } else if (metodo === 'Page.frameNavigated' && p.frame && !p.frame.parentId) {
      d.radice = String(p.frame.id || d.radice);
    } else if (metodo === 'Log.entryAdded') {
      const v = p && p.entry;
      // Log.enable rimanda anche le righe di prima: valgono solo quelle nate col diario acceso.
      if (!v || v.level !== 'error' || !(Number(v.timestamp) >= d.da)) return;
      const url = indirizzoRifiutatoDaChromium(v.text);
      if (url) giudica({ url, fonte: String(v.source || ''), script: !!v.stackTrace, firma: firma(v.stackTrace) });
    }
  };
  const giudica = (rifiuto) => {
    const gesto = gestoDa(wc);
    // Un diario acceso dopo l'inizio del gesto può aver perso il riquadro nato col clic: meglio tacere che un avviso falso.
    if (!gesto || !d.pronto || d.pronto > gesto) return;
    setTimeout(() => {
      if (wc.isDestroyed()) return;
      const dopo = (t) => t >= gesto - 5;
      const segni = {
        radice: d.radice,
        navigazioni: d.navigazioni.filter((n) => dopo(n.t)),
        riquadri: d.riquadri.filter((r) => dopo(r.t)).map((r) => r.firma),
        collegamenti: d.collegamenti.filter((c) => dopo(c.t)).map((c) => c.url),
      };
      if (eApertura(rifiuto, segni)) suApertura(wc, rifiuto.url);
    }, ATTESA_MS);
  };
  const spegni = () => {
    d.spegni = null;
    if (!d.acceso || wc.isDestroyed()) return;
    d.acceso = false;
    d.pronto = 0;
    try { dbg.removeListener('message', su); } catch (_) {}
    try {
      dbg.sendCommand('Page.disable').catch(() => {});
      dbg.sendCommand('Log.disable').catch(() => {});
      if (d.mio) dbg.detach();
    } catch (_) {}
    d.mio = false;
  };
  const accendi = () => {
    if (d.spegni) clearTimeout(d.spegni);
    d.spegni = setTimeout(spegni, ACCESO_MS);
    if (d.acceso) return;
    try {
      if (!dbg.isAttached()) { dbg.attach('1.3'); d.mio = true; }
    } catch (_) { return; }
    d.acceso = true;
    d.da = Date.now();
    d.pronto = 0;
    dbg.on('message', su);
    const pagina = dbg.sendCommand('Page.enable').then(() => dbg.sendCommand('Page.getFrameTree')).then((r) => {
      if (r && r.frameTree && r.frameTree.frame) d.radice = String(r.frameTree.frame.id || '');
    });
    Promise.all([pagina, dbg.sendCommand('Log.enable')]).then(() => { if (d.acceso) d.pronto = Date.now(); }, () => {});
  };
  // Il collegamento sotto il puntatore quando l'utente preme, letto da Chromium in un mondo nostro: anche dentro un
  // componente chiuso, che il preload non vede (#1871). Prima del clic, non dopo: la pagina non fa in tempo a cambiarlo.
  const collegamentoSotto = (input) => {
    if (!d.pronto || !d.radice || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return;
    let zoom = 1;
    try { zoom = wc.getZoomFactor() || 1; } catch (_) {}
    const x = Math.round(input.x / zoom);
    const y = Math.round(input.y / zoom);
    // Un mondo per documento: crearne uno a ogni clic li accumulerebbe finché la pagina resta aperta.
    const mondo = () => (d.mondo && d.mondo.radice === d.radice ? Promise.resolve(d.mondo.id)
      : dbg.sendCommand('Page.createIsolatedWorld', { frameId: d.radice, worldName: 'filo-aperture' })
        .then((w) => { d.mondo = { radice: d.radice, id: w.executionContextId }; return w.executionContextId; }));
    const nodo = (n, id) => dbg.sendCommand('DOM.resolveNode', { backendNodeId: n.backendNodeId, executionContextId: id });
    Promise.all([dbg.sendCommand('DOM.getNodeForLocation', { x, y, ignorePointerEventsNone: false }), mondo()])
      .then(([n, id]) => nodo(n, id).catch(() => { d.mondo = null; return mondo().then((nuovo) => nodo(n, nuovo)); }))
      .then((r) => dbg.sendCommand('Runtime.callFunctionOn', {
        objectId: r.object.objectId, returnByValue: true,
        functionDeclaration: 'function () { var e = this.nodeType === 1 ? this : this.parentElement; var a = e && e.closest("a[href],area[href]"); return a ? String(a.href) : ""; }',
      }))
      .then((r) => { if (r && r.result && typeof r.result.value === 'string') collegamentoCliccato(wc, r.result.value); })
      .catch(() => {});
  };
  wc.on('input-event', (_e, input) => {
    if (!input || !paginaWeb(wc)) return;
    if (input.type === 'mouseDown') collegamentoSotto(input);
    if (INPUT_CHE_ACCENDONO.has(input.type)) accendi();
  });
  wc.on('destroyed', () => { if (d.spegni) clearTimeout(d.spegni); });
}

module.exports = { eApertura, stessoIndirizzo, segui, collegamentoCliccato, ACCESO_MS };
