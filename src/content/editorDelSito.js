// Gli editor dei siti (contenteditable) visti da Filo, in un posto solo: qual è la radice, che testo c'è, quali sono di
// codice, e come ci si scrive perché il sito lo prenda. Li usano correttore, menu (actions.js) e testoDeiCampi.js.

(function (global) {
  'use strict';
  if (global.SN_EDITOR_SITO) return;

  const CODICE = '.CodeMirror, .cm-editor, .monaco-editor, .ace_editor, .ace_text-input, pre, code';
  // Un incolla lungo molti siti lo trasformano in un allegato: rimettendo un testo Filo lo manda a pezzi più corti.
  const PEZZO = 1000;

  // Un editor di codice, o qualcosa che ci sta dentro, anche oltre il confine di un'ombra.
  function diCodice(el) {
    try {
      for (let e = el; e && e.nodeType === 1;) {
        if (e.closest(CODICE)) return true;
        const r = e.getRootNode();
        e = r && r.host ? r.host : null;
      }
    } catch (_) {}
    return false;
  }

  // La radice è l'elemento modificabile più esterno. Un documento intero in modifica non è un editor.
  function eRadice(x) {
    return !!x && x.nodeType === 1 && x.isContentEditable && x !== document.body && x !== document.documentElement
      && !(x.parentElement && x.parentElement.isContentEditable);
  }

  function radice(n) {
    let el = n && n.nodeType === 1 ? n : n && n.parentElement;
    if (!el || !el.isContentEditable) return null;
    while (el.parentElement && el.parentElement.isContentEditable) el = el.parentElement;
    return eRadice(el) ? el : null;
  }

  // Il testo come testo semplice: un a capo fra i blocchi, la formattazione no. `pezzi` raccoglie dove sta ogni nodo di
  // testo, per ritrovare un tratto nella pagina.
  const BLOCCO = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DD|DIV|DL|DT|FIGCAPTION|FIGURE|FOOTER|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TR|UL)$/;
  const INVISIBILE = /[\u200b\ufeff]/g;
  function testo(el, pezzi = null) {
    let out = '';
    const aCapo = () => { if (out && !out.endsWith('\n')) out += '\n'; };
    const giro = (n, prof) => {
      for (let c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          const t = c.nodeValue.replace(INVISIBILE, '').replace(/\u00a0/g, ' ');
          if (!t) continue;
          if (pezzi) pezzi.push({ nodo: c, da: out.length, a: out.length + t.length });
          out += t;
          continue;
        }
        if (c.nodeType !== 1 || prof > 64) continue;
        // Il segnaposto che alcuni editor scrivono dentro di sé non è testo dell'utente.
        if (c.getAttribute('aria-hidden') === 'true' || c.hasAttribute('data-slate-placeholder')
          || /^(STYLE|SCRIPT|TEMPLATE|NOSCRIPT)$/.test(c.tagName)) continue;
        if (c.tagName === 'BR') { out += '\n'; continue; }
        // Le faccine di molte chat sono immagini col carattere nell'alt.
        if (c.tagName === 'IMG') { const alt = c.getAttribute('alt') || ''; if (alt.length <= 32) out += alt; continue; }
        const blocco = BLOCCO.test(c.tagName);
        if (blocco) aCapo();
        giro(c, prof + 1);
        if (blocco) aCapo();
      }
    };
    giro(el, 0);
    return out.replace(/\s+$/, '');
  }

  // Il tratto [da, a) del testo semplice, nella pagina. Un estremo su un a capo prende il confine fra i due blocchi.
  function intervallo(el, da, a) {
    const pezzi = [];
    testo(el, pezzi);
    const nelNodo = (p, k) => {
      const raw = p.nodo.nodeValue;
      for (let i = 0, visti = 0; i < raw.length; i++) {
        if (visti === k) return i;
        if (raw[i] !== '\u200b' && raw[i] !== '\ufeff') visti++;
      }
      return raw.length;
    };
    const i = pezzi.findIndex((p) => p.a > da);
    const f = pezzi.findIndex((p) => p.a >= a);
    if (i < 0) return null;
    const r = document.createRange();
    if (pezzi[i].da <= da) r.setStart(pezzi[i].nodo, nelNodo(pezzi[i], da - pezzi[i].da));
    else if (i > 0) r.setStart(pezzi[i - 1].nodo, pezzi[i - 1].nodo.nodeValue.length);
    else r.setStart(pezzi[i].nodo, 0);
    const fine = f < 0 ? pezzi[pezzi.length - 1] : pezzi[f];
    if (f < 0) r.setEnd(fine.nodo, fine.nodo.nodeValue.length);
    else r.setEnd(fine.nodo, fine.da <= a ? nelNodo(fine, a - fine.da) : 0);
    return r;
  }

  // Vero se l'editor ha preso l'incolla: chi tiene il testo da sé lo ferma e scrive nel punto giusto.
  function incollaUno(el, t) {
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', t);
      return !el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true }));
    } catch (_) { return false; }
  }

  // Si taglia in mezzo a una parola: uno spazio o un a capo in cima a un incolla molti editor lo buttano.
  function aPezzi(t) {
    const out = [];
    let da = 0;
    while (t.length - da > PEZZO) {
      let fino = da + PEZZO;
      while (fino > da + PEZZO / 2 && !/^[\p{L}\p{N}]{2}$/u.test(t.slice(fino - 1, fino + 1))) fino--;
      if (fino <= da + PEZZO / 2) { fino = da + PEZZO; if (/[\udc00-\udfff]/.test(t[fino])) fino--; }
      out.push(t.slice(da, fino));
      da = fino;
    }
    out.push(t.slice(da));
    return out;
  }

  function incolla(el, t, { corti = false } = {}) {
    const [primo, ...altri] = corti ? aPezzi(t) : [t];
    if (!incollaUno(el, primo)) return false;
    for (const p of altri) if (!incollaUno(el, p)) batti(el, p);
    return true;
  }

  function batti(el, t) {
    try { return (el.ownerDocument || document).execCommand('insertText', false, t); } catch (_) { return false; }
  }

  // Dove sta il cursore: un incolla, e se l'editor non lo prende una battuta.
  function scrivi(el, t) { return incolla(el, t) || batti(el, t); }

  global.SN_EDITOR_SITO = { diCodice, eRadice, radice, testo, intervallo, incolla, batti, scrivi, aPezzi };
})(typeof globalThis !== 'undefined' ? globalThis : self);
