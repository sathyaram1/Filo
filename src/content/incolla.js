// «Incolla» di Filo nel campo del tasto destro: gli appunti, una loro forma («Incolla come»), una voce della cronologia, e
// la frase dettata. Che forma prende un campo lo decide SN_FORME (#2557); chi legge gli appunti è il main (#586). Da
// SN_ACTIONS, che lo prepara con init(). Prove: tests/incolla-per-campo.spec.mjs, tests/clipboard-*.spec.mjs.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const I18n = global.SN_I18N;
  const Popup = global.SN_POPUP;
  const Tasti = global.SN_TASTI;
  // Chiesto a ogni uso: su una pagina web il primo che lo legge lo carica.
  const forme = () => global.SN_FORME;

  let deps = {
    getPasteContext: () => null,
    restorePasteContext: () => false,
    blobDaDataUrl: () => null,
    scriviNellaCasella: () => false,
    descriptionToFilename: () => null,
    requestImageDescription: async () => null,
  };

  // Ciò che scriviamo noi in un campo di un riquadro di Filo lo deve sentire anche il riquadro, che ai finti è chiuso.
  const nostro = (ev) => (global.SN_FILO_UI?.nostro ? global.SN_FILO_UI.nostro(ev) : ev);

  // Il tipo del campo dove si sta per incollare. Un editor di codice è fatto di testo, anche se è un campo modificabile.
  function campo(ctx = deps.getPasteContext()) {
    const F = forme();
    if (!ctx || !ctx.el) return F.CAMPO.SEMPLICE;
    if (ctx.kind === 'sigillato') return sigillatoRicco(ctx) ? F.CAMPO.RICCO : F.CAMPO.SEMPLICE;
    if (ctx.kind === 'ce' && global.SN_EDITOR_SITO?.diCodice?.(ctx.el)) return F.CAMPO.SEMPLICE;
    return F.campoDi(ctx.el);
  }

  // `letti`: quelli che il main ha letto dopo il clic su «Incolla» nello strato del menu (#1054). Senza, li chiede solo
  // il menu dello strato dei riquadri (l'Aiuto): al content script di una pagina il main dice no (#1056).
  async function pasteFromClipboard(letti = null, forma = '') {
    let dati = letti && typeof letti === 'object' ? { ok: true, ...letti } : null;
    if (!dati) try { dati = await chrome.runtime.sendMessage({ type: MSG.APPUNTI_DI_FILO, campo: campo(), forma }); } catch (_) { dati = null; }
    if (!dati || !dati.ok) { Popup.toastErrore('toast_paste_failed'); return; }
    if (metti(dati) === 'immagine' && dati.descrivi) deps.requestImageDescription(dati.immagine).catch(() => {});
  }

  // `giaInCima`: scelta nello strato, il main l'ha già riportata in cima (#1054).
  async function pasteHistoryEntry(entry, { giaInCima = false } = {}) {
    if (!entry) return;
    if (!giaInCima) chrome.runtime.sendMessage({ type: MSG.PUSH_CLIPBOARD_ENTRY, entry, via: 'cronologia' }).catch(() => {});
    deps.restorePasteContext();
    const immagine = entry.type === 'image' ? String(entry.dataUrl || '') : '';
    const d = forme().daIncollare(campo(), forme().leggi({ testo: entry.text || '', html: entry.html || '', immagine: !!immagine }));
    metti({ ...d, immagine: d.immagine ? immagine : '' }, deps.descriptionToFilename(entry.description));
  }

  /** Mette nel campo una forma già scelta: { testo, html, immagine }. Torna 'immagine', 'testo' o '' se non c'è riuscito. */
  function metti({ testo = '', html = '', immagine = '' }, nomeFile = null) {
    deps.restorePasteContext();
    const ctx = deps.getPasteContext();
    const blob = immagine ? deps.blobDaDataUrl(immagine) : null;
    if (blob && ctx?.kind === 'input') {
      // Una casella non tiene un'immagine: la allega chi ha un posto suo per lei (la chat, il feedback).
      const ev = nostro(new CustomEvent('filo:paste-image', { bubbles: true, cancelable: true, detail: { blob } }));
      if (ctx.el.dispatchEvent(ev) === false) { Popup.showToast(I18n.t('toast_pasted_image')); return 'immagine'; }
    }
    if (blob && (campo(ctx) === forme().CAMPO.RICCO || (ctx?.kind === 'ce' && !testo))) {
      if (!insertImageInEditable(blob, immagine, { nomeFile, html })) { Popup.toastErrore(soloTesto(ctx.el) ? 'toast_cannot_paste_image' : 'toast_paste_failed'); return ''; }
      Popup.showToast(I18n.t('toast_pasted_image'));
      return 'immagine';
    }
    if (blob && !testo) { Popup.toastErrore('toast_cannot_paste_image'); return ''; }
    if (!testo && !html) return '';
    if (!html || !inserisciHtml(ctx, html, testo)) insertTextAtSelection(testo || forme().testo(html));
    return 'testo';
  }

  // Un editor che si dichiara «solo testo semplice»: un'immagine la prende solo la pagina, se ascolta l'incolla.
  const soloTesto = (el) => /^plaintext/i.test(String(el?.contentEditable || ''));

  // Il campo del blocco sigillato (#471) prende un'immagine? Lo dice il browser dove sta il cursore, finché il fuoco è lì.
  function sigillatoRicco(ctx) {
    if (!ctx || ctx.kind !== 'sigillato' || !ctx.el || document.activeElement !== ctx.el) return false;
    try { return document.queryCommandEnabled('insertImage'); } catch (_) { return false; }
  }

  const comando = (nome, valore) => { try { return document.execCommand(nome, false, valore); } catch (_) { return false; } };

  // La selezione va ripristinata PRIMA di inserire: il click sul bottone sposta il fuoco, e sugli editor moderni
  // execCommand inseriva a fine testo invece che al caret.
  function tornaAlPunto(ctx) {
    ctx.el.focus();
    const sel = window.getSelection();
    if (ctx.range && ctx.el.contains(ctx.range.startContainer)) {
      try { sel.removeAllRanges(); sel.addRange(ctx.range); } catch (_) {}
    }
    return sel;
  }

  // Gli editor moderni hanno un handler paste e ignorano il resto. Vero se l'editor l'ha preso.
  function comeIncolla(el, { testo = '', html = '', file = null }) {
    try {
      const dt = new DataTransfer();
      if (testo) dt.setData('text/plain', testo);
      if (html) dt.setData('text/html', html);
      if (file) dt.items.add(file);
      return !el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true }));
    } catch (_) { return false; }
  }

  // Incolla e dettatura li ha chiesti l'utente a Filo, fuori dalla pagina: il correttore li tratta come scritti a mano.
  function annuncia(el, testo) {
    try { global.SN_GESTO?.segna([global.SN_GESTO.CHIUDE], { el, x: null, y: null, tasto: '' }); } catch (_) {}
    try { global.SN_SPELLCHECK?.scriveFilo?.(el, testo); } catch (_) {}
  }

  // Testo con la sua formattazione. false: qui non si può, e si scrive il testo.
  function inserisciHtml(ctx, html, testo) {
    if (campo(ctx) !== forme().CAMPO.RICCO || !ctx.el.isConnected) return false;
    annuncia(ctx.el, testo || forme().testo(html));
    if (ctx.kind === 'sigillato') return comando('insertHTML', html);
    tornaAlPunto(ctx);
    return comeIncolla(ctx.el, { testo, html }) || comando('insertHTML', html);
  }

  // Nel blocco sigillato dentro non si entra: resta il comando del browser dove sta il cursore.
  function insertImageInEditable(blob, dataUrl, { nomeFile = null, html = '' } = {}) {
    const ctx = deps.getPasteContext();
    if (sigillatoRicco(ctx)) return html ? comando('insertHTML', html) : comando('insertImage', dataUrl);
    if (!ctx || ctx.kind !== 'ce') return false;
    const el = ctx.el;
    if (!el || !el.isConnected) return false;
    const sel = tornaAlPunto(ctx);

    let file = null;
    try { file = new File([blob], nomeFile || 'image.png', { type: blob.type || 'image/png' }); } catch (_) {}
    if (file && comeIncolla(el, { file, html })) return true;
    if (soloTesto(el)) return false;
    // Con l'HTML l'immagine porta il suo collegamento, come quando la incolla il browser.
    if ((html && comando('insertHTML', html)) || comando('insertImage', dataUrl)) return true;

    try {
      let range = sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      if (!range || !el.contains(range.startContainer)) {
        range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
      }
      const img = document.createElement('img');
      img.src = dataUrl;
      range.deleteContents();
      range.insertNode(img);
      range.setStartAfter(img);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      ctx.range = range.cloneRange();
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
      return true;
    } catch (_) {}

    return false;
  }

  function insertTextAtSelection(text) {
    const ctx = deps.getPasteContext();
    if (!ctx) return;
    const { kind, el } = ctx;
    if (!el || !el.isConnected) return;
    annuncia(el, text);
    if (kind === 'input') {
      const start = ctx.start ?? el.value.length;
      const end = ctx.end ?? el.value.length;
      // Un incolla vero: chi ascolta il campo lo distingue da quello che l'utente scrive (#592.2).
      deps.scriviNellaCasella(el, { start, end }, text, 'insertFromPaste');
      const caret = start + text.length;
      try { el.setSelectionRange(caret, caret); } catch (_) {}
      ctx.start = caret;
      ctx.end = caret;
    } else if (kind === 'sigillato') {
      // Il campo di un blocco sigillato (#471) non si raggiunge: si scrive dove sta il fuoco, come la correzione di #438.
      if (document.activeElement !== el) { Popup.toastErrore('toast_paste_failed'); return; }
      comando('insertText', text);
    } else if (kind === 'ce') {
      tornaAlPunto(ctx);
      // Gli editor controllati tengono la loro selezione anche dopo il blur e inseriscono nel punto giusto; execCommand
      // lì finiva in coda.
      global.SN_EDITOR_SITO.scrivi(el, text);
    }
  }

  // Riallinea il punto d'incolla a dov'è il cursore ADESSO: la dettatura dura a lungo, e
  // il testo atterrerebbe dove si era aperto il menu, spaccando quanto digitato.
  function refreshPasteContextLive() {
    const ctx = deps.getPasteContext();
    if (!ctx) return;
    const { kind, el } = ctx;
    if (!el || !el.isConnected) return;
    if (kind === 'input') {
      // selectionStart/End di input/textarea persistono anche dopo il blur:
      // riflettono l'ultima posizione scelta dall'utente nel campo.
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (start != null && end != null) { ctx.start = start; ctx.end = end; }
    } else if (kind === 'ce') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        // Solo se la selezione viva è ancora dentro il nostro campo: se il
        // focus è finito altrove, teniamo il range catturato come fallback.
        if (el.contains(r.startContainer)) ctx.range = r.cloneRange();
      }
    }
  }

  // Dove andrà la frase dettata (#1369): i segni del campo e il testo prima del cursore. Il main li riprende dal sito
  // giusto e li toglie dove Filo chiede prima; in un campo password la frase non si ripulisce.
  function campoDellaDettatura() {
    refreshPasteContextLive();
    const ctx = deps.getPasteContext();
    const el = ctx && ctx.el;
    if (!el || !el.isConnected || (ctx.kind !== 'input' && ctx.kind !== 'ce')) return null;
    if (el.tagName === 'INPUT' && String(el.type).toLowerCase() === 'password') return null;
    const attr = (n) => el.getAttribute(n) || '';
    const etichetta = attr('aria-label') || (el.labels && el.labels[0] ? el.labels[0].textContent : '') || attr('title');
    let prima = '';
    try {
      if (ctx.kind === 'input') prima = String(el.value || '').slice(0, ctx.start ?? 0);
      else if (ctx.range) {
        const r = document.createRange();
        r.selectNodeContents(el);
        r.setEnd(ctx.range.startContainer, ctx.range.startOffset);
        prima = r.toString();
      }
    } catch (_) { prima = ''; }
    const R = global.SN_RICERCA_CAMPO;
    let ricerca = false;
    try { ricerca = !!R && R.eRicerca(R.trattiDi(el)); } catch (_) {}
    return {
      campo: {
        type: el.tagName === 'INPUT' ? String(el.type || 'text') : '',
        ricerca,
        name: attr('name'), id: el.id || '',
        placeholder: attr('placeholder') || attr('aria-placeholder') || attr('data-placeholder'),
        etichetta: String(etichetta || '').trim(), titolo: document.title || '',
        multiriga: el.tagName === 'TEXTAREA' || ctx.kind === 'ce',
      },
      prima: prima.slice(-2000),
    };
  }

  // La dettatura arriva molto dopo il click: vedi refreshPasteContextLive.
  function insertDictatedText(text) {
    refreshPasteContextLive();
    deps.restorePasteContext();
    insertTextAtSelection(text);
  }

  // Ctrl+V in una casella che aspetta un indirizzo: di una selezione con un collegamento solo resta il suo indirizzo,
  // come con «Incolla». Negli altri campi l'incolla del browser prende già la forma giusta.
  window.addEventListener('paste', (e) => {
    if (!e.isTrusted || e.defaultPrevented) return;
    const el = e.composedPath()[0];
    // Spento Filo su questo sito, le forme non si caricano: vale l'incolla del browser.
    const F = forme();
    if (!F || !el || el.disabled || el.readOnly || F.campoDi(el) !== F.CAMPO.INDIRIZZO) return;
    const dt = e.clipboardData;
    const d = F.leggi({ testo: dt?.getData('text/plain') || '', html: dt?.getData('text/html') || '' });
    const { testo } = F.daIncollare(F.CAMPO.INDIRIZZO, d);
    if (!testo || testo === d.testo.trim()) return;
    e.preventDefault();
    comando('insertText', testo);
  });

  function buildPasteItem({ items = [], forme = [] } = {}) {
    return {
      type: 'paste',
      azione: 'paste-clipboard',
      label: I18n.t('menu_paste'),
      shortcut: Tasti.etichetta('Ctrl+V'),
      campo: campo(),
      forme,
      history: items,
      onClick: () => pasteFromClipboard(),
      onForma: (forma) => pasteFromClipboard(null, forma),
      onPickHistory: (entry) => pasteHistoryEntry(entry),
      onRemoveHistory: (entry) => { chrome.runtime.sendMessage({ type: MSG.REMOVE_CLIPBOARD_ENTRY, entry }).catch(() => {}); },
      onRestoreHistory: (entry, posto) => { chrome.runtime.sendMessage({ type: MSG.PUT_BACK_CLIPBOARD_ENTRY, entry, posto }).catch(() => {}); },
      onClearHistory: () => { chrome.runtime.sendMessage({ type: MSG.CLEAR_CLIPBOARD_HISTORY }).catch(() => {}); },
    };
  }

  // La cronologia e le forme le chiede solo il menu dello strato dei riquadri, che si disegna da sé: quello di una pagina
  // le riceve nello strato del menu dal main, e alla pagina non arrivano (#1056).
  async function getClipboardHistory() {
    if (global.SN_FILO_UI?.nelloStrato !== true) return { items: [], forme: [] };
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.GET_CLIPBOARD_HISTORY, campo: campo() });
      return { items: r?.items || [], forme: r?.forme || [] };
    } catch (_) { return { items: [], forme: [] }; }
  }

  function init(d) { deps = { ...deps, ...d }; }

  global.SN_INCOLLA = {
    init, pasteFromClipboard, pasteHistoryEntry, insertTextAtSelection, insertDictatedText, campoDellaDettatura, buildPasteItem, getClipboardHistory,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
