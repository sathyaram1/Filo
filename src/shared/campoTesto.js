// Che cosa conta come «campo di testo», in un posto solo: lì Ctrl/Cmd+Z annulla quello che
// si scrive, altrimenti torna alla pagina precedente (#267). Il main manda la SORGENTE da
// valutare nella pagina, mai una copia. Le funzioni non citano niente fuori da questo file.

(function (global) {
  'use strict';

  // Gli `input` non testuali (spunte, bottoni, colore…) non contano: lì Ctrl+Z non ha
  // niente da annullare.
  function campoDiTesto(el) {
    if (!el) return false;
    // Un riquadro chiuso di Filo (data-sn-riquadro) non mostra a chi guarda da fuori il campo che ha il fuoco: se il
    // fuoco è lì dentro, si sta scrivendo (#1071).
    if (el.matches && el.matches('[data-sn-riquadro]:focus-within')) return true;
    if (el.matches && el.matches('input, textarea')) {
      const tipo = String((el.getAttribute && el.getAttribute('type')) || '').toLowerCase();
      const nonTesto = ['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'image', 'color', 'range'];
      if (el.tagName === 'INPUT' && nonTesto.indexOf(tipo) !== -1) return false;
      return !el.disabled && !el.readOnly;
    }
    // `isContentEditable` conta anche plaintext-only ed eredità; il selettore regge un elemento staccato.
    if (el.isContentEditable) return true;
    return !!(el.closest && el.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'));
  }

  // L'editor intero a cui appartiene un punto della pagina, null dove non si scrive: il modificabile più esterno. Col
  // documento tutto modificabile (designMode) è il corpo: sopra stanno gli strati di Filo.
  function radiceModificabile(n) {
    let el = n && n.nodeType === 3 ? n.parentElement : n;
    if (!el || !el.isContentEditable) return null;
    const corpo = (el.ownerDocument && el.ownerDocument.body) || null;
    if (corpo && el === el.ownerDocument.documentElement) return corpo;
    while (el !== corpo && el.parentElement && el.parentElement.isContentEditable) el = el.parentElement;
    return el;
  }

  // Il fuoco può essere annidato in uno shadow DOM o in un riquadro (gli editor di documenti
  // ricevono i tasti in un iframe): si scende fino al campo. Null se il fuoco è in un riquadro
  // d'altra origine, che da qui non si vede: la domanda va fatta a lui.
  function fuocoIn(doc) {
    let el = doc && doc.activeElement;
    let giri = 0;
    while (el && giri++ < 32) {
      if (el.shadowRoot && el.shadowRoot.activeElement) { el = el.shadowRoot.activeElement; continue; }
      if (/^i?frame$/i.test(el.tagName || '')) {
        // Da un riquadro in arrivo non si legge: toccato perderebbe il suo Filo (#1560), e la domanda va fatta a lui.
        const R = typeof globalThis !== 'undefined' ? globalThis.SN_RIQUADRI_IN_ARRIVO : null;
        let dentro = null;
        if (!R || !R.inArrivo(el)) { try { dentro = el.contentDocument; } catch (_) { dentro = null; } }
        if (!dentro) return null;
        el = dentro.activeElement;
        continue;
      }
      break;
    }
    return { el };
  }

  // Il campo dentro un'ombra chiusa (#685.1): da fuori la selezione scrivibile punta
  // ESATTAMENTE alla posizione dell'ospite a fuoco. Una selezione altrove è di un campo che la
  // pagina ha lasciato (fuoco passato a un contenitore, al body…): lì non si scrive più.
  function ospiteScrivibile(el, doc) {
    if (!el) return false;
    try {
      const d = el.ownerDocument || doc;
      if (el === d.body || el === d.documentElement || !el.parentNode) return false;
      if (!d.queryCommandEnabled('insertText')) return false;
      const radice = el.getRootNode ? el.getRootNode() : d;
      const s = (radice && radice !== d && typeof radice.getSelection === 'function') ? radice.getSelection() : d.getSelection();
      if (!s) return false;
      const i = Array.prototype.indexOf.call(el.parentNode.childNodes, el);
      return (s.anchorNode === el.parentNode && s.anchorOffset === i)
        || (s.focusNode === el.parentNode && s.focusOffset === i);
    } catch (_) { return false; }
  }

  // L'utente sta scrivendo in QUESTO documento? Null dal riquadro d'altra origine (fuocoIn).
  function scriveQui(doc) {
    const f = fuocoIn(doc);
    if (!f) return null;
    return campoDiTesto(f.el) || ospiteScrivibile(f.el, doc);
  }

  // L'ospite del campo sigillato in cui si scrive, la sola cosa che la pagina ne vede: il menu
  // del tasto destro ci offre Incolla e Detta con la stessa regola di Ctrl+Z (#471).
  function ospiteSigillato(doc) {
    const f = fuocoIn(doc);
    const el = f && f.el;
    return el && !campoDiTesto(el) && ospiteScrivibile(el, doc) ? el : null;
  }

  // La stessa domanda come sorgente da valutare dentro una pagina: così il main la fa
  // senza tenersene una copia.
  function sorgenteScriveQui() {
    return '(() => { const campoDiTesto = ' + campoDiTesto.toString()
      + '; const fuocoIn = ' + fuocoIn.toString()
      + '; const ospiteScrivibile = ' + ospiteScrivibile.toString()
      + '; const scriveQui = ' + scriveQui.toString()
      + '; return scriveQui(document); })()';
  }

  global.SN_CAMPO_TESTO = { campoDiTesto, radiceModificabile, scriveQui, ospiteSigillato, sorgenteScriveQui };
})(typeof globalThis !== 'undefined' ? globalThis : self);
