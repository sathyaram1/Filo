// La pagina della tastiera su schermo (#1982): disegna i tasti dallo stato del main e gli dice quale è stato premuto,
// per posto; cosa scrive e dove lo decide il main (src/main/tastieraSchermo.js). Qui non si scrive mai niente.

(() => {
  const api = window.filoTastiera;
  const K = window.SN_TASTIERA_SCHERMO;
  const ICONE = window.SN_ICONS || {};
  if (!api || !K) return;

  const radice = document.documentElement;
  const tasti = document.getElementById('tasti');
  let stato = null;
  let firma = '';

  const NOMI = {
    Tab: ['Tab', 'Tab'], Backspace: ['⌫', 'Cancella'], Enter: ['Invio', 'Invio'], CapsLock: ['⇪', 'Bloc Maiusc'],
    Shift: ['⇧', 'Maiusc'], Escape: ['Esc', 'Esc'], Spazio: ['', 'Spazio'], Left: ['←', 'Sinistra'], Right: ['→', 'Destra'],
    Up: ['↑', 'Su'], Down: ['↓', 'Giù'],
  };

  function applicaTema(t) {
    const tema = (t && typeof t.theme === 'string' && t.theme) || 'system';
    const scuro = tema === 'dark' || (tema !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    radice.dataset.snTheme = scuro ? 'dark' : 'light';
    try { window.SN_THEME_TOKENS && window.SN_THEME_TOKENS.applyToDocument(document, (t && t.tokens) || {}); } catch (_) {}
  }

  function etichetta(k) {
    if (typeof k.c === 'string') return [K.carattere(k, stato), ''];
    if (k.t === 'Strato') return stato.strato === 'simboli' ? ['ABC', 'Lettere'] : ['?123', 'Numeri e simboli'];
    return NOMI[k.t] || [k.t, k.t];
  }

  function disegna() {
    const nuova = [stato.disposizione, stato.strato, stato.shift, stato.caps].join('|');
    if (nuova === firma) return;
    firma = nuova;
    const righe = K.righe(stato.disposizione, stato.strato);
    tasti.textContent = '';
    righe.forEach((riga, r) => {
      const div = document.createElement('div');
      div.className = 'riga';
      riga.forEach((k, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tasto' + (typeof k.c === 'string' ? '' : ' speciale');
        b.dataset.r = String(r);
        b.dataset.i = String(i);
        b.dataset.k = typeof k.c === 'string' ? k.c : k.t;
        b.style.flexGrow = String(k.w || 1);
        const [testo, nome] = etichetta(k);
        b.textContent = testo;
        if (nome) b.setAttribute('aria-label', nome);
        const acceso = (k.t === 'Shift' && stato.shift) || (k.t === 'CapsLock' && stato.caps);
        if (acceso) b.classList.add('acceso');
        div.appendChild(b);
      });
      tasti.appendChild(div);
    });
  }

  api.on('tastiera:stato', (d) => {
    if (!d || typeof d !== 'object') return;
    stato = {
      disposizione: d.disposizione === 'en' ? 'en' : 'it',
      strato: d.strato === 'simboli' ? 'simboli' : 'lettere',
      shift: !!d.shift,
      caps: !!d.caps,
    };
    applicaTema(d.tema);
    for (const [k, v] of Object.entries(d.vars || {})) {
      if (/^--sn-[a-z-]+$/.test(k) && /^[0-9.]+$/.test(String(v))) radice.style.setProperty(k, String(v));
    }
    const o = K.opzioni({ tasto: d.tasto, opacita: d.opacita });
    radice.style.setProperty('--tasto', `${o.tasto}px`);
    document.getElementById('tastiera').style.opacity = String(o.opacita / 100);
    disegna();
  });

  // ── Premere, e tenere premuto ──────────────────────────────────────────
  let premuto = null;
  function lascia() {
    if (!premuto) return;
    clearTimeout(premuto.attesa);
    clearInterval(premuto.ripeti);
    premuto.b.classList.remove('giu');
    premuto = null;
  }
  tasti.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('.tasto');
    if (!b || e.button !== 0 || !stato) return;
    e.preventDefault();
    lascia();
    try { b.setPointerCapture(e.pointerId); } catch (_) {}
    b.classList.add('giu');
    const posto = { r: Number(b.dataset.r), i: Number(b.dataset.i) };
    api.manda('tastiera:premi', posto);
    premuto = { b, attesa: null, ripeti: null };
    const k = K.tastoA(stato.disposizione, stato.strato, posto.r, posto.i);
    if (K.siRipete(k)) {
      premuto.attesa = setTimeout(() => {
        if (premuto && premuto.b === b) premuto.ripeti = setInterval(() => api.manda('tastiera:premi', posto), K.RIPETI.ogniMs);
      }, K.RIPETI.attesaMs);
    }
  });
  tasti.addEventListener('pointerup', lascia);
  tasti.addEventListener('pointercancel', lascia);
  tasti.addEventListener('lostpointercapture', lascia);
  window.addEventListener('blur', lascia);

  // ── Spostare e misurare: i punti dello schermo al main, che muove la finestra ──
  function presa(el, canale, classe) {
    let attiva = false;
    let ultimo = null;
    let quadro = 0;
    const manda = (fase) => { if (ultimo) api.manda(canale, { fase, sx: ultimo.x, sy: ultimo.y }); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target.closest && e.target.closest('.chiudi'))) return;
      e.preventDefault();
      attiva = true;
      ultimo = { x: e.screenX, y: e.screenY };
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      if (classe) el.classList.add(classe);
      manda('inizio');
    });
    el.addEventListener('pointermove', (e) => {
      if (!attiva) return;
      ultimo = { x: e.screenX, y: e.screenY };
      if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; if (attiva) manda('muovi'); });
    });
    const fine = (e) => {
      if (!attiva) return;
      attiva = false;
      if (e && Number.isFinite(e.screenX)) ultimo = { x: e.screenX, y: e.screenY };
      if (classe) el.classList.remove(classe);
      manda('fine');
    };
    el.addEventListener('pointerup', fine);
    el.addEventListener('pointercancel', fine);
  }
  presa(document.getElementById('testata'), 'tastiera:sposta', 'presa-attiva');
  presa(document.getElementById('maniglia'), 'tastiera:misura', '');

  const chiudi = document.getElementById('chiudi');
  chiudi.innerHTML = typeof ICONE.close === 'function' ? ICONE.close(14) : '×';
  chiudi.addEventListener('click', () => api.manda('tastiera:chiudi'));
  chiudi.addEventListener('mouseenter', () => {
    const r = chiudi.getBoundingClientRect();
    api.manda('tastiera:fumetto', { testo: chiudi.dataset.tip, x: r.left + r.width / 2, y: r.bottom + 4 });
  });
  chiudi.addEventListener('mouseleave', () => api.manda('tastiera:fumetto', { testo: '' }));

  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    lascia();
    api.manda('tastiera:menu', { x: e.clientX, y: e.clientY });
  });
  // Niente di questa pagina prende il fuoco: il campo in cui l'utente scrive lo tiene.
  document.addEventListener('mousedown', (e) => e.preventDefault());

  api.manda('tastiera:pronta');
})();
