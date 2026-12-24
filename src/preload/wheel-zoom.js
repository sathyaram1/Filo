// Zoom della pagina nel preload: la modalità rotella (clic centrale), Ctrl+rotella e il riquadro con la percentuale.
// Qui si ascoltano solo gesti VERI, e il campo vale i tasti battuti, mai il valore che ha nel documento: lì arriva anche il sito.
// Chi prende i tasti e i riquadri: src/main/tabs/tabZoom.js. Regole: patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md.

const path = require('node:path');

function caricaRegole() {
  try { require(path.join(__dirname, '..', 'shared', 'zoomPagina.js')); } catch (_) {}
  return (typeof globalThis !== 'undefined' && globalThis.SN_ZOOM) || null;
}

function durataPredefinita() {
  if (!globalThis.SN_CONST) { try { require(path.join(__dirname, '..', 'shared', 'constants.js')); } catch (_) {} }
  return globalThis.SN_CONST.opzioniZoomPagina().riquadroMs;
}

// Un evento che la pagina si scrive da sola arriva identico a questi
// ascoltatori: lo zoom si muove solo per quelli del browser (#686).
function gestoVero(e) { return !!(e && e.isTrusted); }

// Cosa sta sotto il puntatore si legge da tutto il percorso dell'evento: dentro
// un componente della pagina il bersaglio è solo il suo guscio (#686.1 giro 9).
function percorso(e) {
  try { const p = e.composedPath(); if (p && p.length) return p; } catch (_) {}
  return e && e.target ? [e.target] : [];
}

const eLink = (n) => !!(n && n.nodeType === 1 && n.matches && n.matches('a[href], area[href]'));
function suUnLink(e) {
  return percorso(e).some(eLink);
}

// Lo stesso, risalendo da un nodo anche oltre i componenti: per la pressione che solo il main ha visto.
function nodoSuUnLink(n) {
  for (let i = 0; n && i < 200; i++) {
    if (eLink(n)) return true;
    n = n.parentNode || n.host || null;
  }
  return false;
}

// Un campo in cui si scrive: lì il clic che chiude la modalità ci mette anche il
// cursore, e dove il clic centrale incolla (src/shared/zoomPagina.js) resta del sistema.
const SCRIVIBILI = /^(|text|search|url|tel|email|password|number)$/;
function incollaQui(e, Z) {
  return incollaSu(percorso(e)[0], Z);
}

function incollaSu(nodo, Z) {
  if (!Z || typeof Z.centraleIncolla !== 'function' || !Z.centraleIncolla(typeof process !== 'undefined' ? process.platform : '')) return false;
  return scrivibileNodo(nodo);
}

function scrivibile(e) {
  return scrivibileNodo(percorso(e)[0]);
}

