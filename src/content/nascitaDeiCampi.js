// Dopo quale gesto dell'utente è comparso un pezzo della pagina (#3377): una casella nata al clic su «Rispondi» sta sotto
// un messaggio che c'era già, quella di una conversazione appena aperta nasce insieme ai suoi messaggi. Lo carica il
// preload, prima del primo gesto anche in un riquadro che monta Filo solo allora.

(function (global) {
  'use strict';
  if (global.SN_NASCITA_CAMPI) return;
  if (!/^https?:$/.test(location.protocol)) return;

  // Una casella comparsa tanto dopo l'ultimo gesto non l'ha aperta lui: la pagina si stava ancora disegnando.
  const TARDI_MS = 4000;
  const TOLTI_MAX = 20000;

  let gesto = 0;
  let quando = 0;
  // L'indirizzo di quando è cominciato ogni gesto.
  const indirizzi = [''];
  // Nodo inserito → il gesto dopo cui è entrato, più mezzo se è entrato tardi. Chi non c'è è nato con la pagina.
  const natoA = new WeakMap();
  // Testo tolto → { nato, tolto }: una pagina che si ridisegna rimette gli stessi testi in nodi nuovi, e quelli non sono
  // comparsi adesso.
  const tolti = new Map();
  const guardate = new WeakSet();

  function su(n) { return n.parentNode || n.host || null; }
  function dalNodo(n, da = 0) {
    let g = da;
    for (let x = n; x; x = su(x)) g = Math.max(g, natoA.get(x) || 0);
    return g;
  }
  function conRitorni(t, nato) {
    const r = tolti.get(t);
    return r && r.tolto >= Math.floor(nato) ? Math.min(nato, r.nato) : nato;
  }
  const pulito = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  function togli(n, dove) {
    const base = dalNodo(dove);
    const segna = (t) => {
      const s = pulito(t.nodeValue);
      if (!s) return;
      const nato = conRitorni(s, dalNodo(t, base));
      tolti.delete(s);
      tolti.set(s, { nato, tolto: gesto });
      if (tolti.size > TOLTI_MAX) tolti.delete(tolti.keys().next().value);
    };
    if (n.nodeType === 3) { segna(n); return; }
    if (n.nodeType !== 1) return;
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) segna(w.currentNode);
  }

  const oss = new MutationObserver((cambi) => {
    const adesso = gesto + (performance.now() - quando > TARDI_MS ? 0.5 : 0);
    // Prima i tolti: lo stesso nodo spostato è fra i tolti e fra i messi.
    for (const c of cambi) for (const n of c.removedNodes) togli(n, c.target);
    for (const c of cambi) for (const n of c.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) natoA.set(n, adesso);
  });
  function guarda(radice) {
    if (guardate.has(radice)) return;
    guardate.add(radice);
    oss.observe(radice, { childList: true, subtree: true });
  }
  function guardaTutte(radice, prof = 0) {
    guarda(radice);
    if (prof < 8) for (const n of radice.querySelectorAll('*')) if (n.shadowRoot) guardaTutte(n.shadowRoot, prof + 1);
  }

  function segna(e) {
    if (!e.isTrusted || e.repeat) return;
    // Un tasto battuto in una casella ci scrive: non apre niente.
    if (e.type === 'keydown' && e.key !== 'Enter') {
      const t = e.composedPath()[0];
      if (t && t.nodeType === 1 && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
    }
    try { if (!gesto) guardaTutte(document); } catch (_) {}
    gesto++;
    quando = performance.now();
    indirizzi[gesto] = location.href;
  }
  for (const tipo of ['pointerdown', 'keydown']) window.addEventListener(tipo, segna, { capture: true, passive: true });

  // Il gesto che ha fatto comparire la casella, 0 se è nata con la pagina: anche con un indirizzo nuovo o tardi, quando il
  // gesto non c'entra. Un'ombra mai guardata non dice quando è nata: si prende l'ultimo gesto.
  function dellaCasella(el, chiave) {
    if (!gesto) return 0;
    let g = dalNodo(el);
    for (let x = el; x; x = su(x)) if (x.nodeType === 11 && x.host && !guardate.has(x) && !dalNodo(x.host)) g = gesto;
    if (!g || g % 1 || chiave(indirizzi[g]) !== chiave(location.href)) return 0;
    return g;
  }
  const delTesto = (t) => conRitorni(pulito(t.nodeValue), dalNodo(t));

  global.SN_NASCITA_CAMPI = { dellaCasella, delTesto };
})(typeof globalThis !== 'undefined' ? globalThis : self);
