// Una lettera battuta fuori da una casella è della pagina o di Filo (#4303)? Un riquadro ciascuno: dice al main se qui si
// sta scrivendo e, di una lettera vera appena arrivata, se la pagina l'ha usata. Mai quale lettera, né cosa c'è scritto.
// Regole: patterns/la-barra-dei-tasti-chiede-alla-pagina.md. Prove: tests/scrivi-ovunque.spec.mjs.
'use strict';

if (!globalThis.SN_CAMPO_TESTO) require('../shared/campoTesto.js');

const LETTERA = /^[\p{L}\p{N}]$/u;
// Dopo una lettera che la pagina lascia passare arriva il suo `keypress`; se non arriva si giudica lo stesso.
const KEYPRESS_MS = 40;
// La pagina già in movimento scorre anche senza il tasto.
const SCORRE_MS = 250;
const SELEZIONE_MAX = 90000;
const DI_TESTO = 'input:not([type]), input[type=""], input[type="text" i], input[type="search" i], input[type="email" i], input[type="tel" i], input[type="url" i], input[type="number" i], textarea, [contenteditable=""], [contenteditable="true" i], [contenteditable="plaintext-only" i]';
// Un riquadro che si vede disegna ben prima; uno fuori vista può non disegnare mai.
const DISEGNA_MS = 100;

