// La proposta sotto un campo di un sito (email dell'account #1124, dati salvati #1762): qui solo il campo, le sue misure e
// il riempimento. Cosa e dove proporre lo decide il main, che la disegna sopra la scheda: il valore arriva solo dopo la scelta.
// Regole: patterns/una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md

(function (global) {
  'use strict';
  if (global.SN_PROPOSTA_EMAIL) return;
  if (!/^https?:$/.test(location.protocol)) return;
  const M = global.SN_CAMPI_MODULO;
  const chrome = global.chrome;
  const V = global.SN_CAMPO_COPERTO;
  if (!M || !V || !chrome || !chrome.runtime) return;

  const MSG = (global.SN_MSG && global.SN_MSG.MSG) || {};
  const T = MSG.PROPOSTA_EMAIL || 'proposta_email';
  const T_RIEMPI = MSG.PROPOSTA_EMAIL_RIEMPI || 'proposta_email_riempi';
  // Il campo che si sposta da solo (un'animazione della pagina, un riquadro che si apre sopra) si rimisura a questo passo.
  const PASSO_MS = 300;
  const ANELLI_MAX = 8;
  // Un campo che l'utente non vede non riceve la proposta: la pagina la farebbe comparire dove lui sta per cliccare.
  const OPACITA_MIN = 0.25;
  const LARGO_MIN = 20;
  const ALTO_MIN = 10;
  // Un fuoco nato da un clic dell'utente sul campo poco prima non l'ha deciso la pagina.
  const GESTO_MS = 1500;
  const TIENE_MS = 250;

  // Per campo: la sua chiave (stabile finché il nodo vive) e l'ultimo valore scritto dall'utente stesso.
  const perCampo = new WeakMap();
  let corrente = null;
  // La scelta può arrivare mentre il fuoco è sulla proposta, cioè a campo appena lasciato.
  let ultimo = null;

  // Il main scarta un messaggio di questo documento più vecchio dell'ultimo visto: l'ordine delle risposte non è garantito.
  let numero = 0;
  const istanza = chiave();
  function send(msg, cb) {
    try { chrome.runtime.sendMessage({ ...msg, istanza, n: ++numero }, cb); } catch (_) { if (cb) cb(null); }
  }

  function chiave() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }

  function attivo() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  // Il campo vero anche dentro uno shadow root aperto: a livello del documento l'evento porta l'host.
  function bersaglio(e) {
    try {
      const p = e.composedPath();
      if (p && p[0] && p[0].nodeType === 1) return p[0];
    } catch (_) {}
    return e.target;
  }

  // Una tendina ha già il suo elenco: la proposta ci va solo se la catena dopo una scelta ci porta il fuoco.
  let passaggio = null;
  // Il tipo del campo se qui si propone qualcosa. Una password nuova non è fra quelle salvate.
  function tipoDi(el) {
    if (!el || (String(el.tagName).toLowerCase() === 'select' && passaggio !== el)) return '';
    const t = M.tipo(el);
    return t === 'nuova-password' ? '' : t;
  }

  // L'ultimo clic e l'ultimo tasto veri in questo documento, col percorso: dicono se il fuoco a un campo l'ha dato
  // l'utente e se ci sta scrivendo lui (un `input` è isTrusted anche quando lo causa la pagina con execCommand). Quelli
  // dati prima che questo script partisse li ha tenuti il preload (gestoDiAvvio.js).
  const GESTO_DI_AVVIO = Symbol.for('filo:proposta-email-gesto-di-avvio');
  const avvio = global[GESTO_DI_AVVIO] || null;
  if (avvio) { avvio.smetti(); delete global[GESTO_DI_AVVIO]; }
  let gesto = avvio && avvio.visti.pointerdown;
  let battuta = avvio && avvio.visti.keydown;
  const percorso = (e) => { try { return e.composedPath(); } catch (_) { return []; } };
  const recente = (g) => !!g && performance.now() - g.t < GESTO_MS;
  const nelCampo = (g, el) => !!g && (g.p.includes(el) || V.clicSullEtichetta(g, el));

  // Il campo cliccato resta tale quando è la pagina intera a perdere il fuoco (l'utente preme la proposta, o cambia
  // scheda) e tornando lo riprende lui. Se è la pagina a toglierglielo e ridarglielo no: sceglierebbe lei il momento.
  // Si distinguono dal nodo attivo: tolto dalla pagina, anche da quella sopra un riquadro, il campo non lo è più.
  let sospeso = null;

  // La proposta compare solo nel campo che l'utente ha cliccato (D-366, D-389): né il fuoco dato dalla pagina, anche
  // cliccando un'etichetta che lei disegna dove vuole, né le battute dicono che il campo si vede.
  function premuto(e) {
    if (!e.isTrusted) return;
    gesto = { t: performance.now(), p: percorso(e), x: e.clientX, y: e.clientY };
    const c = corrente;
    if (c && attivo() === c.el && nelCampo(gesto, c.el)) { c.cliccato = true; c.portato = false; c.muto = false; invia('clic'); }
  }

  function battuto(e) {
    if (e.isTrusted) battuta = { t: performance.now(), p: percorso(e) };
  }

  function suCampo(percorso, el) {
    let labels = [];
    try { labels = Array.from(el.labels || []); } catch (_) { labels = []; }
    return percorso.some((n) => n === el || labels.includes(n));
  }

  function tenue(el, r) {
    return r.width < LARGO_MIN || r.height < ALTO_MIN || V.opacita(el) < OPACITA_MIN;
  }

  // Un nodo coperto da un altro (o tagliato via) non risponde ai punti dove sta: basta un punto che risponda.
  function scoperto(el, r, win, xs, ys) {
    const radice = el.getRootNode();
    const q = radice && typeof radice.elementFromPoint === 'function' ? radice : el.ownerDocument;
    for (const fy of ys) {
      const y = r.top + r.height * fy;
      if (y < 0 || y >= win.innerHeight) continue;
      for (const fx of xs) {
        const x = r.left + r.width * fx;
        if (x < 0 || x >= win.innerWidth) continue;
        let h = null;
        try { h = q.elementFromPoint(x, y); } catch (_) { h = null; }
        if (h && (h === el || suCampo([h, ...antenatiDi(h)], el))) return true;
      }
    }
    return false;
  }

  function antenatiDi(n) {
    const out = [];
    for (let p = n.parentElement, i = 0; p && i < 8; p = p.parentElement, i++) out.push(p);
    return out;
  }

  const PUNTI_CAMPO = [[0.5, 0.25, 0.75, 0.1, 0.9], [0.5]];
  const PUNTI_RIQUADRO = [[0.5, 0.2, 0.8], [0.5, 0.2, 0.8]];

  // Un riquadro (iframe) che l'utente non vede, o che la pagina copre per intero, nasconde il campo che contiene.
  function riquadroVisto(fe, fr, win) {
    return !tenue(fe, fr) && scoperto(fe, fr, win, ...PUNTI_RIQUADRO) && !V.velato(fe, fr, win, ...PUNTI_RIQUADRO);
  }

  function fuoriVista(r, win) {
    return r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.right <= 0 || r.top >= win.innerHeight || r.left >= win.innerWidth;
  }

  // Un rettangolo di `win` in px CSS della scheda, risalendo i riquadri della stessa origine. Al primo anello di
  // un'altra origine si ferma e ne restituisce la finestra in `ancora`: il resto lo misura il documento sopra.
  function risali(r, win) {
    if (fuoriVista(r, win)) return { fuori: true };
    let x = r.left; let y = r.top;
    for (let i = 0; win !== win.top; i++) {
      if (i >= ANELLI_MAX) return null;
      let fe = null;
      try { fe = win.frameElement; } catch (_) { fe = null; }
      if (!fe) return { x, y, s: 1, ancora: win };
      const sopra = fe.ownerDocument.defaultView;
      const fr = fe.getBoundingClientRect();
      if (fuoriVista(fr, sopra) || !riquadroVisto(fe, fr, sopra)) return { fuori: true };
      const cs = sopra.getComputedStyle(fe);
      x += fr.left + fe.clientLeft + (parseFloat(cs.paddingLeft) || 0);
      y += fr.top + fe.clientTop + (parseFloat(cs.paddingTop) || 0);
      win = sopra;
    }
    const vv = win.visualViewport;
    const s = vv && vv.scale > 0 ? vv.scale : 1;
    if (s !== 1) return { x: (x - vv.offsetLeft) * s, y: (y - vv.offsetTop) * s, s, ancora: null };
    return { x, y, s: 1, ancora: null };
  }

  // Il campo in px CSS della scheda (o del suo riquadro di un'altra origine, `ancora`); { w: 0 } se non si vede.
  // Si misura solo un campo che l'utente ha cliccato: un nodo sopra che prende i clic non serve cercarlo, un velo che li
  // lascia passare sì, perché il clic l'ha attraversato. Dove il fuoco l'ha portato Filo (`portato`) il clic manca, e si
  // cercano tutti e due.
  function rettangolo(el, { portato = false } = {}) {
    let r;
    try { r = el.getBoundingClientRect(); } catch (_) { return null; }
    if (tenue(el, r) || V.spoglio(el) || (portato && !scoperto(el, r, window, ...PUNTI_CAMPO))
      || V.velato(el, r, window, ...PUNTI_CAMPO, { dubbio: portato })) return { x: 0, y: 0, w: 0, h: 0, ancora: null };
    const p = risali(r, window);
    if (!p) return null;
    if (p.fuori) return { x: 0, y: 0, w: 0, h: 0, ancora: null };
    return { x: p.x, y: p.y, w: r.width * p.s, h: r.height * p.s, ancora: p.ancora };
  }

  // Dentro un riquadro di un'altra origine il documento sopra sa dove sta il riquadro: gli si manda un segno che
  // riconosce dalla finestra che lo spedisce, e lui ne dà la posizione al main.
  function segnaAncora(win, segno) {
    try { win.parent.postMessage({ filoPropostaEmail: segno }, '*'); } catch (_) {}
  }

  function invia(motivo) {
    const c = corrente;
    if (!c || c.muto) return;
    const r = c.cliccato ? rettangolo(c.el, c) : { x: 0, y: 0, w: 0, h: 0, ancora: null };
    if (!r) { c.muto = true; return; }
    // Di una password e di una tendina parte solo se c'è già qualcosa, mai cosa.
    const password = c.tipo === 'password';
    const muto = password || String(c.el.tagName).toLowerCase() === 'select';
    // Chiesta dal tasto destro, vale anche a campo pieno: la scelta prende il posto di quello che c'è.
    const valore = muto || c.chiesta ? '' : String(c.el.value || '');
    const pieno = muto && !c.chiesta && !M.vuoto(c.el);
    const digitato = !muto && valore === c.dati.digitato;
    const firma = [r.x, r.y, r.w, r.h].map((n) => Math.round(n)).join(',') + `|${global.devicePixelRatio}|${digitato}|${valore}|${pieno}|${!!r.ancora}`;
    if (motivo === 'posto' && firma === c.firma) return;
    c.firma = firma;
    if (r.ancora) segnaAncora(r.ancora, c.ancora);
    send({
      type: T, fase: 'campo', campo: c.dati.campo, motivo, x: r.x, y: r.y, w: r.w, h: r.h, valore, digitato, pieno,
      tipo: c.tipo, forma: M.forma(c.el, c.tipo), utente: password ? M.utenteDi(c.el) : '', ancora: r.ancora ? c.ancora : '',
    }, (res) => {
      if (res && res.segui === false && corrente === c) c.muto = true;
    });
  }

  let riempiendo = false;
  function suInput(e) {
    const c = corrente;
<<<<<<< 97c68b9ee45959a13bf9c1215605f22a9ff1492f
    if (!c || riempiendo || bersaglio(e) !== c.el) return;
    if (e.isTrusted) { c.dati.digitato = String(c.el.value || ''); c.chiesta = false; }
    invia(e.isTrusted ? 'scrive' : 'input');
=======
    if (!c || bersaglio(e) !== c.el) return;
    const suo = e.isTrusted && recente(battuta) && battuta.p.includes(c.el);
    if (suo) c.dati.digitato = String(c.el.value || '');
    invia(suo ? 'scrive' : 'input');
>>>>>>> origin/main
  }

  function passo() {
    const c = corrente;
    if (!c) return;
    if (!c.el.isConnected || attivo() !== c.el || tipoDi(c.el) !== c.tipo) { chiudi(); return; }
    invia('posto');
  }

  function inizia(el, tipo) {
    let dati = perCampo.get(el);
    if (!dati) { dati = { campo: chiave(), digitato: '' }; perCampo.set(el, dati); }
<<<<<<< 97c68b9ee45959a13bf9c1215605f22a9ff1492f
    corrente = { el, tipo, dati, firma: '', muto: false, dalUtente: dalUtente(el), ancora: chiave(), timer: setInterval(passo, PASSO_MS) };
=======
    const ripreso = sospeso && sospeso.el === el ? sospeso : null;
    const cliccato = !!ripreso || (recente(gesto) && nelCampo(gesto, el));
    // Col segno di prima il main sa già dov'è il riquadro: con uno nuovo la proposta sparirebbe un attimo sotto il dito.
    corrente = { el, dati, firma: '', muto: false, cliccato, ancora: ripreso ? ripreso.ancora : chiave(), timer: setInterval(passo, PASSO_MS) };
>>>>>>> origin/main
    el.addEventListener('input', suInput, true);
  }

  function chiudi() {
    const c = corrente;
    if (!c) return;
    corrente = null;
    clearInterval(c.timer);
    c.el.removeEventListener('input', suInput, true);
    ultimo = c;
    if (c.cliccato && attivo() === c.el) sospeso = c;
    if (!c.muto) send({ type: T, fase: 'via', campo: c.dati.campo });
  }

  // Conta il campo che ha davvero il fuoco: un `focusin` fabbricato dalla pagina su un altro nodo non apre niente.
  function entra(el, motivo) {
    if (attivo() !== el) return;
    if (corrente && corrente.el === el) { corrente.muto = false; invia(motivo); return; }
    if (corrente) chiudi();
<<<<<<< 97c68b9ee45959a13bf9c1215605f22a9ff1492f
    const tipo = tipoDi(el);
    if (passaggio !== el) passaggio = null;
    if (!tipo) return;
    inizia(el, tipo);
    invia(motivo);
=======
    if (idoneo(el)) { inizia(el); invia(motivo); }
    sospeso = null;
>>>>>>> origin/main
  }

  // Nel solo campo scelto; poi il fuoco va al prossimo che la stessa voce sa riempire, dove l'utente sceglie di nuovo.
  function riempi(s, valori, poi) {
    const come = { esatto: s.tipo === 'password' };
    // Chi ha scelto crede che il campo sia a posto: se il sito non prende il valore, subito o un attimo dopo, si dice.
    const rifiutata = () => send({ type: T, fase: 'rifiutata', campo: s.dati.campo, tendina: String(s.el.tagName).toLowerCase() === 'select' });
    let ok = false;
    riempiendo = true;
    try { ok = M.scrivi(s.el, valori, come); } finally { riempiendo = false; }
    s.dati.digitato = String(s.el.value || '');
    s.chiesta = false;
    if (!ok) { rifiutata(); return; }
    let toccato = false;
    const tocca = (e) => { if (e.isTrusted) toccato = true; };
    s.el.addEventListener('input', tocca, true);
    setTimeout(() => {
      s.el.removeEventListener('input', tocca, true);
      if (!toccato && s.el.isConnected && M.siVede(s.el) && !M.scritto(s.el, valori, come)) rifiutata();
    }, TIENE_MS);
    try { global.SN_CREDENZIALI && global.SN_CREDENZIALI.riempito(s.el); } catch (_) {}
    const dopo = poi.length ? M.prossimo(s.el, poi) : null;
    if (!dopo) return;
    passaggio = dopo;
    try { dopo.focus(); } catch (_) {}
  }

  window.addEventListener('pointerdown', premuto, true);
  window.addEventListener('keydown', battuto, true);
  document.addEventListener('focusin', (e) => entra(bersaglio(e), 'focus'), true);
  document.addEventListener('focusout', (e) => {
    if (corrente && bersaglio(e) === corrente.el) chiudi();
  }, true);
  // Tornando alla pagina il campo riprende il fuoco subito, nello stesso giro: dopo, a darglielo è la pagina.
  window.addEventListener('focus', (e) => { if (e.target === window) setTimeout(() => { sospeso = null; }, 0); }, true);

  // I riquadri di un'altra origine con dentro un campo seguito, per segno: si rimisurano finché hanno il fuoco.
  const riquadri = new Map();
  let timerRiquadri = null;
  const SEGNO = /^[0-9a-f]{32}$/;

  function misuraRiquadro(segno, q) {
    let fr;
    try { fr = q.ifr.getBoundingClientRect(); } catch (_) { return; }
    let cs = null;
    try { cs = getComputedStyle(q.ifr); } catch (_) { return; }
    const left = fr.left + q.ifr.clientLeft + (parseFloat(cs.paddingLeft) || 0);
    const top = fr.top + q.ifr.clientTop + (parseFloat(cs.paddingTop) || 0);
    const p = risali({ left, top, right: fr.right, bottom: fr.bottom, width: fr.width, height: fr.height }, window);
    if (!p) return;
    const dati = p.fuori || !riquadroVisto(q.ifr, fr, window) ? { x: 0, y: 0, s: 0 } : { x: p.x, y: p.y, s: p.s };
    if (p.ancora) segnaAncora(p.ancora, q.su);
    const firma = `${Math.round(dati.x)},${Math.round(dati.y)},${dati.s}|${!!p.ancora}`;
    if (firma === q.firma) return;
    q.firma = firma;
    send({ type: T, fase: 'riquadro', ancora: segno, ...dati, su: p.ancora ? q.su : '' });
  }

  function seguiRiquadri() {
    const a = attivo();
    for (const [segno, q] of riquadri) {
      if (!q.ifr.isConnected || a !== q.ifr) riquadri.delete(segno);
      else misuraRiquadro(segno, q);
    }
    if (!riquadri.size && timerRiquadri) { clearInterval(timerRiquadri); timerRiquadri = null; }
  }

  // Vale solo il segno spedito dalla finestra di un riquadro di questo documento: chi lo spedisce non sceglie il riquadro.
  function riceviSegno(segno, sorgente) {
    if (typeof segno !== 'string' || !SEGNO.test(segno) || !sorgente || sorgente === window) return;
    const R = global.SN_RIQUADRI_IN_ARRIVO;
    if (!R) return;
    let ifr = attivo();
    if (!ifr || R.finestra(ifr) !== sorgente) ifr = R.riquadroDi(sorgente, document);
    if (!ifr) return;
    let q = riquadri.get(segno);
    if (!q || q.ifr !== ifr) {
      q = { ifr, su: chiave(), firma: '' };
      riquadri.set(segno, q);
      if (riquadri.size > 8) riquadri.delete(riquadri.keys().next().value);
    }
    misuraRiquadro(segno, q);
    if (!timerRiquadri) timerRiquadri = setInterval(seguiRiquadri, PASSO_MS);
  }
  window.addEventListener('message', (e) => {
    riceviSegno(e.data && typeof e.data === 'object' ? e.data.filoPropostaEmail : null, e.source);
  });

  let inCoda = false;
  const rimisura = () => {
    if ((!corrente && !riquadri.size) || inCoda) return;
    inCoda = true;
    requestAnimationFrame(() => {
      inCoda = false;
      invia('posto');
      for (const [segno, q] of riquadri) misuraRiquadro(segno, q);
    });
  };
  window.addEventListener('scroll', rimisura, { capture: true, passive: true });
  window.addEventListener('resize', rimisura, { passive: true });
  if (window === window.top && window.visualViewport) {
    window.visualViewport.addEventListener('scroll', rimisura, { passive: true });
    window.visualViewport.addEventListener('resize', rimisura, { passive: true });
  }

  chrome.runtime.onMessage.addListener((m) => {
    if (!m || m.type !== T_RIEMPI || !Array.isArray(m.valori) || typeof m.valori[0] !== 'string' || !m.valori[0]) return;
    const s = [corrente, ultimo].find((x) => x && x.dati.campo === m.campo);
    if (!s || !s.el.isConnected) return;
    riempi(s, m.valori, Array.isArray(m.poi) ? m.poi : []);
  });

  // Il tasto destro sul campo: la proposta torna anche dopo Esc.
  function apri(el) {
    if (attivo() !== el) { try { el.focus({ preventScroll: true }); } catch (_) {} }
    if (!corrente || corrente.el !== el) entra(el, 'clic');
    if (!corrente || corrente.el !== el) return;
    Object.assign(corrente, { dalUtente: true, chiesta: true, muto: false });
    invia('clic');
  }

  // Nei riquadri il content script arriva al primo gesto, a campo già preso; nella pagina, dopo un autofocus.
  try {
    const a = attivo();
    // Un clic dato mentre la pagina caricava vale quanto ci ha messo: il campo l'ha tenuto a fuoco fin qui.
    if (a && nelCampo(gesto, a)) sospeso = { el: a, ancora: chiave() };
    if (document.hasFocus() && a) entra(a, 'focus');
  } catch (_) {}

  // `segno`: il page-preload ci passa quello arrivato prima che Filo fosse montato in questo riquadro.
  global.SN_PROPOSTA_EMAIL = { segno: riceviSegno, apri, tipoDi, _test: { rettangolo, corrente: () => (corrente ? corrente.dati.campo : null) } };
})(typeof globalThis !== 'undefined' ? globalThis : self);
