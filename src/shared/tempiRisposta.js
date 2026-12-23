// Nelle superfici di Filo (#3181): per ogni gesto (clic, tasto destro, tasto, trascinamento rilasciato) il tempo fino al
// fotogramma dopo, con Event Timing, e il nome che il codice dà all'elemento. Mai in una pagina web: parte solo su filo://.
// Manda nomi e millisecondi a `filoTempi` del preload; elenchi, fasce e filtro stanno nel main (src/shared/contatoriTempi.js).

(function (global) {
  'use strict';

  if (global.SN_TEMPI_RISPOSTA) return;
  const T = global.SN_CONTATORI_TEMPI;
  let pagina = '';
  try { pagina = T ? T.paginaDi(global.location.href) : ''; } catch (_) { pagina = ''; }
  const misurabile = !!pagina && typeof global.PerformanceObserver === 'function' && typeof global.addEventListener === 'function';

  // Event Timing riporta solo i gesti oltre la soglia minima (16 ms): quello che non arriva entro questo tempo prende il
  // fotogramma misurato qui.
  const ASPETTA_MS = 1000;
  const MANDA_OGNI_MS = 2000;
  // Oltre questo spostamento fra pressione e rilascio, il puntatore ha trascinato.
  const TRASCINA_PX = 8;
  const TIPI = { click: 'clic', contextmenu: 'destro', keydown: 'tasto', drop: 'rilascio' };
  const MODIFICATORI = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);
  // Scrivendo in un campo i tasti di fila sono una raffica, che conta una volta sola col suo tasto più lento: contati
  // uno per uno direbbero quanto è lungo il testo. Una pausa più lunga di questa apre la raffica dopo.
  const RAFFICA_MS = 1000;
  const NON_SCRITTURA = new Set(['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image', 'hidden']);

  const inAttesa = [];
  const durate = new Map();
  let pronti = [];
  let timerRisolvi = null;
  let timerManda = null;
  let osservatore = null;
  let premuto = null;
  let trascinatoAl = -1;
  let raffica = null;

  const manda = (lista) => {
    const fn = global.filoTempi;
    if (typeof fn !== 'function' || !lista.length) return;
    try { fn(lista); } catch (_) {}
  };

  function svuota() {
    clearTimeout(timerManda);
    timerManda = null;
    const l = pronti;
    pronti = [];
    manda(l);
  }
  function inCoda(voce) {
    pronti.push(voce);
    if (pronti.length >= 50) svuota();
    else if (!timerManda) timerManda = setTimeout(svuota, MANDA_OGNI_MS);
  }

  const chiave = (nome, t) => `${nome}|${Math.round(t * 10)}`;
  function leggi(entries) {
    for (const e of entries) {
      const k = chiave(e.name, e.startTime);
      durate.set(k, Math.max(durate.get(k) || 0, e.duration));
    }
    if (durate.size > 500) for (const k of [...durate.keys()].slice(0, 250)) durate.delete(k);
  }

  // Una raffica parte quando ha tutti i suoi tasti misurati e non può più crescere.
  function finisci(r, ora, tutti) {
    if (!r || r.emessa || r.pendenti > 0) return;
    if (!tutti && !r.chiusa && ora - r.ultimo < RAFFICA_MS) return;
    r.emessa = true;
    r.chiusa = true;
    if (r.max >= 0) inCoda({ e: r.e, g: 'tasto', ms: Math.round(r.max) });
  }
  function chiudiRaffica() {
    if (!raffica) return;
    raffica.chiusa = true;
    finisci(raffica, global.performance.now(), false);
    raffica = null;
  }

  // `tutti`: la pagina se ne va. Un gesto senza misura vale il tempo fino a quel momento (la risposta era lasciare la
  // pagina); altrimenti senza misura non si conta, perché un numero che non si conosce non è uno zero.
  function risolvi(tutti = false) {
    clearTimeout(timerRisolvi);
    timerRisolvi = null;
    if (osservatore) { try { leggi(osservatore.takeRecords()); } catch (_) {} }
    const ora = global.performance.now();
    while (inAttesa.length && (tutti || ora - inAttesa[0].ts >= ASPETTA_MS)) {
      const g = inAttesa.shift();
      const k = chiave(g.nome, g.ts);
      const misurato = durate.has(k) ? durate.get(k) : g.fotogramma;
      const ms = misurato != null ? misurato : (tutti ? ora - g.ts : null);
      durate.delete(k);
      if (g.raffica) {
        g.raffica.pendenti -= 1;
        if (ms != null) g.raffica.max = Math.max(g.raffica.max, ms);
        finisci(g.raffica, ora, tutti);
      } else if (ms != null) inCoda({ e: g.e, g: g.g, ms: Math.round(ms) });
    }
    if (inAttesa.length) timerRisolvi = setTimeout(risolvi, ASPETTA_MS);
  }

  function segna(ev, g, r = null) {
    let e = '';
    try { e = T.candidatoDi(pagina, ev.target); } catch (_) { e = ''; }
    const voce = { nome: ev.type, ts: ev.timeStamp, g, e: typeof e === 'string' ? e.slice(0, 80) : '', fotogramma: null, raffica: r };
    if (r) r.e = voce.e;
    inAttesa.push(voce);
    if (inAttesa.length > 200) {
      const via = inAttesa.shift();
      if (via.raffica) { via.raffica.pendenti -= 1; finisci(via.raffica, global.performance.now(), false); }
    }
    // Dove Event Timing non riporta il gesto (sotto la sua soglia, o un disegno che non gli arriva) vale il fotogramma dopo.
    try { global.requestAnimationFrame(() => setTimeout(() => { voce.fotogramma = global.performance.now() - voce.ts; }, 0)); } catch (_) {}
    if (!timerRisolvi) timerRisolvi = setTimeout(risolvi, ASPETTA_MS);
  }

  // Il campo dove finisce un tasto: un segreto (il campo a pallini) non conta mai, gli altri contano a raffiche.
  function campoDi(el) {
    if (!el || el.nodeType !== 1) return '';
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'INPUT') {
      const tipo = String(el.type || 'text').toLowerCase();
      if (tipo === 'password') return 'segreto';
      return NON_SCRITTURA.has(tipo) ? '' : 'campo';
    }
    if (tag === 'TEXTAREA' || el.isContentEditable) return 'campo';
    return '';
  }

  function tasto(ev) {
    // Il campo vero anche dentro un componente con la sua radice nascosta: da fuori il bersaglio è il componente.
    let el = ev.target;
    try { if (typeof ev.composedPath === 'function') el = ev.composedPath()[0] || el; } catch (_) {}
    const c = campoDi(el);
    if (c === 'segreto') return;
    if (!c) { segna(ev, 'tasto'); return; }
    if (!raffica || raffica.chiusa || raffica.el !== el || ev.timeStamp - raffica.ultimo > RAFFICA_MS) {
      chiudiRaffica();
      raffica = { el, ultimo: ev.timeStamp, pendenti: 0, max: -1, e: '', chiusa: false, emessa: false };
    }
    raffica.ultimo = ev.timeStamp;
    raffica.pendenti += 1;
    segna(ev, 'tasto', raffica);
  }

  function gesto(ev) {
    if (!ev || !ev.isTrusted) return;
    const g = TIPI[ev.type];
    if (ev.type === 'keydown' && (ev.repeat || MODIFICATORI.has(ev.key))) return;
    if (ev.type === 'keydown') { tasto(ev); return; }
    // Il clic che chiude un trascinamento è lo stesso gesto, già contato come rilascio.
    if (ev.type === 'click' && trascinatoAl >= 0 && Math.abs(ev.timeStamp - trascinatoAl) < 300) { trascinatoAl = -1; return; }
    segna(ev, g);
  }
  function giu(ev) {
    if (ev && ev.isTrusted && ev.isPrimary !== false) premuto = { x: ev.clientX, y: ev.clientY };
  }
  function su(ev) {
    const p = premuto;
    premuto = null;
    if (!p || !ev || !ev.isTrusted || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < TRASCINA_PX) return;
    trascinatoAl = ev.timeStamp;
    segna(ev, 'rilascio');
  }

  // La pagina interna che si apre: il primo disegno e quando si usa, come ore del sistema; nascosta (la riserva) vale
  // il primo fotogramma in vista.
  function aperturaPagina() {
    const invia = global.filoTempiPagina;
    if (typeof invia !== 'function' || !T.PAGINE_INTERNE.includes(pagina)) return;
    const assoluto = (t) => global.performance.timeOrigin + t;
    const fotogramma = (fn) => global.requestAnimationFrame(() => setTimeout(fn, 0));
    let pitture = null;
    try {
      pitture = new global.PerformanceObserver(() => {});
      pitture.observe({ type: 'paint', buffered: true });
    } catch (_) { pitture = null; }
    const dopoIlCarico = () => fotogramma(() => {
      const usabile = assoluto(global.performance.now());
      let disegno = 0;
      try {
        const l = [...global.performance.getEntriesByType('paint'), ...(pitture ? pitture.takeRecords() : [])];
        const p = l.find((x) => x.name === 'first-contentful-paint') || l.find((x) => x.name === 'first-paint');
        if (p) disegno = assoluto(p.startTime);
      } catch (_) {}
      try { if (pitture) pitture.disconnect(); } catch (_) {}
      try { invia({ disegno: disegno || usabile, usabile }); } catch (_) {}
    });
    const inVista = () => {
      global.document.removeEventListener('visibilitychange', inVista);
      if (global.document.visibilityState !== 'visible') { global.document.addEventListener('visibilitychange', inVista); return; }
      fotogramma(() => {
        const t = assoluto(global.performance.now());
        try { invia({ disegno: t, usabile: t }); } catch (_) {}
      });
    };
    const parti = () => {
      if (global.document.visibilityState === 'visible') {
        if (global.document.readyState === 'complete') dopoIlCarico();
        else global.addEventListener('load', dopoIlCarico, { once: true });
      } else inVista();
    };
    if (global.document) parti();
    else global.addEventListener('DOMContentLoaded', parti, { once: true });
  }

  const OPZ = { capture: true, passive: true };
  const allUscita = () => { risolvi(true); svuota(); };
  function avvia() {
    for (const t of Object.keys(TIPI)) global.addEventListener(t, gesto, OPZ);
    global.addEventListener('pointerdown', giu, OPZ);
    global.addEventListener('pointerup', su, OPZ);
    global.addEventListener('pagehide', allUscita);
    try {
      osservatore = new global.PerformanceObserver((l) => leggi(l.getEntries()));
      osservatore.observe({ type: 'event', durationThreshold: 16, buffered: true });
      osservatore.observe({ type: 'first-input', buffered: true });
    } catch (_) { osservatore = null; }
    try { aperturaPagina(); } catch (_) {}
  }

  // Un'attesa che solo la pagina vede (la barra della home: dal tasto ai risultati a schermo), misurata da chi la conosce.
  // `t0`: il timeStamp del gesto; la fine è il fotogramma dopo questa chiamata.
  function attesa(nome, t0) {
    if (!misurabile || typeof t0 !== 'number' || !(t0 >= 0)) return;
    global.requestAnimationFrame(() => setTimeout(() => {
      inCoda({ a: String(nome || ''), ms: Math.round(global.performance.now() - t0) });
    }, 0));
  }

  // Toglie ascoltatori e osservatore: la prova del peso confronta lo stesso giro di clic con e senza.
  function spegni() {
    for (const t of Object.keys(TIPI)) global.removeEventListener(t, gesto, OPZ);
    global.removeEventListener('pointerdown', giu, OPZ);
    global.removeEventListener('pointerup', su, OPZ);
    global.removeEventListener('pagehide', allUscita);
    try { if (osservatore) osservatore.disconnect(); } catch (_) {}
    osservatore = null;
    allUscita();
  }

  global.SN_TEMPI_RISPOSTA = { pagina, attesa, spegni, svuota: allUscita };
  if (misurabile) avvia();
})(typeof globalThis !== 'undefined' ? globalThis : self);
