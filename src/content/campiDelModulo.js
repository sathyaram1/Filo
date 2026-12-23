// I campi di un modulo di un sito visti insieme (#1762): che dato salvato chiede ognuno, e come ci si scrive dentro.
// Non sa cosa c'è di salvato. La classificazione: src/shared/campoCredenziali.js.

(function (global) {
  'use strict';
  if (global.SN_CAMPI_MODULO) return;
  const C = global.SN_CAMPO_ACCESSO;
  const K = global.SN_CAMPO_CREDENZIALI;
  if (!C || !K) return;

  const CAMPI_MAX = 300;
  const ETICHETTA = 'input,select,textarea';

  const tag = (el) => String((el && el.tagName) || '').toLowerCase();
  const campo = (el) => !!el && el.nodeType === 1 && /^(input|select|textarea)$/.test(tag(el));
  const primo = (e) => { try { return e.composedPath()[0] || e.target; } catch (_) { return e.target; } };

  // Una password resta tale quando l'occhio del sito la mostra: l'utente la scopre proprio per controllarla.
  const password = new WeakSet();
  const segnaPassword = (el) => { if (el && el.type === 'password' && tag(el) === 'input') password.add(el); };
  for (const t of ['focusin', 'input', 'pointerdown']) {
    window.addEventListener(t, (e) => {
      segnaPassword(primo(e));
      // L'occhio premuto prima di toccare il campo.
      if (t === 'pointerdown' && primo(e).getRootNode) { try { primo(e).getRootNode().querySelectorAll('input[type="password" i]').forEach(segnaPassword); } catch (_) {} }
    }, true);
  }
  try {
    new MutationObserver((l) => { for (const m of l) if (String(m.oldValue || '').toLowerCase() === 'password') password.add(m.target); })
      .observe(document, { subtree: true, attributes: true, attributeFilter: ['type'], attributeOldValue: true });
  } catch (_) {}

  // I campi in cui ha scritto Filo restano riservati: chi legge la pagina per un modello lo chiede con questo evento
  // (riempitoDaFilo di campiSegreti.js), che si ferma qui e alla pagina non arriva.
  const riempiti = new WeakSet();
  window.addEventListener((global.SN_CAMPI_SEGRETI || {}).RIEMPITO || 'filo:riempito', (e) => {
    e.stopImmediatePropagation();
    if (riempiti.has(primo(e))) e.preventDefault();
  }, true);

  // `libero` conta solo per un campo che si vede: uno nascosto non dice di chi è la password.
  function grezzo(el) {
    const t = C.trattiDi(el);
    const g = K.tipoDi(t && { ...t, eraPassword: password.has(el) }, location.hostname);
    return g.libero && !siVede(el) ? { ...g, libero: false } : g;
  }

  // Il modulo del campo; senza un <form>, tutti i campi sciolti dello stesso documento (o shadow root).
  function delloStesso(el) {
    let tutti = [];
    try {
      tutti = el.form ? Array.from(el.form.elements) : Array.from(el.getRootNode().querySelectorAll(ETICHETTA)).filter((x) => !x.form);
    } catch (_) { tutti = []; }
    const dentro = tutti.filter((x) => campo(x) && x.type !== 'hidden').slice(0, CAMPI_MAX);
    return dentro.includes(el) ? dentro : [...dentro, el];
  }

  // [{ el, tipo }] nell'ordine della pagina, '' compreso.
  function campi(el) {
    const l = delloStesso(el);
    const tipi = K.delModulo(l.map(grezzo));
    return l.map((x, i) => {
      // Un numero di carta spezzato in caselle da quattro cifre non si riempie con un valore solo.
      const spezzato = tipi[i] === 'carta.numero' && x.maxLength > 0 && x.maxLength < 12;
      return { el: x, tipo: spezzato ? '' : tipi[i] };
    });
  }

  function tipo(el) {
    if (!campo(el)) return '';
    const g = grezzo(el);
    // Un accesso o un campo che non chiede niente non hanno bisogno del resto del modulo.
    if (g.tipo === 'utente' || /password/.test(g.tipo) || (!g.tipo && !g.libero && !g.numero)) return g.tipo;
    const c = campi(el).find((x) => x.el === el);
    return c ? c.tipo : '';
  }

  // Il tipo di tanti campi insieme, un modulo per volta: chiederlo a uno a uno rileggerebbe ogni volta tutto il modulo.
  function tipi(els) {
    const out = new Map();
    for (const el of els) if (campo(el) && !out.has(el)) for (const c of campi(el)) out.set(c.el, c.tipo);
    return out;
  }

  const vuoto = (el) => (tag(el) === 'select' ? el.selectedIndex <= 0 || !el.value : !el.value);

  // Per scegliere dove portare il fuoco: se la proposta può comparire lo decide poi chi la misura.
  function siVede(el) {
    if (el.disabled || el.readOnly) return false;
    try {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility === 'visible';
    } catch (_) { return false; }
  }

  // Il nome utente scritto nel modulo di una password: quello più vicino prima di lei, se no il primo che c'è.
  function utenteDi(el) {
    const l = campi(el);
    const pieni = l.map((x, i) => ({ ...x, i })).filter((x) => (K.CHI_E.has(x.tipo) || x.tipo === 'indirizzo.email') && String(x.el.value || '').trim());
    const qui = l.findIndex((x) => x.el === el);
    const c = [...pieni].reverse().find((x) => x.i < qui) || pieni[0];
    return c ? String(c.el.value).trim() : '';
  }

  // Il prossimo campo vuoto che la stessa voce sa riempire: in avanti, poi dall'inizio del modulo.
  function prossimo(el, voluti) {
    const l = campi(el);
    const qui = l.findIndex((x) => x.el === el);
    const giro = [...l.slice(qui + 1), ...l.slice(0, Math.max(qui, 0))];
    const c = giro.find((x) => voluti.includes(x.tipo) && vuoto(x.el) && siVede(x.el));
    return c ? c.el : null;
  }

  // Come il campo vuole il dato (K.valoriPer), '' se non c'è da scegliere.
  function forma(el, t) {
    if (t === 'indirizzo.via') return campi(el).some((x) => x.tipo === 'indirizzo.civico') ? 'via' : '';
    if (t === 'indirizzo.provincia' || t === 'indirizzo.paese') return el.maxLength === 2 ? 'sigla' : '';
    if (t === 'carta.anno') return el.maxLength === 2 || /(^|[^ya])(yy|aa)([^ya]|$)/i.test(el.placeholder || '') ? 'corto' : 'lungo';
    if (t !== 'carta.scadenza') return '';
    return K.formaScadenza({ placeholder: `${el.placeholder || ''} ${el.getAttribute('aria-label') || ''}`, maxLength: el.maxLength, type: el.type });
  }

  const nudo = (v) => String(v || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\d]+/gu, '');

  function scegliVoce(el, valori) {
    const voci = Array.from(el.options || []).filter((o) => !o.disabled);
    for (const v of valori.map(nudo)) {
      const o = voci.find((x) => nudo(x.value) === v || nudo(x.textContent) === v);
      if (!o) continue;
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      set.call(el, o.value);
      if (el.selectedIndex !== o.index) el.selectedIndex = o.index;
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  /**
   * Scrive nel campo: `valori` è lo stesso dato in più forme, la prima per un campo di testo. L'`input` è vero
   * (execCommand: i framework lo vedono come una battitura), poi `change`. `esatto` per un segreto: una maschera
   * del sito che lo riscrive è un guasto, mentre un numero di carta spaziato va bene.
   */
  function scrivi(el, valori, { esatto = false } = {}) {
    riempiti.add(el);
    try { el.focus({ preventScroll: true }); } catch (_) {}
    if (tag(el) === 'select') return scegliVoce(el, valori);
    const v = valori[0];
    try { el.select(); } catch (_) {}
    let ok = false;
    try { ok = el.ownerDocument.execCommand('insertText', false, v); } catch (_) { ok = false; }
    if (!ok || !scritto(el, valori, { esatto })) {
      try {
        const P = tag(el) === 'textarea' ? HTMLTextAreaElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(el, v);
        el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: v }));
      } catch (_) { return false; }
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return scritto(el, valori, { esatto });
  }

  // Nel campo c'è quel dato? Un sito può riscriverlo anche un attimo dopo.
  function scritto(el, valori, { esatto = false } = {}) {
    if (tag(el) === 'select') { const o = el.options[el.selectedIndex]; return !!o && valori.map(nudo).some((v) => v === nudo(o.value) || v === nudo(o.textContent)); }
    const v = valori[0];
    if (el.value === v) return true;
    const a = nudo(el.value); const b = nudo(v);
    // Un telefono senza il suo prefisso è lo stesso dato; un campo troppo corto taglia invece la fine.
    return !esatto && !!b && (a === b || (a.length >= 6 && b.endsWith(a)));
  }

  global.SN_CAMPI_MODULO = { campi, tipo, tipi, vuoto, siVede, utenteDi, prossimo, forma, scrivi, scritto };
})(typeof globalThis !== 'undefined' ? globalThis : self);
