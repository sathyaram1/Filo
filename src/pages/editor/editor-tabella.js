// Una tabella nel documento dell'Editor (#3493): entra incollando righe copiate da una tabella, si salva e si riapre in
// colonne. Dentro una voce di elenco, una citazione o un'altra tabella non sta: lì si incolla come testo.
// La prova: tests/editor-tabella.spec.mjs.

(function (global) {
  'use strict';

  // Una tabella ha molte celle per riga: oltre, il foglio si fermerebbe per secondi a ogni battuta.
  const CELLE_MAX = 10_000;
  const NON_QUI = 'li, blockquote, pre, table';

  // L'HTML degli appunti se è una tabella e basta: una tabella dentro un articolo, o una pagina impaginata a tabelle, resta
  // testo. Si legge in un documento inerte e se ne prende solo il testo, coi suoi collegamenti. → righe di { h, celle }
  function leggi(html, { buono }) {
    if (!/<table[\s>]/i.test(html || '')) return null;
    const d = new DOMParser().parseFromString(html, 'text/html');
    const t = d.querySelectorAll('table');
    if (t.length !== 1) return null;
    const righe = [];
    let celle = 0;
    for (const [i, r] of [...t[0].rows].entries()) {
      const riga = righe[i] || (righe[i] = []);
      for (const c of r.cells) {
        let k = 0;
        while (riga[k] !== undefined) k++;
        // Una cella unita sta nella sua prima casella, e le altre restano vuote: le colonne dopo non si spostano.
        for (let y = 0; y < Math.min(c.rowSpan || 1, t[0].rows.length - i); y++) {
          for (let x = 0; x < Math.min(c.colSpan || 1, 200); x++) (righe[i + y] || (righe[i + y] = []))[k + x] = '';
        }
        riga[k] = { h: c.tagName === 'TH', html: global.SN_FORME.conCollegamenti(c.innerHTML, { buono }).join('<br>') };
        celle++;
      }
    }
    const largo = Math.max(0, ...righe.map((r) => r.length));
    t[0].remove();
    for (const x of d.body.querySelectorAll('style, script')) x.remove();
    if (celle < 2 || d.body.textContent.trim() || d.body.querySelector('img')) return null;
    if (largo * righe.length > CELLE_MAX) return 'troppe';
    return righe.map((r) => Array.from({ length: largo }, (_x, i) => r[i] || { h: false, html: '' }));
  }

  const scrivi = (righe) => `<table><tbody>${righe.map((r) => `<tr>${r.map((c) => `<${c.h ? 'th' : 'td'}>${c.html || '<br>'}</${c.h ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</tbody></table>`;

  // Vero se l'ha incollata lei. Con `insertHTML`, così un Annulla la toglie intera.
  function incolla(docEl, html, { buono, avviso }) {
    const sel = global.getSelection();
    const n = sel && sel.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null;
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    if (!el || !docEl.contains(el) || (el !== docEl && el.closest(NON_QUI))) return false;
    const righe = leggi(html, { buono });
    if (!righe) return false;
    if (righe === 'troppe') { avviso(`Più di ${CELLE_MAX.toLocaleString('it-IT', { useGrouping: true })} celle: le righe sono entrate come testo.`); return false; }
    // Il paragrafo dopo dà al cursore un posto dove continuare a scrivere.
    return document.execCommand('insertHTML', false, `${scrivi(righe)}<p><br></p>`);
  }

  // Una cella può avere più righe: nel modello stanno in un paragrafo solo, divise da un a capo.
  function cellaInPM(td, inlineToPM) {
    const copia = td.cloneNode(true);
    [...copia.children].forEach((x) => {
      if (!/^(P|DIV)$/.test(x.tagName)) return;
      // L'a capo in fondo a un blocco non si vede: tenuto, una riga vuota diventava due.
      if (x.lastChild && x.lastChild.nodeName === 'BR') x.lastChild.remove();
      if (x.previousSibling) x.before(document.createElement('br'));
      if (x.nextSibling && !/^(P|DIV)$/.test(x.nextSibling.nodeName)) x.after(document.createElement('br'));
    });
    const dentro = inlineToPM(copia, []);
    if (dentro.length && dentro[dentro.length - 1].type === 'hardBreak') dentro.pop();
    return { type: td.tagName === 'TH' ? 'tableHeader' : 'tableCell', content: [{ type: 'paragraph', content: dentro }] };
  }
  const inPM = (el, inlineToPM) => ({
    type: 'table',
    content: [...el.rows].map((r) => ({ type: 'tableRow', content: [...r.cells].map((c) => cellaInPM(c, inlineToPM)) })),
  });
  const inHtml = (b, inlineToHtml) => scrivi((b.content || []).map((r) => (r.content || []).map((c) => ({
    h: c.type === 'tableHeader', html: c.content && c.content[0] ? inlineToHtml(c.content[0].content) : '',
  }))));

  // Svuotare le celle non toglie la tabella: lo fa questa voce, e un Annulla la rimette.
  function vociMenu(docEl) {
    return (target) => {
      const t = target && target.closest ? target.closest('table') : null;
      if (!t || !docEl.contains(t)) return [];
      return [{
        label: 'Togli la tabella',
        elemento: t,
        onClick: () => {
          docEl.focus();
          const r = document.createRange();
          r.selectNode(t);
          const sel = global.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
          document.execCommand('delete');
        },
      }];
    };
  }

  global.SN_EDITOR_TABELLA = Object.freeze({ incolla, inPM, inHtml, vociMenu });
})(typeof globalThis !== 'undefined' ? globalThis : this);
