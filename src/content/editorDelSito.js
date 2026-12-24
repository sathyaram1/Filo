// Gli editor dei siti (contenteditable) visti da Filo, in un posto solo: qual è la radice, che testo c'è, quali sono di
// codice, come ci si scrive perché il sito lo prenda, quale gesto lo manda. Per correttore, menu e testoDeiCampi.js.

(function (global) {
  'use strict';
  if (global.SN_EDITOR_SITO) return;
  const { senzaInvisibili, postoGrezzo } = global.SN_TESTO_SCRITTO;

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

  // Un documento intero in modifica non è un editor.
  function radice(n) {
    const el = global.SN_CAMPO_TESTO.radiceModificabile(n);
    return el && el !== document.body && el !== document.documentElement ? el : null;
  }
  const eRadice = (x) => !!x && x.nodeType === 1 && x.isContentEditable && radice(x) === x;

  // Il testo come testo semplice: un a capo fra i blocchi, la formattazione no. `pezzi` raccoglie dove sta ogni nodo di
  // testo, per ritrovare un tratto nella pagina.
  const BLOCCO = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DD|DIV|DL|DT|FIGCAPTION|FIGURE|FOOTER|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TR|UL)$/;
  function testo(el, pezzi = null) {
    let out = '';
    const aCapo = () => { if (out && !out.endsWith('\n')) out += '\n'; };
    const giro = (n, prof) => {
      for (let c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          const t = senzaInvisibili(c.nodeValue).replace(/\u00a0/g, ' ');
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
    const nelNodo = (p, k) => postoGrezzo(p.nodo.nodeValue, k);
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

  // --- Cosa chiede un gesto a un editor ------------------------------------------------------------------------------
  const CONTROLLO = 'button, a, label, summary, select, [onclick], [tabindex="0"], input:is([type="submit"], [type="button"], [type="image"], [type="checkbox"], [type="radio"]), '
    + ['button', 'link', 'menuitem', 'tab', 'option', 'checkbox', 'switch', 'radio'].map((r) => `[role="${r}"]`).join(', ');
  // Un collegamento porta altrove, e questi aprono, scelgono o accendono qualcosa: nessuno manda.
  const NON_MANDA = 'label, summary, select, [aria-haspopup]:not([aria-haspopup="false"]), [aria-expanded], [aria-pressed], [role="tab"], [role="link"], '
    + '[role="menuitem"], [role="option"], [role="checkbox"], [role="switch"], [role="radio"], [type="checkbox"], [type="radio"], '
    + 'a[href]:not([href=""], [href^="#"], [href^="javascript:"])';
  const MANDA = /invia|pubblica|\b(send|post|submit|tweet|publish)\b|enviar|publicar|envoyer|publier|senden|posten/i;
  // Mandano la risposta, o aprono la casella per scriverla.
  const RISPONDI = /rispondi|commenta|\b(reply|comment)\b|responder|comentar|r[ée]pondre|antworten|kommentieren/i;
  const RINUNCIA = /^[\s×✕✖✗x]*$|annull|chiud|scart|elimin|indietro|cancel|\b(close|discard|dismiss|delete|back)\b|abbrech|schlie(ß|ss)|verwerf|fermer|annul|supprim|cerrar|descart|fechar/i;
  // Il testo attorno a editor e pulsante oltre cui non stanno più nello stesso riquadro: in mezzo c'è un altro post.
  const ACCANTO_LETTERE = 400;
  const IN_MEZZO_LETTERE = 30;

  function contiene(n, el) {
    for (let x = el; x; x = x.getRootNode().host) if (n.contains(x)) return true;
    return false;
  }
  function accanto(comune, el) {
    let lettere = 0;
    const w = document.createTreeWalker(comune, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => (
      n === el || (n.nodeType === 1 && /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(n.tagName)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
    while (lettere <= ACCANTO_LETTERE && w.nextNode()) if (w.currentNode.nodeType === 3) lettere += w.currentNode.nodeValue.trim().length;
    return lettere <= ACCANTO_LETTERE;
  }

  // Quello che l'utente ha premuto, se fa qualcosa: un clic sul testo della pagina, o dentro un editor, no.
  function premuto(e) {
    const p = e.composedPath().filter((n) => n.nodeType === 1);
    for (const n of p) {
      if (eRadice(n)) return null;
      if (n.matches(CONTROLLO)) return n;
    }
    try { return p[0] && getComputedStyle(p[0]).cursor === 'pointer' ? p[0] : null; } catch (_) { return null; }
  }

  // Le caselle di testo che si vedono dentro `n`, tolta `el`.
  const altreCaselle = (n, el) => [...n.querySelectorAll('textarea, input, [contenteditable]')]
    .some((x) => x !== el && !x.contains(el) && !el.contains(x) && x.getAttribute('contenteditable') !== 'false'
      && (x.tagName !== 'INPUT' || global.SN_TESTO_CAMPI.TIPI.test(x.type)) && x.getClientRects().length > 0);

  // `c` viene dopo `el`, con in mezzo nient'altro che comandi: è il pulsante di quel riquadro.
  function subitoDopo(comune, el, c) {
    const qui = comune.getRootNode();
    const lassu = (n) => { while (n && n.getRootNode() !== qui) n = n.getRootNode().host; return n; };
    const da = lassu(el);
    const a = lassu(c);
    if (!da || !a) return false;
    if (da === a) return true;
    if (!(da.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
    const w = document.createTreeWalker(comune, NodeFilter.SHOW_TEXT);
    w.currentNode = da;
    let lettere = 0;
    for (let t = w.nextNode(); t && lettere <= IN_MEZZO_LETTERE; t = w.nextNode()) {
      if (da.contains(t)) continue;
      if (a.contains(t) || (a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      if (t.parentElement && !t.parentElement.closest(CONTROLLO)) lettere += t.nodeValue.trim().length;
    }
    return lettere <= IN_MEZZO_LETTERE;
  }

  // Cosa dice un tasto o un clic del testo che sta in `el`, casella o editor: { livello, tasto, riapre }, null se non
  // c'entra. 'manda' lo dice da sé (Invio, «Pubblica»); 'forse' un pulsante lì accanto che non dice cosa fa (spesso ha
  // solo l'icona); 'prova' vale solo se il testo arriva davvero al sito; 'rinuncia' chiude o porta altrove, 'lontano' lo
  // stesso fuori da quel riquadro; 'altrove' un clic su niente. `riapre`: il nome del pulsante può anche voler dire «apri
  // la risposta», e una casella nuova dopo di lui lo dice.
  function gestoDiInvio(e, el) {
    const suoi = e.composedPath().filter((n) => n.nodeType === 1);
    if (e.type === 'keydown') {
      if (e.key === 'Escape') return { livello: 'rinuncia' };
      const invio = e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.isComposing && e.keyCode !== 229;
      if (!invio || (suoi[0] !== el && radice(suoi[0]) !== el)) return null;
      // In un modulo con altre caselle Invio può solo portare al passo dopo.
      return { livello: el.tagName === 'INPUT' && el.form && altreCaselle(el.form, el) ? 'prova' : 'manda', invio: true };
    }
    if (suoi.includes(el)) return null;
    const c = premuto(e);
    if (!c) return { livello: 'altrove' };
    const detto = String(c.getAttribute('aria-label') || c.getAttribute('title') || c.value || c.textContent || '').trim().slice(0, 80);
    const comune = suoi.find((n) => contiene(n, el));
    const vicino = !!comune && accanto(comune, el);
    const chiude = !!detto && RINUNCIA.test(detto);
    // «Invia e chiudi», «Annulla la risposta»: il nome dice tutte e due le cose, e decide la richiesta.
    const ambiguo = chiude && (MANDA.test(detto) || RISPONDI.test(detto));
    if (c.matches(NON_MANDA) || (chiude && !ambiguo)) return { livello: vicino ? 'rinuncia' : 'lontano' };
    if (!vicino || ambiguo) return { livello: 'prova' };
    if (c.form && c.type === 'submit' && c.form.contains(el)) return { livello: 'manda' };
    // Il pulsante sta più vicino a un'altra casella: è suo.
    if (suoi.slice(0, suoi.indexOf(comune)).some((n) => altreCaselle(n, el))) return { livello: 'prova' };
    if (MANDA.test(detto)) return { livello: 'manda' };
    if (RISPONDI.test(detto)) return { livello: subitoDopo(comune, el, c) ? 'manda' : 'prova', tasto: c, riapre: true };
    return { livello: 'forse' };
  }

  global.SN_EDITOR_SITO = { diCodice, eRadice, radice, testo, intervallo, incolla, batti, scrivi, aPezzi, premuto, gestoDiInvio };
})(typeof globalThis !== 'undefined' ? globalThis : self);
