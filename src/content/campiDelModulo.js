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
  const grezzo = (el) => K.tipoDi(C.trattiDi(el), location.hostname);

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
    if (!g.tipo || g.tipo === 'utente' || /password/.test(g.tipo)) return g.tipo;
    const c = campi(el).find((x) => x.el === el);
    return c ? c.tipo : '';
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
    const pieni = l.map((x, i) => ({ ...x, i })).filter((x) => (x.tipo === 'utente' || x.tipo === 'email' || x.tipo === 'indirizzo.email') && String(x.el.value || '').trim());
    const qui = l.findIndex((x) => x.el === el);
    const c = [...pieni].reverse().find((x) => x.i < qui) || pieni[0];
    return c ? String(c.el.value).trim() : '';
  }

  // Il prossimo campo vuoto che la stessa voce sa riempire: in avanti, poi dall'inizio del modulo.
  function prossimo(el, tipi) {
    const l = campi(el);
    const qui = l.findIndex((x) => x.el === el);
    const giro = [...l.slice(qui + 1), ...l.slice(0, Math.max(qui, 0))];
    const c = giro.find((x) => tipi.includes(x.tipo) && vuoto(x.el) && siVede(x.el));
    return c ? c.el : null;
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
    try { el.focus({ preventScroll: true }); } catch (_) {}
    if (tag(el) === 'select') return scegliVoce(el, valori);
    const v = valori[0];
    try { el.select(); } catch (_) {}
    let ok = false;
    try { ok = el.ownerDocument.execCommand('insertText', false, v); } catch (_) { ok = false; }
    const giusto = () => el.value === v || (!esatto && !!nudo(v) && nudo(el.value) === nudo(v));
    if (!ok || !giusto()) {
      try {
        const P = tag(el) === 'textarea' ? HTMLTextAreaElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(el, v);
        el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: v }));
      } catch (_) { return false; }
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return giusto();
  }

  global.SN_CAMPI_MODULO = { campi, tipo, vuoto, siVede, utenteDi, prossimo, scrivi };
})(typeof globalThis !== 'undefined' ? globalThis : self);