function ascolta(win, ipcRenderer) {
  const doc = win.document;
  const Campo = globalThis.SN_CAMPO_TESTO;
  const manda = (canale, dati) => { try { ipcRenderer.send(canale, dati); } catch (_) {} };
  let detto = '';
  let segreti = null;
  let scorsaAlle = 0;
  let giro = null;
  // I campi a cui «Metti nella casella» può dare il testo: l'ultimo usato, o il solo vuoto in vista.
  let usato = null;
  let solo = null;
  let luce = null;

  const qui = () => { try { return Campo.scriveQui(doc) === true; } catch (_) { return true; } };

  function aFuoco() {
    let a = doc.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  // In una tendina le lettere scelgono la voce, ma il testo della barra lì non ci va.
  const tendina = () => { const a = aFuoco(); return !!a && !!a.closest('select'); };

  function dillo() {
    const ora = win.top !== win && !doc.hasFocus() ? '' : qui() ? 'campo' : tendina() ? 'tendina' : '';
    if (ora === 'campo') usato = new WeakRef(aFuoco());
    if (ora === detto) return;
    detto = ora;
    manda('filo:si-scrive', { on: !!ora, casella: ora === 'campo' });
  }

  function inVista(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.bottom <= 0 || r.right <= 0 || r.top >= win.innerHeight || r.left >= win.innerWidth) return false;
    return el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true;
  }

  // Password, codici e carte, compilati o no, anche dentro i componenti: le regole sono quelle di campiSegreti.js.
  function segretiInVista() {
    if (!segreti) {
      if (!globalThis.SN_CAMPI_SEGRETI) require('../shared/campiSegreti.js');
      const S = globalThis.SN_CAMPI_SEGRETI;
      segreti = S.crea(win, (t) => !!(globalThis.SN_GUARDIANO_STATICO && globalThis.SN_GUARDIANO_STATICO.cartaValida(t)), { etichette: S.etichette() });
    }
    return segreti.tuttiICampi(doc).filter((el) => inVista(el) && segreti.campoSegreto(el));
  }

  // La lettera è arrivata a un altro riquadro della pagina: il main chiede anche qui. Un riquadro non sa da sé se la pagina
  // lo mostra: glielo dice l'IntersectionObserver, che misura sulla finestra intera anche da un altro sito.
  ipcRenderer.on('filo:segreto-in-vista', () => {
    const dico = (si) => manda('filo:segreto-in-vista', si);
    let campi;
    try { campi = segretiInVista(); } catch (_) { dico(true); return; }
    if (!campi.length || win.top === win) { dico(!!campi.length); return; }
    const occhio = new IntersectionObserver((viste) => fine(viste.some((v) => v.isIntersecting)));
    const timer = setTimeout(() => fine(false), DISEGNA_MS);
    function fine(si) { clearTimeout(timer); occhio.disconnect(); dico(si); }
    for (const c of campi) occhio.observe(c);
  });

  // Un gioco, una mappa, una lavagna: un disegno grande al centro, o il puntatore preso dalla pagina.
  function gioco() {
    if (doc.pointerLockElement || doc.fullscreenElement) return true;
    const tela = doc.elementsFromPoint(win.innerWidth / 2, win.innerHeight / 2).find((el) => el.localName === 'canvas');
    if (!tela) return false;
    const r = tela.getBoundingClientRect();
    return r.width * r.height >= win.innerWidth * win.innerHeight * 0.4;
  }

  function campoSolo() {
    const campi = [...doc.querySelectorAll(DI_TESTO)].filter((c) => inVista(c) && !c.disabled && !c.readOnly);
    return campi.length === 1 && !(campi[0].value || campi[0].textContent || '').trim() ? campi[0] : null;
  }

  function foto() {
    const media = [...doc.querySelectorAll('video, audio')].map((m) => [m, m.paused, m.muted, m.volume, m.currentTime, m.playbackRate]);
    return { href: win.location.href, x: win.scrollX, y: win.scrollY, media, fuoco: aFuoco() };
  }
  function cambiata(prima) {
    if (win.location.href !== prima.href || aFuoco() !== prima.fuoco) return true;
    if (Date.now() - scorsaAlle > SCORRE_MS && (win.scrollX !== prima.x || win.scrollY !== prima.y)) return true;
    return prima.media.some(([m, ferma, muta, volume, tempo, passo]) => m.paused !== ferma || m.muted !== muta || m.volume !== volume
      || m.playbackRate !== passo || Math.abs(m.currentTime - tempo) > 1);
  }
  // Una libreria che segna sulla radice «si usa la tastiera» non sta usando il tasto.
  const dellaPagina = (r) => !(r.type === 'attributes' && (r.target === doc.documentElement || r.target === doc.body))
    && !(globalThis.SN_FILO_UI && globalThis.SN_FILO_UI.inside && globalThis.SN_FILO_UI.inside(r.target));

  function giudica(g) {
    if (giro !== g) return;
    giro = null;
    clearTimeout(g.timer);
    const mutata = g.mutazioni.concat(g.occhio.takeRecords()).some(dellaPagina);
    g.occhio.disconnect();
    let esito = 'libera';
    try {
      if (qui() || tendina()) esito = 'campo';
      else if (g.presa || mutata || cambiata(g.prima)) esito = 'usata';
      else if (gioco()) esito = 'gioco';
      else if (segretiInVista().length) esito = 'segreto';
    } catch (_) { esito = 'usata'; }
    if (esito !== 'libera') { manda('filo:prima-lettera', { esito }); return; }
    const c = campoSolo();
    solo = c ? new WeakRef(c) : null;
    manda('filo:prima-lettera', { esito, solo: !!c, selezione: String(win.getSelection() || '').slice(0, SELEZIONE_MAX) });
  }

  // Quello che la pagina fa mentre riceve il tasto, compreso ciò che mette in coda per subito dopo (i microtask con cui le
  // librerie ridisegnano): il resto della vita della pagina non conta.
  function segui(e, g) {
    let arrivata = false;
    const infondo = () => {
      arrivata = true;
      queueMicrotask(() => queueMicrotask(() => { g.mutazioni.push(...g.occhio.takeRecords()); }));
    };
    win.addEventListener(e.type, infondo, { once: true });
    setTimeout(() => {
      win.removeEventListener(e.type, infondo);
      if (e.defaultPrevented || !arrivata) g.presa = true;
      if (g.presa || e.type === 'keypress') giudica(g);
    }, 0);
  }

  win.addEventListener('keydown', (e) => {
    if (!e.isTrusted || e.ctrlKey !== e.altKey || e.metaKey || e.repeat || e.isComposing || !LETTERA.test(e.key) || qui() || tendina()) return;
    if (giro) { giro.occhio.disconnect(); clearTimeout(giro.timer); }
    const mutazioni = [];
    const g = giro = { prima: foto(), presa: false, mutazioni, occhio: new MutationObserver((r) => mutazioni.push(...r)), timer: null };
    g.occhio.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
    g.timer = setTimeout(() => giudica(g), KEYPRESS_MS);
    segui(e, g);
  }, true);
  win.addEventListener('keypress', (e) => { if (e.isTrusted && giro) segui(e, giro); }, true);
  win.addEventListener('scroll', () => { if (!giro) scorsaAlle = Date.now(); }, { capture: true, passive: true });

  // Il main vede il mouse in ogni riquadro, il dito no: chi tocca la pagina si riprende la tastiera.
  win.addEventListener('pointerdown', (e) => { if (e.isTrusted && e.pointerType === 'touch') manda('filo:dito'); }, true);

  // Il nuovo attivo si legge a evento finito: durante `focusout` non c'è ancora.
  for (const t of ['focusin', 'focusout']) win.addEventListener(t, () => queueMicrotask(dillo), true);
  for (const t of ['focus', 'blur']) win.addEventListener(t, () => setTimeout(dillo, 0));
  doc.addEventListener('DOMContentLoaded', dillo, { once: true });
  win.addEventListener('pagehide', () => { if (detto) { detto = ''; manda('filo:si-scrive', { on: false }); } });

  // ── «Metti nella casella»: il testo passa alla pagina solo qui, dopo il clic sulla barra ──
  function bersaglio() {
    const el = (usato && usato.deref()) || (solo && solo.deref());
    return el && el.isConnected && el.type !== 'password' ? el : null;
  }
  ipcRenderer.on('filo:casella', (_e, d) => {
    if (luce) { luce.cancel(); luce = null; }
    const el = bersaglio();
    if (!el || !d) return;
    if (d.op === 'mostra') {
      luce = el.animate([{ outline: '3px solid rgba(201, 107, 60, 0.9)', outlineOffset: '2px' }, { outline: '3px solid rgba(201, 107, 60, 0.9)', outlineOffset: '2px' }], { duration: 1e6 });
    } else if (d.op === 'metti') {
      el.focus();
      // Così il sito lo riceve come un testo battuto, e Ctrl/Cmd+Z lo toglie.
      doc.execCommand('insertText', false, String(d.testo || ''));
    }
  });

  // La pagina si stringe per la chat: la riga in alto resta dov'era.
  ipcRenderer.on('filo:tieni-la-riga', () => {
    if (!win.scrollY) return;
    const p = doc.caretRangeFromPoint && doc.caretRangeFromPoint(win.innerWidth / 3, 8);
    if (!p) return;
    const prima = p.getBoundingClientRect().top;
    const tieni = () => { const ora = p.getBoundingClientRect(); if (ora.height) win.scrollBy({ top: ora.top - prima, behavior: 'instant' }); };
    win.addEventListener('resize', tieni, { once: true });
    setTimeout(() => win.removeEventListener('resize', tieni), 1000);
  });
}

module.exports = { ascolta };