function scrivibileNodo(t) {
  if (t && t.nodeType === 3) t = t.parentElement;
  if (!t || t.nodeType !== 1) return false;
  try {
    if (t.ownerDocument && t.ownerDocument.designMode === 'on') return true;
    if (t.isContentEditable) return true;
    const tag = String(t.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA') return !t.readOnly && !t.disabled;
    if (tag === 'INPUT') return SCRIVIBILI.test(String(t.type || '').toLowerCase()) && !t.readOnly && !t.disabled;
  } catch (_) {}
  return false;
}

// Sulla FINESTRA, in cattura, e dal preload: prima di qualunque script della
// pagina, che quindi non può zittirli (#686). Un documento riscritto
// (document.open) li cancella con i suoi: si rimettono, gli stessi, appena la
// radice cambia; `alCambio` butta lo stato che viveva nel documento vecchio.
function tieniAscoltatori(elenco, alCambio) {
  const metti = () => {
    for (const [tipo, fn, o] of elenco) {
      try { window.addEventListener(tipo, fn, o); } catch (_) {}
    }
  };
  metti();
  let radice = document.documentElement;
  try {
    new MutationObserver(() => {
      if (document.documentElement === radice) return;
      radice = document.documentElement;
      try { if (alCambio) alCambio(); } catch (_) {}
      metti();
    }).observe(document, { childList: true });
  } catch (_) {}
}

// Un riquadro che la pagina riempie da sé (about:blank scritto, come negli
// editor di testo ricco) non ha un preload suo: i suoi gesti li ascolta il
// frame che lo contiene, con gli stessi ascoltatori (#686.1). Chi ha un preload
// suo lo dice con `__filoZoomQui`, nel mondo isolato dove il sito non scrive.
function haPreload(w) {
  try { return w.__filoZoomQui === true; } catch (_) { return true; }
}

// Un riquadro dentro un componente chiuso della pagina (shadow DOM) non si vede
// dal documento: glielo si chiede dal suo interno, nel mondo isolato di Filo
// (999, dove il sito non scrive), e lui si presenta al primo frame che veglia.
const MONDO_FILO = 999;
const PRESENTATI = `(() => { try {
  if (window.__filoZoomQui === true) return;
  for (let p = window.parent, prima = window; p && p !== prima; prima = p, p = p.parent) {
    if (typeof p.__filoZoomAggancia === 'function') { p.__filoZoomAggancia(window); return; }
  }
} catch (_) {} })();`;

function vegliaRiquadri(elenco, webFrame) {
  const agganciati = new WeakMap();
  function aggancia(w) {
    if (!w || w === window) return;
    let doc = null;
    try { doc = w.document; } catch (_) { return; }
    if (!doc || haPreload(w)) return;
    let stato = agganciati.get(w);
    if (!stato) {
      const avvolti = elenco.map(([tipo, fn, o]) => [tipo, (e) => { if (!haPreload(w)) fn(e); }, o]);
      avvolti.push(['pointerover', sopra, true]);
      stato = { avvolti, doc: null, radice: null };
      agganciati.set(w, stato);
    }
    for (const [tipo, fn, o] of stato.avvolti) {
      try { w.addEventListener(tipo, fn, o); } catch (_) {}
    }
    if (stato.doc === doc) return;
    stato.doc = doc;
    stato.radice = doc.documentElement;
    try {
      new MutationObserver(() => {
        if (doc.documentElement === stato.radice) return;
        stato.radice = doc.documentElement;
        aggancia(w);
      }).observe(doc, { childList: true });
    } catch (_) {}
    try { for (const f of doc.querySelectorAll('iframe, frame')) guarda(f); } catch (_) {}
  }
  // Un riquadro che carica il suo indirizzo non si tocca, né per nome né alla cieca: perderebbe il preload (#1560).
  const finestra = (el) => globalThis.SN_RIQUADRI_IN_ARRIVO?.finestra(el) || null;
  const guardati = new WeakSet();
  function guarda(el) {
    try {
      if (!guardati.has(el)) {
        guardati.add(el);
        el.addEventListener('load', () => aggancia(finestra(el)));
      }
      aggancia(finestra(el));
    } catch (_) {}
  }
  let ultimaRicerca = 0;
  function cercaNascosti() {
    if (!webFrame) return;
    const ora = Date.now();
    if (ora - ultimaRicerca < 200) return;
    if (globalThis.SN_RIQUADRI_IN_ARRIVO?.qualcunoInArrivo() !== false) return;
    ultimaRicerca = ora;
    const visita = (f) => {
      let c = null;
      try { c = f.firstChild; } catch (_) { return; }
      for (; c; c = c.nextSibling) {
        try {
          const p = c.executeJavaScriptInIsolatedWorld(MONDO_FILO, [{ code: PRESENTATI }]);
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {}
        visita(c);
      }
    };
    visita(webFrame);
  }
  try { globalThis.__filoZoomAggancia = (w) => aggancia(w); } catch (_) {}

  // Il puntatore che entra in un riquadro passa prima dal suo elemento: è lì
  // che lo si aggancia, anche se è nato o è stato riscritto dopo. Dentro un
  // componente l'evento arriva col suo ospite: il riquadro sta nel percorso
  // se il componente è aperto, altrimenti lo si cerca fra i frame figli.
  const riquadro = (t) => !!(t && (t.tagName === 'IFRAME' || t.tagName === 'FRAME'));

  // Anche appena nato: un puntatore che c'era già sopra quando la pagina l'ha riempito non ci entra mai, e i
  // suoi gesti restavano senza Filo (#686.8).
  function guardaTutti(n) {
    try {
      if (riquadro(n)) { guarda(n); return; }
      if (!n || typeof n.getElementsByTagName !== 'function' || (n !== document && !n.firstElementChild)) return;
      for (const tag of ['iframe', 'frame']) for (const f of Array.from(n.getElementsByTagName(tag))) guarda(f);
    } catch (_) {}
  }
  try {
    new MutationObserver((lista) => {
      for (const m of lista) for (const n of m.addedNodes) if (n.nodeType === 1) guardaTutti(n);
    }).observe(document, { childList: true, subtree: true });
  } catch (_) {}
  guardaTutti(document);
  function sopra(e) {
    let t = e && e.target;
    if (!riquadro(t)) { try { t = e.composedPath()[0]; } catch (_) {} }
    if (riquadro(t)) { aggancia(finestra(t)); return; }
    cercaNascosti();
  }
  return sopra;
}

// Ctrl+rotella e pizzico vanno prima al sito, come in Chrome (D65): Filo zooma solo se, finita la consegna,
// nessuno l'ha annullato. Il gesto non annullato Chromium lo segnala anche come zoom-changed: quello è l'eco.
function dopoIlSito(e, fai) {
  setTimeout(() => { if (!e.defaultPrevented) fai(); }, 0);
}

// I gesti di un documento che non è quello del riquadro con la percentuale (un
// riquadro incorporato, o uno che la pagina riempie da sé) partono come gesti:
// un punto di quel documento non si misura mai contro il riquadro (#686.1 giro 9).
// `s`: modalita(), campoAperto(), ctrlRotella() (Ctrl+rotella è nostra), fattore(), manda(gesto).
function gestiDiUnRiquadro(Z, s) {
  let suppressContextMenu = false;
  let centralePreso = false;
  let medioDetto = null;

  // Si dice già qui: fra questo evento e il mousedown il riquadro può montare tutto Filo, più dell'attesa del frame
  // principale (ATTESA_DOCUMENTO_MS), che allora decide senza sapere del link.
  function onPointerDown(e) {
    medioDetto = null;
    if (e.button === 1 && e.pointerType === 'mouse' && gestoVero(e)) medioDetto = diciMedio(e);
  }
  function diciMedio(e) {
    const lascia = !s.modalita() && !!(suUnLink(e) || incollaQui(e, Z));
    s.manda(lascia ? { tipo: 'medio', lascia } : { tipo: 'medio' });
    return { lascia };
  }

  function onMouseDown(e) {
    if (!gestoVero(e)) return;
    if (e.button === 1) {
      const { lascia } = medioDetto || diciMedio(e);
      medioDetto = null;
      if (lascia) return;
      e.preventDefault();
      e.stopPropagation();
      centralePreso = true;
      return;
    }
    // Il numero aperto nel riquadro di passaggio si applica con un clic altrove, anche qui dentro.
    if (!s.modalita()) { if (s.campoAperto()) s.manda({ tipo: 'esci' }); return; }
    if (e.button === 2) suppressContextMenu = true;
    if (e.button !== 0 || !scrivibile(e)) {
      e.preventDefault();
      e.stopPropagation();
    }
    s.manda({ tipo: 'esci' });
  }

  function onContextMenu(e) {
    if (!suppressContextMenu) return;
    suppressContextMenu = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function onMouseUp(e) {
    if (!gestoVero(e) || e.button !== 1 || !centralePreso) return;
    centralePreso = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function onWheel(e) {
    if (!gestoVero(e)) return;
    if (s.modalita()) {
      e.preventDefault();
      e.stopPropagation();
      s.manda({ tipo: 'rotella', dy: e.deltaY });
      return;
    }
    if (!(e.ctrlKey || e.metaKey) || !s.ctrlRotella()) return;
    const dy = Z ? Z.scattoRotella(e, s.fattore()) : e.deltaY;
    dopoIlSito(e, () => s.manda({ tipo: 'ctrl', dy }));
  }

  // Col campo della percentuale aperto il tasto è del campo, anche se il fuoco
  // l'ha portato qui il sito (#686.1 giro 7); di solito lo prende già il main.
  function onKeyDown(e) {
    if (!gestoVero(e)) return;
    if (s.campoAperto()) {
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'v') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      s.manda({ tipo: 'tasto', key: String(e.key || '') });
      return;
    }
    if (!s.modalita()) return;
    e.preventDefault();
    e.stopPropagation();
    s.manda({ tipo: 'esci' });
  }

  return {
    gesti: [
      ['pointerdown', onPointerDown, true],
      ['mousedown', onMouseDown, true],
      ['mouseup', onMouseUp, true],
      ['contextmenu', onContextMenu, true],
      ['wheel', onWheel, { capture: true, passive: false }],
      ['keydown', onKeyDown, true],
    ],
    azzera() { suppressContextMenu = false; centralePreso = false; medioDetto = null; },
  };
}

module.exports = function setupWheelZoom(webFrame, opts) {
  if (!webFrame || typeof document === 'undefined') return;
  const pageZoom = !!(opts && opts.pageZoom);
  const ipc = (opts && opts.ipcRenderer) || null;
  // Solo le pagine di Filo possono dire «lo zoom me lo faccio io»: il marcatore
  // sta nel documento, e su un sito lo scriverebbe il sito (#686).
  const interna = !!(opts && opts.interna);

  // Lo zoom cambia anche da fuori (main, un'altra scheda dello stesso sito): il main tiene valori in px CSS
  // della scheda (l'altezza degli avvisi della barra, #588.5) e va avvisato a ogni cambio, da qualunque parte.
  if (ipc && typeof ipc.send === 'function' && typeof matchMedia === 'function') {
    const osservaZoom = () => {
      try {
        matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
          try { ipc.send('filo:zoom-cambiato'); } catch (_) {}
          osservaZoom();
        }, { once: true });
      } catch (_) {}
    };
    osservaZoom();
  }

  const Z = caricaRegole();
  const ZOOM_STEP = Z ? Z.PASSO : 0.5;
  const MIN_LEVEL = Z ? Z.MIN_LIVELLO : -5;
  const MAX_LEVEL = Z ? Z.MAX_LIVELLO : 5;

  let zoomMode = false;
  // Il riquadro mostrato di passaggio da un gesto che non è la modalità (Ctrl +/−, Ctrl+rotella, pizzico, chat):
  // sparisce da solo dopo `durataPassaggio`, regolabile dall'utente (#1284).
  let passaggio = false;
  let timerPassaggio = null;
  // Finché il main non ha risposto vale il predefinito della regola, mai un numero scritto qui (#1720.1).
  let durataPassaggio = null;
  const durataInUso = () => durataPassaggio ?? durataPredefinita();
  let badge = null;
  let coda = null;
  let percentInput = null;
  let suppressContextMenu = false;
  // Il rilascio di un clic centrale preso dallo zoom: su Linux incollerebbe la
  // selezione nel campo che ha il fuoco, ovunque si sia cliccato.
  let centralePreso = false;
  // Il numero nel riquadro: lo scrivono solo i tasti veri, dopo un clic vero
  // nel campo (#686.1: col comando di inserimento testo del browser il sito
  // scriveva un «25» che valeva come battuto, e poi toglieva il fuoco).
  const campo = { valore: '100', fresco: false };
  let inModifica = false;
  // Quando Filo ha preso l'ultima rotella: la segnalazione di Chromium che segue è un'eco.
  let rotellaPresa = 0;

  function currentPercent() {
    try { return Math.round(webFrame.getZoomFactor() * 100); }
    catch (_) { return 100; }
  }

  function letturaLivello() {
    try { return webFrame.getZoomLevel(); } catch (_) { return 0; }
  }

  function mostraCampo() {
    if (!percentInput) return;
    percentInput.value = campo.valore;
    try { percentInput.setSelectionRange(campo.valore.length, campo.valore.length); } catch (_) {}
  }

  // Il numero che l'utente vede: su una pagina che scala il proprio foglio (l'editor) è il suo.
  function percentualeVista() {
    const p = percentualePropria();
    return p == null ? currentPercent() : p;
  }

  function mostraPercentuale() {
    campo.valore = String(percentualeVista());
    campo.fresco = false;
    mostraCampo();
  }

  // Il campo segue lo zoom vero anche mentre è aperto: vale l'ultima azione, e un numero battuto prima di
  // uno zoom fatto dopo non lo annulla alla chiusura (#686.6). Il tasto dopo sostituisce, come dopo il clic.
  function refreshPercent() {
    campo.valore = String(percentualeVista());
    campo.fresco = inModifica;
    mostraCampo();
    ricontrollaPosto();
  }

  // Il tasto destro chiede e azzera lo zoom da QUI, non con un evento sul
  // documento che userebbe anche il sito (#686). Su una pagina che scala il
  // proprio contenuto il numero è il suo, non il 100% fermo della finestra.
  try {
    globalThis.SN_ZOOM_PAGINA = {
      percentuale: () => percentualeVista(),
      azzera: () => { eseguiZoom({ verso: 'reset' }); },
      // I valori dell'icona della dimensione nel tasto destro a icone (#2555).
      imposta: (p) => { eseguiZoom({ percentuale: p }); },
      // Rotella e valori con gli scatti di Ctrl +/−: una regola sola per tutte le strade.
      passo: (verso) => { eseguiZoom({ verso: verso > 0 ? 'in' : 'out' }); },
      scatti: () => (Z && typeof Z.scatti === 'function' ? Z.scatti(letturaLivello()) : []),
    };
  } catch (_) {}

  // Ogni cambio di zoom è un evento del filo (#867): una raffica di tasti o di rotella è UN cambio,
  // detto al main quando si ferma. Quello chiesto in chat lo registra il main con la risposta (`daRichiesta`).
  let raffica = null;
  function annotaZoom(prima) {
    if (!ipc || typeof ipc.send !== 'function') return;
    if (!raffica) raffica = { prima, timer: null };
    clearTimeout(raffica.timer);
    raffica.timer = setTimeout(() => {
      const r = raffica;
      raffica = null;
      const dopo = currentPercent();
      if (r && r.prima !== dopo) { try { ipc.send('filo:zoom-registra', { prima: r.prima, dopo }); } catch (_) {} }
    }, 800);
  }

  // Unico punto che scrive lo zoom del webFrame, dentro i limiti condivisi. Il livello va al main, che lo ricorda per
  // il sito (src/main/tabs/zoomPerSito.js); quello rimesso dalla memoria non è un cambio dell'utente.
  function setLevel(level, { daRichiesta = false, daMemoria = false } = {}) {
    const prima = currentPercent();
    const clamped = Z ? Z.limita(level) : Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, level));
    try { webFrame.setZoomLevel(clamped); } catch (_) {}
    refreshPercent();
    if (daMemoria) return;
    mostraDiPassaggio();
    if (ipc && typeof ipc.send === 'function') { try { ipc.send('filo:zoom-livello', clamped); } catch (_) {} }
    if (!daRichiesta) annotaZoom(prima);
  }

  // Col campo aperto le cifre le prende il main prima di qualunque frame (src/main/tabs/tabZoom.js).
  function avvisaCampo(aperto) {
    if (!ipc || typeof ipc.send !== 'function') return;
    try { ipc.send('filo:zoom-campo', aperto); } catch (_) {}
  }

  function iniziaModifica() {
    if (!percentInput) return;
    inModifica = true;
    campo.fresco = true;
    avvisaCampo(true);
    try { percentInput.focus(); percentInput.select(); } catch (_) {}
  }

  function chiudiModifica() {
    if (inModifica) avvisaCampo(false);
    inModifica = false;
    try { if (percentInput && document.activeElement === percentInput) percentInput.blur(); } catch (_) {}
    riarmaPassaggio();
  }

  function battiNelCampo(key) {
    if (!inModifica) return;
    const r = Z ? Z.tastoCampo(campo, key) : { valore: campo.valore, fresco: false, azione: null };
    campo.valore = r.valore;
    campo.fresco = r.fresco;
    mostraCampo();
    if (r.azione === 'applica') applicaCampo();
    else if (r.azione === 'annulla') annullaCampo();
  }

  function incollaNelCampo(testo) {
    if (!inModifica) return;
    const cifre = String(testo || '').replace(/[^\d]/g, '').slice(0, Z ? Z.CIFRE_CAMPO : 6);
    if (!cifre) return;
    campo.valore = cifre;
    campo.fresco = false;
    mostraCampo();
  }

  function applicaCampo() {
    if (!inModifica) return;
    const battuto = campo.valore;
    chiudiModifica();
    eseguiZoom({ percentuale: battuto });
    mostraPercentuale();
  }

  function annullaCampo() {
    chiudiModifica();
    mostraPercentuale();
  }

  // Elementi HTML anche in un documento che HTML non è (un'immagine SVG aperta
  // da sola): lì createElement darebbe un nodo senza stile, e il riquadro non c'era.
  const XHTML = 'http://www.w3.org/1999/xhtml';
  const crea = (tag) => document.createElementNS(XHTML, tag);

  // `all: initial` in testa: dentro il dialogo del sito, o sotto la sua radice,
  // il riquadro non eredita il testo maiuscolo, spaziato o in ombra del sito.
  function makeBadge() {
    const el = crea('div');
    el.id = '__filo-zoom-badge';
    el.setAttribute('role', 'status');
    try { el.setAttribute('popover', 'manual'); } catch (_) {}
    Object.assign(el.style, {
      all: 'initial', direction: 'ltr', unicodeBidi: 'isolate', whiteSpace: 'nowrap',
      position: 'fixed', inset: 'auto', top: '12px', right: '12px', zIndex: '2147483647',
      margin: '0', border: 'none', overflow: 'visible', width: 'auto', height: 'auto',
      maxWidth: 'none', maxHeight: 'none',
      background: 'rgba(20,20,20,0.88)', color: '#fff',
      font: '12px/1.4 system-ui, -apple-system, sans-serif',
      padding: '6px 10px', borderRadius: '8px', pointerEvents: 'auto',
      boxShadow: '0 2px 8px rgba(0,0,0,0.35)', userSelect: 'none',
      display: 'flex', alignItems: 'center', gap: '0',
    });
    el.appendChild(document.createTextNode('zoom '));

    const input = crea('input');
    input.id = '__filo-zoom-percent';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.setAttribute('aria-label', 'Percentuale zoom');
    Object.assign(input.style, {
      all: 'initial', width: '3.4em', textAlign: 'right', background: 'transparent',
      color: '#fff', border: 'none',
      borderBottom: '1px dashed rgba(255,255,255,0.55)',
      font: 'inherit', padding: '0 1px', margin: '0', outline: 'none',
    });
    el.appendChild(input);
    percentInput = input;

    coda = document.createTextNode('%');
    el.appendChild(coda);
    return el;
  }

  // «rotella per zoomare» solo in modalità: di passaggio la rotella scorre la pagina.
  function scriviCoda() {
    if (coda) coda.data = zoomMode ? '%, rotella per zoomare' : '%';
  }

  // Il riquadro sta nello strato superiore del documento, sopra frameset, dialoghi e tutto schermo;
  // col dialogo modale aperto sta DENTRO il dialogo, perché il resto della pagina diventa intoccabile.
  function ospite() {
    let modale = null;
    try { const m = document.querySelectorAll('dialog:modal'); modale = m[m.length - 1] || null; } catch (_) {}
    return modale || document.documentElement;
  }

  function mettiInCima() {
    if (!badge) return;
    const dove = ospite();
    if (!dove) return;
    try {
      if (badge.parentNode !== dove) dove.appendChild(badge);
      if (typeof badge.showPopover !== 'function') return;
      if (badge.matches(':popover-open')) badge.hidePopover();
      badge.showPopover();
    } catch (_) {}
    inCimaPrima = altriInCima();
  }

  // Nello strato superiore vince l'ultimo arrivato: una notifica del sito aperta
  // dopo il riquadro gli sta sopra. Il riquadro deve essere quello che si vede.
  function coperto() {
    try {
      const r = badge.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return false;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
      const sopra = document.elementFromPoint(x, y);
      return !!(sopra && sopra !== badge && !badge.contains(sopra));
    } catch (_) { return false; }
  }

  // Chi entra nello strato superiore dopo il riquadro gli sta sopra anche se non
  // prende i clic, e lì elementFromPoint non lo vede: conta l'arrivo.
  let inCimaPrima = [];
  function altriInCima() {
    try {
      return Array.from(document.querySelectorAll(':popover-open, dialog:modal, :fullscreen'))
        .filter((el) => el !== badge);
    } catch (_) { return []; }
  }
  function arrivatoQualcuno() {
    const ora = altriInCima();
    const nuovo = ora.some((el) => !inCimaPrima.includes(el));
    inCimaPrima = ora;
    return nuovo;
  }

  // Un dialogo che si apre o si chiude, un tutto schermo o un livello del sito
  // arrivato dopo, a riquadro aperto: lo controlla anche la guardia, senza gesti.
  // Sullo schermo il riquadro ha sempre la stessa misura, come gli altri riquadri di Filo nella pagina:
  // al 300% copriva il titolo, al 33% non si leggeva (#686.1 giro 10). La guardia segue anche lo zoom cambiato altrove.
  let scalaFatta = 0;
  function scalaRiquadro() {
    if (!badge) return;
    let f = 1;
    try { f = webFrame.getZoomFactor(); } catch (_) {}
    if (!(f > 0) || f === scalaFatta) return;
    scalaFatta = f;
    try { badge.style.zoom = String(1 / f); } catch (_) {}
  }

  function ricontrollaPosto() {
    if (!(zoomMode || passaggio) || !badge) return;
    scalaRiquadro();
    let fuori = !badge.isConnected || badge.parentNode !== ospite();
    try { if (!fuori && badge.showPopover && !badge.matches(':popover-open')) fuori = true; } catch (_) {}
    if (arrivatoQualcuno()) fuori = true;
    if (!fuori && coperto()) fuori = true;
    if (fuori) mettiInCima();
  }

  let guardia = null;
  function avviaGuardia() {
    if (guardia) return;
    try { guardia = setInterval(ricontrollaPosto, 250); } catch (_) { guardia = null; }
  }
  function fermaGuardia() {
    if (!guardia) return;
    try { clearInterval(guardia); } catch (_) {}
    guardia = null;
  }

  // I riquadri incorporati devono sapere se la modalità è aperta, per fermare
  // la rotella e i clic che cadono dentro di loro (src/main/tabs/tabZoom.js).
  function avvisaModalita() {
    if (!ipc || typeof ipc.send !== 'function') return;
    try { ipc.send('filo:zoom-modalita', zoomMode); } catch (_) {}
  }

  // Lo sfondo che un sito dà a ogni livello in primo piano (::backdrop) velerebbe
  // la pagina intera: la regola dell'utente con !important vince su quelle del sito.
  let veloTolto = null;
  function togliVelo() {
    if (veloTolto != null || !webFrame || typeof webFrame.insertCSS !== 'function') return;
    try {
      veloTolto = webFrame.insertCSS('#__filo-zoom-badge::backdrop{background:transparent!important;'
        + 'backdrop-filter:none!important;filter:none!important;opacity:0!important}', { cssOrigin: 'user' });
    } catch (_) { veloTolto = null; }
  }
  function rimettiVelo() {
    if (veloTolto == null) return;
    try { webFrame.removeInsertedCSS(veloTolto); } catch (_) {}
    veloTolto = null;
  }

  function apriRiquadro() {
    if (!badge) { badge = makeBadge(); scalaFatta = 0; }
    scriviCoda();
    scalaRiquadro();
    togliVelo();
    mettiInCima();
    avviaGuardia();
  }

  function chiudiRiquadro() {
    fermaGuardia();
    try { if (badge && badge.parentNode) badge.parentNode.removeChild(badge); } catch (_) {}
    rimettiVelo();
  }

  function fermaTimerPassaggio() {
    if (timerPassaggio) { try { clearTimeout(timerPassaggio); } catch (_) {} }
    timerPassaggio = null;
  }

  // Mentre si scrive il numero il riquadro resta; il conto riparte quando si smette.
  function riarmaPassaggio() {
    fermaTimerPassaggio();
    if (!passaggio || inModifica) return;
    try { timerPassaggio = setTimeout(nascondiPassaggio, durataInUso()); } catch (_) {}
  }

  function mostraDiPassaggio() {
    if (zoomMode) return;
    const giaAperto = passaggio;
    passaggio = true;
    try {
      if (!giaAperto) { apriRiquadro(); if (!inModifica) mostraPercentuale(); }
    } catch (_) {}
    riarmaPassaggio();
  }

  function nascondiPassaggio() {
    fermaTimerPassaggio();
    if (!passaggio || inModifica) return;
    passaggio = false;
    chiudiRiquadro();
  }

  function enter() {
    if (zoomMode) return;
    zoomMode = true;
    const daPassaggio = passaggio;
    passaggio = false;
    fermaTimerPassaggio();
    try {
      apriRiquadro();
      if (!daPassaggio) { inModifica = false; mostraPercentuale(); }
      document.documentElement.style.cursor = 'zoom-in';
    } catch (_) {}
    try { document.documentElement.dataset.filoZoomMode = '1'; } catch (_) {}
    avvisaModalita();
  }

  // Uscire NON azzera lo zoom raggiunto; un numero battuto e non ancora
  // confermato vale, come quando si esce dal campo con un clic.
  function exit() {
    if (!zoomMode) return;
    applicaCampo();
    zoomMode = false;
    chiudiRiquadro();
    try { document.documentElement.style.cursor = ''; } catch (_) {}
    try { delete document.documentElement.dataset.filoZoomMode; } catch (_) {}
    avvisaModalita();
  }

  function toggle() { if (zoomMode) exit(); else enter(); }

  function isInBadge(target) {
    return !!(badge && target && (target === badge || (badge.contains && badge.contains(target))));
  }

  // Un clic vero che cade dove si VEDE il riquadro vale per il riquadro, anche se
  // la pagina lo ha reso intoccabile (dialogo modale, anche dentro un componente chiuso).
  function cadeSu(el, e) {
    if (!el || !el.isConnected) return false;
    try {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0
        && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    } catch (_) { return false; }
  }

  // Uno scatto, un passo dei tasti, per la porta unica: nell'editor scala il foglio, non la finestra (#686.2).
  function passoModalita(deltaY) {
    if (!deltaY) return;
    eseguiZoom({ verso: deltaY < 0 ? 'in' : 'out' });
  }

  // `scatto` in unità di scatto (src/shared/zoomPagina.js): 100 è un passo dei tasti.
  function ctrlRotella(scatto) {
    setLevel(Z ? Z.livelloDopoRotella(letturaLivello(), scatto) : letturaLivello() - scatto * ZOOM_STEP / 100);
  }

  function fattore() {
    try { return webFrame.getZoomFactor(); } catch (_) { return 1; }
  }

  function pageHandlesZoom() {
    if (!interna) return false;
    try { return document.documentElement.dataset.filoOwnZoom === '1'; }
    catch (_) { return false; }
  }

  // Una pagina che zooma da sé tiene la finestra al 100%: il numero lo dice lei.
  function percentualePropria() {
    if (!pageHandlesZoom()) return null;
    try {
      const p = Z ? Z.leggiPercentuale(document.documentElement.dataset.filoOwnZoomPercent) : null;
      return p == null ? null : Math.round(p);
    } catch (_) { return null; }
  }

  // Porta UNICA dello zoom: tasti, rotella, riquadro, menu del tasto destro e
  // chat passano di qui. Ritorna l'esito da riferire, o null quando una pagina
  // che zooma da sé non dichiara il proprio numero: meglio tacere che inventarlo.
  function eseguiZoom(spec) {
    // L'editor scala il foglio: il comando gli si CONSEGNA (su Mac questa è
    // l'unica strada del tasto). Il verso sta nel nome dell'evento, perché un
    // `detail` non passa fra i due mondi; la percentuale passa dal dataset.
    if (pageHandlesZoom()) {
      const chiesto = Z ? Z.leggiPercentuale(spec && spec.percentuale) : null;
      try {
        if (chiesto != null) {
          document.documentElement.dataset.filoZoomTarget = String(chiesto);
          document.dispatchEvent(new Event('filo:zoom-set'));
        } else {
          const nomi = { in: 'filo:zoom-in', out: 'filo:zoom-out', reset: 'filo:zoom-reset' };
          const verso = spec && nomi[spec.verso];
          if (verso) document.dispatchEvent(new Event(verso));
        }
      } catch (_) {}
      const p = percentualePropria();
      if (p == null) return null;
      return {
        percentuale: p,
        richiesto: chiesto == null ? null : Math.round(chiesto),
        limitato: chiesto != null && Math.round(chiesto) !== p,
      };
    }
    const esito = Z ? Z.risolvi(letturaLivello(), spec) : null;
    if (!esito) return null;
    const prima = currentPercent();
    setLevel(esito.livello, { daRichiesta: !!(spec && spec.rid) });
    return { prima, percentuale: currentPercent(), richiesto: esito.richiesto, limitato: esito.limitato, min: esito.min, max: esito.max };
  }

  // ── Ascoltatori ─────────────────────────────────────────────────────────
  // Il centrale apre e chiude la modalità (e ferma l'autoscroll nativo); sui
  // link, fuori dalla modalità, resta nativo. In modalità QUALSIASI clic fuori
  // dal riquadro la chiude; il clic nel campo apre la modifica del numero.
  //
  // Una pressione della rotella la vedono due: il documento (questo, un riquadro incorporato o uno agganciato), che
  // sa se cade su un link o un campo, e il main, che la vede anche quando la pagina la spegne (#686.5, #686.8).
  // Si appaiano: chi arriva prima decide, l'altro conta come la stessa pressione. Il main da solo aspetta un poco
  // il documento, poi guarda cosa c'è sotto il punto.
  const medi = { dom: [], main: [], attesa: null };
  const ATTESA_DOCUMENTO_MS = 150;
  function pota(lista) {
    const ora = Date.now();
    while (lista.length && ora - lista[0] > 1000) lista.shift();
  }
  function decidiMedio(lascia) {
    if (!zoomMode && lascia) return;
    toggle();
  }
  function medioDalDocumento(lascia) {
    pota(medi.main);
    if (medi.attesa) {
      clearTimeout(medi.attesa);
      medi.attesa = null;
      decidiMedio(lascia);
      return;
    }
    if (medi.main.length) { medi.main.shift(); return; }
    medi.dom.push(Date.now());
    decidiMedio(lascia);
  }
  function medioDalMain(p) {
    pota(medi.dom);
    if (medi.dom.length) { medi.dom.shift(); return; }
    if (medi.attesa) {
      clearTimeout(medi.attesa);
      medi.attesa = null;
      medi.main.push(Date.now());
      decidiMedio(lasciaAlPunto(p));
    }
    medi.attesa = setTimeout(() => {
      medi.attesa = null;
      medi.main.push(Date.now());
      decidiMedio(lasciaAlPunto(p));
    }, ATTESA_DOCUMENTO_MS);
  }

  // Cosa c'è sotto la pressione che il documento non ha visto, anche dentro i riquadri e i componenti aperti.
  function lasciaAlPunto(p) {
    if (zoomMode) return false;
    const f = fattore();
    let x = Number(p && p.x) / f;
    let y = Number(p && p.y) / f;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    let doc = document;
    let el = null;
    for (let i = 0; i < 8 && doc; i++) {
      let qui = null;
      try { qui = doc.elementFromPoint(x, y); } catch (_) {}
      for (let j = 0; qui && qui.shadowRoot && j < 20; j++) {
        let dentro = null;
        try { dentro = qui.shadowRoot.elementFromPoint(x, y); } catch (_) {}
        if (!dentro || dentro === qui) break;
        qui = dentro;
      }
      if (!qui) break;
      el = qui;
      if (qui.tagName !== 'IFRAME' && qui.tagName !== 'FRAME') break;
      let sotto = null;
      try { sotto = globalThis.SN_RIQUADRI_IN_ARRIVO?.documento(qui) || null; } catch (_) {}
      if (!sotto) break;
      try {
        const r = qui.getBoundingClientRect();
        x -= r.left + qui.clientLeft;
        y -= r.top + qui.clientTop;
      } catch (_) { break; }
      doc = sotto;
    }
    return !!el && (nodoSuUnLink(el) || incollaSu(el, Z));
  }

  function onMouseDown(e) {
    if (!gestoVero(e)) return;
    if (e.button === 1) {
      const lascia = !zoomMode && (suUnLink(e) || incollaQui(e, Z));
      if (!lascia) {
        e.preventDefault();
        e.stopPropagation();
        centralePreso = true;
      }
      medioDalDocumento(lascia);
      return;
    }
    if (!zoomMode) { sulPassaggio(e); return; }
    ricontrollaPosto();
    const dentro = isInBadge(e.target);
    if (dentro || cadeSu(badge, e)) {
      const sulCampo = e.target === percentInput || cadeSu(percentInput, e);
      if (sulCampo && e.button === 0) {
        e.preventDefault();
        iniziaModifica();
      }
      if (!dentro) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (e.button === 2) suppressContextMenu = true; // il destro chiude e basta
    if (e.button === 0 && scrivibile(e)) { exit(); return; }
    e.preventDefault();
    e.stopPropagation();
    exit();
  }

  // Il riquadro di passaggio si tocca come quello della modalità: un clic sul numero lo apre per scriverci, un clic
  // fuori applica quello che si è scritto. Fuori dal riquadro il clic resta della pagina.
  function sulPassaggio(e) {
    if (!passaggio || !badge) return;
    ricontrollaPosto();
    const dentro = isInBadge(e.target);
    if (dentro || cadeSu(badge, e)) {
      const sulCampo = e.target === percentInput || cadeSu(percentInput, e);
      if (sulCampo && e.button === 0) {
        e.preventDefault();
        fermaTimerPassaggio();
        iniziaModifica();
      }
      if (!dentro) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (inModifica) applicaCampo();
  }

  function onContextMenu(e) {
    if (!suppressContextMenu) return;
    suppressContextMenu = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function onMouseUp(e) {
    if (!gestoVero(e) || e.button !== 1 || !centralePreso) return;
    centralePreso = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function onWheel(e) {
    if (!gestoVero(e)) return;
    if (zoomMode) {
      e.preventDefault();
      e.stopPropagation();
      rotellaPresa = Date.now();
      passoModalita(e.deltaY);
      return;
    }
    if (!pageZoom || !(e.ctrlKey || e.metaKey) || pageHandlesZoom()) return;
    rotellaPresa = Date.now();
    const scatto = Z ? Z.scattoRotella(e, fattore()) : e.deltaY;
    dopoIlSito(e, () => { rotellaPresa = Date.now(); ctrlRotella(scatto); });
  }

  function onKeyDown(e) {
    if (!gestoVero(e)) return;
    // Il numero si sta battendo: i tasti restano suoi anche se il fuoco se n'è
    // andato, perché toglierlo a metà numero lo può fare anche il sito.
    if (inModifica && percentInput) {
      e.stopPropagation();
      try { if (document.activeElement !== percentInput) percentInput.focus(); } catch (_) {}
      // Ctrl+V incolla (lo prende onPaste); le altre combinazioni non scrivono.
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'v') return;
      e.preventDefault();
      // Ctrl +/−/0 restano zoom anche col campo aperto, e il campo li segue (#686.6).
      const versoCampo = pageZoom && Z ? Z.tastoZoom(e) : null;
      if (versoCampo) { eseguiZoom({ verso: versoCampo }); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      battiNelCampo(e.key);
      return;
    }
    // In modalità un tasto qualsiasi esce. I tasti dello zoom qui non arrivano
    // da una scheda (li prende il main): questa strada serve alle finestre
    // di login, che di scheda non hanno niente.
    if (zoomMode) {
      e.preventDefault();
      e.stopPropagation();
      exit();
      return;
    }
    if (!pageZoom) return;
    const verso = Z ? Z.tastoZoom(e) : null;
    if (!verso) return;
    e.preventDefault();
    e.stopPropagation();
    eseguiZoom({ verso });
  }

  function onPaste(e) {
    if (!gestoVero(e) || !inModifica || !percentInput || e.target !== percentInput) return;
    e.preventDefault();
    e.stopPropagation();
    let testo = '';
    try { testo = String(e.clipboardData.getData('text') || ''); } catch (_) {}
    incollaNelCampo(testo);
  }

  // Quello che il campo mostra lo decide Filo: un testo messo dentro da altri
  // (anche col comando di inserimento del browser) si rimette com'era.
  function onInput(e) {
    if (percentInput && e.target === percentInput && percentInput.value !== campo.valore) mostraCampo();
  }

  // I gesti fatti dentro un riquadro incorporato: arrivano dal main, o dai
  // riquadri che la pagina riempie da sé, agganciati da qui.
  function applicaGesto(g) {
    const gesto = Z ? Z.gestoValido(g) : null;
    if (!gesto) return;
    if (gesto.tipo === 'rotella' || gesto.tipo === 'ctrl') rotellaPresa = Date.now();
    if (gesto.tipo === 'medio') medioDalDocumento(gesto.lascia === true);
    else if (gesto.tipo === 'esci') { if (zoomMode) exit(); else applicaCampo(); }
    else if (gesto.tipo === 'rotella') { if (zoomMode) passoModalita(gesto.dy); }
    else if (gesto.tipo === 'ctrl') { if (pageZoom && !zoomMode && !pageHandlesZoom()) ctrlRotella(gesto.dy); }
    else if (gesto.tipo === 'reset') eseguiZoom({ verso: 'reset' });
    else if (gesto.tipo === 'tasto') battiNelCampo(gesto.key);
  }

  try { globalThis.__filoZoomQui = true; } catch (_) {}
  const gesti = [
    ['mousedown', onMouseDown, true],
    ['mouseup', onMouseUp, true],
    ['contextmenu', onContextMenu, true],
    ['wheel', onWheel, { capture: true, passive: false }],
    ['keydown', onKeyDown, true],
  ];
  const daiRiquadri = gestiDiUnRiquadro(Z, {
    modalita: () => zoomMode,
    campoAperto: () => inModifica,
    ctrlRotella: () => pageZoom && !pageHandlesZoom(),
    fattore,
    manda: applicaGesto,
  });
  tieniAscoltatori([
    ...gesti,
    ['paste', onPaste, true],
    ['input', onInput, true],
    ['fullscreenchange', () => { if (zoomMode || passaggio) mettiInCima(); }, true],
    ['pointerover', vegliaRiquadri(daiRiquadri.gesti, webFrame), true],
  ], () => {
    // Il documento vecchio se n'è andato col riquadro e i suoi ascoltatori.
    const eraAperta = zoomMode;
    zoomMode = false;
    passaggio = false;
    fermaTimerPassaggio();
    if (inModifica) avvisaCampo(false);
    inModifica = false;
    fermaGuardia();
    badge = null;
    coda = null;
    percentInput = null;
    suppressContextMenu = false;
    centralePreso = false;
    daiRiquadri.azzera();
    rimettiVelo();
    if (eraAperta) avvisaModalita();
  });

  if (pageZoom && interna && ipc && typeof ipc.send === 'function') {
    // Il numero di una pagina che zooma da sé lo deve sapere anche il main,
    // che altrimenti riferirebbe in chat il 100% della finestra (#686).
    // Il foglio lo scala solo un gesto dell'utente: la sua percentuale si mostra come quella della finestra.
    document.addEventListener('filo:zoom-proprio', () => {
      const p = percentualePropria();
      if (p != null) { try { ipc.send('filo:zoom-proprio', p); } catch (_) {} }
      refreshPercent();
      mostraDiPassaggio();
    });
  }

  if (!ipc || typeof ipc.on !== 'function') return;

  // I tasti (presi dal main prima della pagina, anche col focus sulla barra o
  // in un riquadro), la barra dei menu e la chat. La chat porta anche una
  // percentuale esatta e un `rid`: chi ha chiesto «al 900%» deve sapere dove
  // è finito.
  if (pageZoom) {
    ipc.on('filo:zoom-key', (_e, payload) => {
      const spec = (payload && typeof payload === 'object') ? payload : { verso: payload };
      const rid = spec.rid ? String(spec.rid) : '';
      const esito = eseguiZoom(spec);
      if (!rid || typeof ipc.send !== 'function') return;
      try { ipc.send('filo:zoom-applicato', { rid, ...(esito || { sconosciuto: true }) }); } catch (_) {}
    });
  }

  // Ctrl+rotella visto da Chromium: vale solo se nessuno qui l'ha preso, e una
  // volta per scatto (la segnalazione può arrivare doppia nello stesso istante).
  // Il gesto di un riquadro arriva per un'altra strada e può passare dopo: si aspetta un poco.
  if (pageZoom) {
    let ultimaSegnalazione = 0;
    ipc.on('filo:zoom-rotella', (_e, verso) => {
      if (verso !== 'in' && verso !== 'out') return;
      const ora = Date.now();
      const prima = rotellaPresa;
      if (ora - prima < 1000 || ora - ultimaSegnalazione < 30) return;
      ultimaSegnalazione = ora;
      setTimeout(() => { if (rotellaPresa === prima) eseguiZoom({ verso }); }, 80);
    });
  }

  // Lo zoom che Filo ricorda per questo sito, mandato dal main all'arrivo del documento (#2767).
  if (pageZoom) {
    ipc.on('filo:zoom-ricordato', (_e, livello) => {
      const n = Number(livello);
      if (!Number.isFinite(n) || pageHandlesZoom()) return;
      setLevel(n, { daMemoria: true });
    });
  }

  // Le cifre del campo, prese dal main prima di qualunque frame.
  ipc.on('filo:zoom-campo-tasto', (_e, t) => {
    if (!t || typeof t !== 'object') return;
    if (typeof t.incolla === 'string') incollaNelCampo(t.incolla);
    else if (typeof t.key === 'string') battiNelCampo(t.key);
  });

  ipc.on('filo:zoom-gesto', (_e, g) => applicaGesto(g));

  ipc.on('filo:zoom-medio', (_e, p) => medioDalMain(p && typeof p === 'object' ? p : {}));
  ipc.on('filo:zoom-destro', () => {
    if (!passaggio) return;
    if (inModifica) applicaCampo();
    nascondiPassaggio();
  });

  // La durata del riquadro di passaggio la normalizza il main; la si richiede quando le impostazioni cambiano.
  ipc.on('filo:zoom-durata', (_e, ms) => {
    const n = Number(ms);
    if (Number.isFinite(n) && n > 0) { durataPassaggio = n; riarmaPassaggio(); }
  });
  const chiediDurata = () => { try { ipc.send('filo:zoom-chiedi-durata'); } catch (_) {} };
  ipc.on('filo:broadcast', (_e, msg) => {
    if (msg && msg.type === 'settings_updated') chiediDurata();
  });
  chiediDurata();
};

// In un riquadro incorporato: niente zoom né riquadro propri (lo zoom è della
// scheda intera), solo i gesti veri, passati al frame principale dal main.
module.exports.riquadro = function setupRiquadro(webFrame, opts) {
  const ipc = (opts && opts.ipcRenderer) || null;
  if (!ipc || typeof ipc.send !== 'function' || typeof document === 'undefined') return;
  const Z = caricaRegole();
  let modalita = false;
  let campoAperto = false;
  // Lo stato si aggiorna subito, senza aspettare il giro dal frame principale.
  const manda = (g) => {
    if (g.tipo === 'medio' && !g.lascia) modalita = !modalita;
    else if (g.tipo === 'esci') modalita = false;
    else if (g.tipo === 'tasto' && (g.key === 'Enter' || g.key === 'Tab' || g.key === 'Escape')) campoAperto = false;
    try { ipc.send('filo:zoom-gesto', g); } catch (_) {}
  };

  try {
    ipc.on('filo:zoom-modalita', (_e, on) => { modalita = on === true; });
    ipc.on('filo:zoom-campo-stato', (_e, on) => { campoAperto = on === true; });
    ipc.send('filo:zoom-ciao');
  } catch (_) {}

  // Il tasto destro dentro il riquadro offre la stessa «Dimensione reale».
  try {
    globalThis.SN_ZOOM_PAGINA = {
      percentuale: () => {
        try { return Math.round(webFrame.getZoomFactor() * 100); } catch (_) { return 100; }
      },
      azzera: () => manda({ tipo: 'reset' }),
    };
  } catch (_) {}

  const qui = gestiDiUnRiquadro(Z, {
    modalita: () => modalita,
    campoAperto: () => campoAperto,
    ctrlRotella: () => true,
    fattore: () => { try { return webFrame.getZoomFactor(); } catch (_) { return 1; } },
    manda,
  });
  try { globalThis.__filoZoomQui = true; } catch (_) {}
  tieniAscoltatori([...qui.gesti, ['pointerover', vegliaRiquadri(qui.gesti, webFrame), true]], qui.azzera);
};
