// Azioni del content script: clipboard (copia/taglia/incolla + cronologia),
// screenshot (pieno e ritaglio), trascrizione OCR, salva/condividi/cerca,
// color picker, QR code e spiegazioni inline (testo/immagine/link; l'euristica
// dei link sospetti sta in src/shared/linkSospetto.js).
//
// Estratto da content.js — viene caricato prima di lui dai preload. content.js
// chiama init() passando le dipendenze che restano sue: il pasteContext
// (catturato all'apertura del menu), isBlocked (settings correnti) e l'ultimo
// evento mouse (per ancorare i popup).

(function (global) {
  'use strict';

  const { ACTIONS, spiegazioneDaMostrare } = global.SN_CONST;
  const { MSG } = global.SN_MSG;
  const I18n = global.SN_I18N;
  const Popup = global.SN_POPUP;
  const Extract = global.SN_EXTRACT;
  // Il nome di una scorciatoia si chiede qui, mai scritto a mano: regola in CLAUDE.md § Mac.
  const Tasti = global.SN_TASTI;
  const LinkSospetto = global.SN_LINK_SOSPETTO;
  // I pezzi che questo file mette nel documento del sito vanno avanti solo per un tasto o un clic dell'utente: lo script
  // della pagina li raggiunge e ci fabbrica sopra eventi (#592.16). Chiudere resta aperto a tutti.
  const gestoVero = (e) => !!global.SN_FILO_UI?.gestoVero(e);

  let deps = {
    getPasteContext: () => null,
    restorePasteContext: () => false,
    isBlocked: () => false,
    getLastMouseEvent: () => ({ clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 }),
  };

  // Gli appunti li scrive prima il main (anche in cronologia): la pagina può non avere il fuoco, come col visore PDF
  // o dopo un clic nella barra laterale (#1343). Se il main dice no, ci prova la pagina.
  // `html`: la stessa selezione con la sua formattazione, come la mette il Copia del sistema.
  async function scriviNegliAppunti(text, html = '') {
    const conHtml = typeof html === 'string' && html ? { html } : {};
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.COPY_TEXT_TO_CLIPBOARD, text, ...conHtml });
      if (r && r.ok) return true;
    } catch (_) {}
    try {
      if (conHtml.html && typeof ClipboardItem === 'function') {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([conHtml.html], { type: 'text/html' }),
        })]);
      } else await navigator.clipboard.writeText(text);
    } catch (_) { return false; }
    pushClipboardEntry({ type: 'text', text });
    return true;
  }

  // Una copia del menu non è mai muta: anche quando né il main né la pagina riescono a scrivere gli appunti (#589.9).
  async function copyToClipboard(text, html = '') {
    if (await scriviNegliAppunti(text, html)) { Popup.showToast(I18n.t('toast_copied')); return true; }
    Popup.toastErrore('appunti_non_scritti');
    return false;
  }

  // La selezione della pagina (testo o campo con la formattazione) in HTML, coi contenitori che le danno lo stile
  // (un grassetto selezionato da dentro è ancora grassetto), come il Copia del sistema (#1434.2). '' in una casella.
  const IN_LINEA = /^(B|STRONG|I|EM|U|S|STRIKE|DEL|INS|MARK|CODE|SUB|SUP|SMALL|BIG|FONT|SPAN|A|Q|CITE|KBD|ABBR)$/;
  function htmlDellaSelezione() {
    try {
      const el = document.activeElement;
      if (el?.matches?.('input, textarea')) return '';
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return '';
      const range = sel.getRangeAt(0);
      let frammento = range.cloneContents();
      let nodo = range.commonAncestorContainer;
      if (nodo && nodo.nodeType !== 1) nodo = nodo.parentElement;
      for (let i = 0; nodo && nodo !== document.body && i < 32 && IN_LINEA.test(nodo.tagName); nodo = nodo.parentElement, i++) {
        const guscio = nodo.cloneNode(false);
        guscio.appendChild(frammento);
        frammento = guscio;
      }
      const box = document.createElement('div');
      box.appendChild(frammento);
      // Gli indirizzi relativi incollati altrove non porterebbero da nessuna parte.
      for (const a of box.querySelectorAll('[href]')) { try { a.setAttribute('href', new URL(a.getAttribute('href'), document.baseURI).href); } catch (_) {} }
      for (const a of box.querySelectorAll('[src]')) { try { a.setAttribute('src', new URL(a.getAttribute('src'), document.baseURI).href); } catch (_) {} }
      return box.innerHTML;
    } catch (_) { return ''; }
  }

  // Il testo di una selezione come lo mette negli appunti il Copia del sistema: a capo compresi, senza gli spazi che una
  // riga si porta dietro prima dell'a capo.
  function testoCopiato(grezzo) {
    return String(grezzo || '').replace(/[ \t]+\n/g, '\n').trim();
  }

  // Copia del tasto destro sulla selezione: se la selezione è ancora quella del menu, lo stesso testo di Ctrl+C (il
  // menu la conosce su una riga) e la formattazione.
  function copySelection(text) {
    const grezzo = window.getSelection()?.toString() || '';
    // Il confronto senza spazi: il testo del menu perde gli a capo dei <br> (le parole ai due lati restano attaccate).
    const lettere = (s) => String(s || '').replace(/\s+/g, '');
    const stessa = !!grezzo.trim() && lettere(grezzo) === lettere(text);
    return copyToClipboard(stessa ? testoCopiato(grezzo) : text, stessa ? htmlDellaSelezione() : '');
  }

  // Negli appunti deve finire un indirizzo apribile: un javascript:, un data: o un
  // blob: copiato da «Copia URL» non aprirebbe niente da nessuna parte (#437).
  function isAddress(url) {
    const raw = String(url || '').trim();
    // Senza il modulo condiviso non si rifiuta niente: meglio permissivi che bloccare tutto.
    if (!global.SN_URL_NAV) return !!raw;
    return global.SN_URL_NAV.isShareableAddress(raw);
  }

  // L'indirizzo della pagina per chi lo condivide o lo salva: sulla pagina «sito non raggiungibile» è il sito che si
  // voleva aprire, non l'indirizzo interno dell'errore (#1343).
  function indirizzoDellaPagina() {
    const qui = String(location.href || '');
    if (!qui.startsWith('filo://error/')) return qui;
    let voluto = '';
    try { voluto = new URL(qui).searchParams.get('url') || ''; } catch (_) { voluto = ''; }
    return /^https?:\/\//i.test(voluto) && isAddress(voluto) ? voluto : qui;
  }
  const paginaDErrore = () => indirizzoDellaPagina() !== String(location.href || '');

  const copiaIndirizzo = (url) => copyToClipboard(url);

  // Un'immagine scritta nella pagina (data:image/…) non ha un indirizzo, ma la sua stringa la ricrea ovunque: si copia
  // intera e l'avviso dice cos'è e quanto è lunga (#456). Gli altri data: restano «non è un indirizzo».
  const IMMAGINE_SCRITTA = /^data:image\//i;
  async function copiaImmagineScritta(src) {
    if (!(await scriviNegliAppunti(src))) { Popup.toastErrore('appunti_non_scritti'); return false; }
    Popup.showToast(I18n.t('toast_copied_inline_image', src.length.toLocaleString('it-IT', { useGrouping: true })));
    return true;
  }

  function copyUrlToClipboard(url) {
    if (!isAddress(url)) {
      Popup.toastErrore('toast_not_an_address');
      return false;
    }
    copiaIndirizzo(String(url).trim());
    return true;
  }

  // «Copia URL immagine» e la sua variante in Condividi: un indirizzo vero si copia o condivide; un'immagine data: si copia.
  function copiaIndirizzoImmagine(src, { condividi = false } = {}) {
    const s = String(src || '').trim();
    if (IMMAGINE_SCRITTA.test(s)) { copiaImmagineScritta(s); return true; }
    if (condividi) { condividiIndirizzo(s); return isAddress(s); }
    return copyUrlToClipboard(s);
  }

  // Condividi (#3069.5): prendere l'indirizzo di qualcosa. Cosa fare lo decide il main (services/condividi.js), lo
  // stesso dell'avviso del sito; se non risponde o non ce la fa, la copia da qui, detta uguale.
  async function condividiIndirizzo(url) {
    if (!isAddress(url)) { Popup.toastErrore('toast_not_an_address'); return false; }
    const href = String(url).trim();
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.SHARE_ADDRESS, url: href });
      if (r && r.ok && r.esito !== 'fallito') {
        if (r.avviso) Popup.showToast(I18n.t(r.avviso));
        return true;
      }
    } catch (_) {}
    return copiaIndirizzo(href);
  }

  // Il testo esatto selezionato nel campo dove si scrive. Una casella per l'email o per un numero non espone
  // selectionStart: lì la selezione la dice il documento.
  function testoSelezionatoQui() {
    const el = document.activeElement;
    if (el?.matches?.('input, textarea') && el.selectionStart != null && el.selectionEnd != null) {
      return (el.value || '').slice(el.selectionStart, el.selectionEnd);
    }
    return window.getSelection()?.toString() || '';
  }

  function campoAttivo() {
    let el = document.activeElement;
    for (let i = 0; el?.shadowRoot?.activeElement && i < 8; i++) el = el.shadowRoot.activeElement;
    return el;
  }

  // Come il Taglia del sistema (#1434.2): il testo va negli appunti e lascia il campo con una cancellazione vera, che
  // Ctrl+Z annulla, in ogni tipo di casella. La selezione è quella catturata all'apertura del menu, o da Filo alla
  // richiesta. Un campo coperto (una password) non si taglia da nessuna strada (#1434.3). `{ ok, motivo }`.
  async function cutSelection() {
    deps.restorePasteContext();
    if (Extract?.segretezza?.(null, campoAttivo())?.coperto) return { ok: false, motivo: 'coperto' };
    const text = testoSelezionatoQui();
    if (!text) return { ok: false, motivo: 'vuoto' };
    if (!(await scriviNegliAppunti(text, htmlDellaSelezione()))) { Popup.toastErrore('toast_cut_failed'); return { ok: false, motivo: 'appunti' }; }
    deps.restorePasteContext();
    let tolto = false;
    try { tolto = document.execCommand('delete'); } catch (_) { tolto = false; }
    const el = document.activeElement;
    if (tolto || !el?.matches?.('input, textarea') || el.selectionStart == null) return { ok: true };
    // Un campo che execCommand non tocca: si toglie a mano, senza annullo, piuttosto che lasciare il testo due volte.
    const start = el.selectionStart;
    scriviNellaCasella(el, { start, end: el.selectionEnd }, '', 'deleteByCut');
    try { el.setSelectionRange(start, start); } catch (_) {}
    return { ok: true };
  }

  // Una richiesta a Filo agisce su quello che è selezionato adesso: il campo dell'ultimo tasto destro resta in memoria
  // anche a menu chiuso, e tagliare o modificare lì toglierebbe il testo da un altro campo (#1434.3).
  function prendiLaSelezioneDiAdesso() {
    deps.prendiLaSelezioneDiAdesso?.(campoAttivo());
  }

  // Il testo che Filo mette nella casella di un sito lo deve contare anche il sito: la regola sta nel correttore (#2052).
  function scriviNellaCasella(el, range, testo, tipo) {
    return !!global.SN_SPELLCHECK?.scriviNellaCasella?.(el, range, testo, { tipo });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  // Senza fetch: la CSP di un sito può chiudere anche i data:.
  function blobDaDataUrl(dataUrl) {
    try {
      const m = /^data:([^;,]+);base64,(.*)$/.exec(String(dataUrl || ''));
      if (!m) return null;
      const bin = atob(m[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: m[1] });
    } catch (_) { return null; }
  }

  // Descrizione provvisoria per un'immagine prima che arrivi quella generata
  // dall'AI (o il perché non arriverà: vedi imagePlaceholderLabel).
  async function describeImage(_blob) {
    return imagePlaceholderLabel();
  }

  // ------------------------------------------------------------
  // Incolla (da clipboard e da cronologia)
  // ------------------------------------------------------------
  // Ciò che scriviamo noi in un campo di un riquadro di Filo lo deve sentire anche il riquadro, che ai finti è chiuso.
  const nostro = (ev) => (global.SN_FILO_UI?.nostro ? global.SN_FILO_UI.nostro(ev) : ev);

  // Incolla dagli appunti, prima l'immagine poi il testo. Li legge il main, e la pagina non riceve nessun permesso (#586).
  // `letti`: quelli che il main ha letto dopo il clic su «Incolla» nello strato del menu (#1054). Senza, li chiede solo
  // il menu dello strato dei riquadri (l'Aiuto): al content script di una pagina il main dice no (#1056).
  async function pasteFromClipboard(letti = null) {
    deps.restorePasteContext();
    let appunti = null;
    if (letti && typeof letti === 'object') appunti = { ok: true, testo: letti.testo, immagine: letti.immagine };
    else try { appunti = await chrome.runtime.sendMessage({ type: MSG.APPUNTI_DI_FILO }); } catch (_) { appunti = null; }
    if (!appunti || !appunti.ok) { Popup.toastErrore('toast_paste_failed'); return; }
    const text = typeof appunti.testo === 'string' ? appunti.testo : '';
    let blob = null;
    if (appunti.immagine) blob = blobDaDataUrl(appunti.immagine);
    if (blob) {
      const dataUrl = appunti.immagine;
      deps.restorePasteContext();
      const ctx = deps.getPasteContext();
      const targetKind = ctx?.kind;
      // Una casella del blocco sigillato (#471) prende il testo, come una fuori; un campo ricco l'immagine.
      if (targetKind === 'input' || (targetKind === 'sigillato' && !sigillatoRicco(ctx))) {
        // input/textarea non supportano immagini: prova a delegare ad
        // un handler custom (es. il modal feedback) via evento bubbling.
        if (targetKind === 'input') {
          const pasteEvt = nostro(new CustomEvent('filo:paste-image', {
            bubbles: true, cancelable: true, detail: { blob },
          }));
          if (ctx.el && ctx.el.dispatchEvent(pasteEvt) === false) return;
        }
        if (text) {
          insertTextAtSelection(text);
          pushClipboardEntry({ type: 'text', text }, 'paste');
        } else {
          Popup.toastErrore('toast_cannot_paste_image');
        }
        return;
      }
      if (targetKind !== 'ce' && targetKind !== 'sigillato') {
        // Nessun target editabile valido per un'immagine.
        Popup.toastErrore('toast_cannot_paste_image');
        return;
      }
      if (!insertImageInEditable(blob, dataUrl)) {
        Popup.toastErrore('toast_paste_failed');
        return;
      }
      const description = await describeImage(blob);
      pushClipboardEntry({ type: 'image', dataUrl, description }, 'paste');
      Popup.showToast(I18n.t('toast_pasted_image'));
      return;
    }
    if (!text) return;
    deps.restorePasteContext();
    insertTextAtSelection(text);
    pushClipboardEntry({ type: 'text', text }, 'paste');
  }

  // `giaInCima`: scelta nello strato, il main l'ha già riportata in cima (#1054).
  async function pasteHistoryEntry(entry, { giaInCima = false } = {}) {
    if (!entry) return;
    // Riporta in cima alla cronologia: il background fa dedup e promuove.
    // Non passiamo per pushClipboardEntry() per evitare di ri-richiedere
    // all'AI la descrizione di un'immagine già descritta.
    if (!giaInCima) chrome.runtime.sendMessage({ type: MSG.PUSH_CLIPBOARD_ENTRY, entry }).catch(() => {});
    deps.restorePasteContext();
    const ctx = deps.getPasteContext();
    if (entry.type === 'image') {
      // Le immagini in cronologia sono offline (dataUrl in storage): niente provider.
      let blob = null;
      try { blob = await (await fetch(entry.dataUrl)).blob(); } catch (_) {}

      // input e textarea non accettano <img>: si delega con l'evento 'filo:paste-image' a chi
      // ha un handler dedicato, o l'incolla dalla cronologia fallisce su ogni immagine.
      if (ctx?.kind === 'input' && blob) {
        const pasteEvt = nostro(new CustomEvent('filo:paste-image', {
          bubbles: true, cancelable: true, detail: { blob },
        }));
        if (ctx.el.dispatchEvent(pasteEvt) === false) {
          Popup.showToast(I18n.t('toast_pasted_image'));
          return;
        }
        Popup.toastErrore('toast_cannot_paste_image');
        return;
      }
      if (ctx?.kind !== 'ce' && !sigillatoRicco(ctx)) {
        Popup.toastErrore('toast_cannot_paste_image');
        return;
      }
      const ok = insertImageInEditable(blob, entry.dataUrl, descriptionToFilename(entry.description));
      if (ok) Popup.showToast(I18n.t('toast_pasted_image'));
      else Popup.toastErrore('toast_paste_failed');
      return;
    }
    insertTextAtSelection(entry.text || '');
  }

  // Il campo del blocco sigillato (#471) prende un'immagine? Lo dice il browser dove sta il cursore, finché il fuoco è lì.
  function sigillatoRicco(ctx) {
    if (!ctx || ctx.kind !== 'sigillato' || !ctx.el || document.activeElement !== ctx.el) return false;
    try { return document.queryCommandEnabled('insertImage'); } catch (_) { return false; }
  }

  // Tre strategie: evento paste sintetico (gli editor moderni hanno un handler paste e
  // ignorano il resto), poi execCommand insertImage, infine inserimento via Range.
  // Nel blocco sigillato dentro non si entra: resta insertImage dove sta il cursore.
  function insertImageInEditable(blob, dataUrl, fileName) {
    const ctx = deps.getPasteContext();
    if (sigillatoRicco(ctx)) {
      try { return document.execCommand('insertImage', false, dataUrl); } catch (_) { return false; }
    }
    if (!ctx || ctx.kind !== 'ce') return false;
    const el = ctx.el;
    if (!el || !el.isConnected) return false;
    el.focus();
    const sel = window.getSelection();
    if (ctx.range) {
      try {
        sel.removeAllRanges();
        sel.addRange(ctx.range);
      } catch (_) {}
    }

    if (blob) {
      try {
        const dt = new DataTransfer();
        const file = new File([blob], fileName || 'image.png', { type: blob.type || 'image/png' });
        dt.items.add(file);
        const evt = new ClipboardEvent('paste', {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        });
        const notCancelled = el.dispatchEvent(evt);
        if (!notCancelled) return true;
      } catch (_) {}
    }

    try {
      if (document.execCommand('insertImage', false, dataUrl)) return true;
    } catch (_) {}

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
    // Incolla e dettatura li ha chiesti l'utente a Filo, fuori dalla pagina: il correttore li tratta come scritti a mano.
    try { global.SN_GESTO?.segna([global.SN_GESTO.CHIUDE], { el, x: null, y: null, tasto: '' }); } catch (_) {}
    try { global.SN_SPELLCHECK?.scriveFilo?.(el, text); } catch (_) {}
    if (kind === 'input') {
      const start = ctx.start ?? el.value.length;
      const end = ctx.end ?? el.value.length;
      // Un incolla vero: chi ascolta il campo lo distingue da quello che l'utente scrive (#592.2).
      scriviNellaCasella(el, { start, end }, text, 'insertFromPaste');
      const caret = start + text.length;
      try { el.setSelectionRange(caret, caret); } catch (_) {}
      ctx.start = caret;
      ctx.end = caret;
    } else if (kind === 'sigillato') {
      // Il campo di un blocco sigillato (#471) non si raggiunge: si scrive dove sta il fuoco, come la correzione di #438.
      if (document.activeElement !== el) { Popup.toastErrore('toast_paste_failed'); return; }
      try { document.execCommand('insertText', false, text); } catch (_) {}
    } else if (kind === 'ce') {
      el.focus();
      // La selezione va ripristinata PRIMA di inserire: il click sul bottone sposta il fuoco,
      // e sugli editor moderni execCommand inseriva a fine testo invece che al caret.
      const sel = window.getSelection();
      if (ctx.range && el.contains(ctx.range.startContainer)) {
        try {
          sel.removeAllRanges();
          sel.addRange(ctx.range);
        } catch (_) {}
      }
      // Gli editor controllati tengono la loro selezione anche dopo il blur e inseriscono nel
      // punto giusto; execCommand lì finiva in coda.
      let handled = false;
      try {
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        const evt = new ClipboardEvent('paste', {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        });
        handled = !el.dispatchEvent(evt);
      } catch (_) {}
      if (!handled) {
        try { document.execCommand('insertText', false, text); } catch (_) {}
      }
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

  function buildPasteItem(clipboardHistory) {
    return {
      type: 'paste',
      azione: 'paste-clipboard',
      label: I18n.t('menu_paste'),
      shortcut: Tasti.etichetta('Ctrl+V'),
      history: clipboardHistory,
      onClick: () => pasteFromClipboard(),
      onPickHistory: (entry) => pasteHistoryEntry(entry),
      onRemoveHistory: (entry) => removeClipboardEntry(entry),
      onClearHistory: () => clearClipboardHistory(),
    };
  }

  function removeClipboardEntry(entry) {
    chrome.runtime.sendMessage({ type: MSG.REMOVE_CLIPBOARD_ENTRY, entry }).catch(() => {});
  }

  function clearClipboardHistory() {
    chrome.runtime.sendMessage({ type: MSG.CLEAR_CLIPBOARD_HISTORY }).catch(() => {});
  }

  // La cronologia la chiede solo il menu dello strato dei riquadri, che si disegna da sé: quello di una pagina la riceve
  // nello strato del menu dal main, e alla pagina non arriva (#1056).
  async function getClipboardHistory() {
    if (global.SN_FILO_UI?.nelloStrato !== true) return [];
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.GET_CLIPBOARD_HISTORY });
      return r?.items || [];
    } catch (_) { return []; }
  }

  // `via: 'paste'` dice a chi tiene la cronologia che la voce viene da un
  // incolla, non da una copia scelta: una voce appena tolta non rientra così.
  function pushClipboardEntry(entry, via) {
    const spinta = chrome.runtime.sendMessage({ type: MSG.PUSH_CLIPBOARD_ENTRY, entry, via }).catch(() => null);
    // Un'immagine che l'utente ha tolto dalla cronologia non torna a un modello per farsi descrivere.
    if (entry?.type === 'image' && entry.dataUrl) {
      spinta.then((r) => { if (r?.tenuta !== false) requestImageDescription(entry.dataUrl).catch(() => {}); });
    }
  }

  // L'avviso «manca il modello» si dà una volta per pagina: la descrizione parte a ogni
  // immagine e ripetere il toast sarebbe rumore.
  // La frase dice dove si sceglie il modello: l'avviso porta il tasto per andarci (#663, #1344.1).
  const modelConfigWarned = new Set();
  function warnModelConfigOnce(message, res) {
    if (!message || modelConfigWarned.has(message)) return;
    modelConfigWarned.add(message);
    try { Popup.showToast(message, { duration: 7000, rimedio: res || null }); } catch (_) {}
  }

  // «Descrizione…» solo finché può davvero arrivare: un'attesa che non finirà mai è una
  // bugia, meglio dire che manca il modello.
  let imageDescNoModel = false;
  // L'ultima immagine che non avrà descrizione, e perché: il livello di privacy della pagina o descrizione spenta (#1589, #1274).
  let ultimaSenza = { dataUrl: null, etichetta: '' };
  const senzaDescrizione = (res) => {
    if (!res) return '';
    if (res.code === 'DESCRIZIONE_SPENTA') return 'clipboard_image_senza_descrizione';
    if (res.code !== 'CHIEDI_PRIMA') return '';
    // Ferma da «Chiedi sempre» o dall'incognito la pagina non è delicata: è il livello a dire di aspettare.
    return res.motivo === 'sempre' || res.motivo === 'incognito' || res.motivo === 'leggera' ? 'clipboard_image_senza_descrizione' : 'clipboard_image_delicata';
  };
  function imagePlaceholderLabel(dataUrl) {
    if (dataUrl && dataUrl === ultimaSenza.dataUrl) return I18n.t(ultimaSenza.etichetta);
    return I18n.t(imageDescNoModel ? 'clipboard_image_no_model' : 'clipboard_image_pending');
  }

  // `originale`: la foto che l'utente tiene, quando al modello va una copia coperta.
  async function requestImageDescription(dataUrl, originale = null) {
    // NIENTE modello di ripiego scritto qui: gli unici modelli ammessi sono
    // quelli configurati per questa funzione (il ripiego VOLUTO fra i modelli
    // della catena vive nel main, dentro la catena). Se la funzione non ha un
    // modello — o cita una scorciatoia che non esiste — la descrizione non si
    // fa e l'utente lo viene a sapere, invece di riceverla da un modello che
    // nessuno ha mai scelto.
    let res;
    try {
      res = await chrome.runtime.sendMessage({
        type: MSG.AI_REQUEST,
        action: ACTIONS.DESCRIBE_IMAGE,
        payload: { dataUrl, automatica: true, ...(originale && originale !== dataUrl ? { originale } : {}) },
        // Diventa il nome del file: una descrizione fermata dal tetto torna come «non descritta», mai a metà (#1302).
        intera: true,
      });
    } catch (e) {
      res = { ok: false, error: e.message || String(e) };
    }
    // Nata dove Filo chiede prima, o con la descrizione spenta, l'immagine non va al modello: lo screenshot prende data e ora.
    const senza = senzaDescrizione(res);
    if (senza) {
      ultimaSenza = { dataUrl, etichetta: senza };
      chrome.runtime.sendMessage({
        type: MSG.UPDATE_CLIPBOARD_DESCRIPTION,
        dataUrl,
        description: I18n.t(senza),
      }).catch(() => {});
      return null;
    }
    // La descrizione si chiede una volta sola: una richiesta andata male lascerebbe la voce in cronologia su
    // «Descrizione…» per sempre (crediti finiti, rete, risposta vuota: #1344.1). Le si dice la verità.
    const nonArrivera = (chiave) => {
      chrome.runtime.sendMessage({
        type: MSG.UPDATE_CLIPBOARD_DESCRIPTION,
        dataUrl,
        description: I18n.t(chiave),
      }).catch(() => {});
    };
    if (!res?.ok) {
      // Un modello che nessun host ammesso serve (#828) è un modello che manca: la descrizione non arriverà.
      if ((res?.code === 'NO_MODEL_FOR_ACTION' || res?.code === 'NO_ALLOWED_HOST') && res.error) {
        imageDescNoModel = true;
        if (!modelConfigWarned.has(res.error)) Popup.conta({ misura: 'errore-modello', code: String(res.code || ''), status: 0 });
        warnModelConfigOnce(res.error, res);
        nonArrivera('clipboard_image_no_model');
      } else {
        nonArrivera('clipboard_image_non_descritta');
      }
      console.warn('[SN] descrizione immagine non eseguita:', res?.error || 'errore sconosciuto');
      return null;
    }
    imageDescNoModel = false;
    if (!res.text || !res.text.replace(/\s+/g, ' ').trim()) {
      console.warn('[SN] descrizione immagine: risposta vuota');
      nonArrivera('clipboard_image_non_descritta');
      return null;
    }
    const description = res.text.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!description) return null;
    chrome.runtime.sendMessage({
      type: MSG.UPDATE_CLIPBOARD_DESCRIPTION,
      dataUrl,
      description,
    }).catch(() => {});
    return description;
  }

  function descriptionToFilename(description, ext = 'png') {
    if (!description) return null;
    let name = description
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    if (!name) return null;
    return `${name}.${ext}`;
  }

  // Il riquadro si stacca dalla PAROLA, non dal punto: ancorato al solo punto di partenza
  // copriva la metà bassa delle lettere. Senza selezione misurabile resta il puntatore.
  function ancoraSelezione(anchorEvent) {
    const x = Number.isFinite(anchorEvent?.clientX) ? anchorEvent.clientX : 0;
    const y = Number.isFinite(anchorEvent?.clientY) ? anchorEvent.clientY : 0;
    const ancora = { x, y, top: y, bottom: y };
    try {
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0).getBoundingClientRect();
        if (r.width || r.height) { ancora.top = r.top; ancora.bottom = r.bottom; }
      }
    } catch (_) {}
    return ancora;
  }

  function triggerExplainOrTranslate(action, selInfo, anchorEvent) {
    if (!selInfo) {
      Popup.toastErrore('err_no_selection');
      return;
    }
    if (selInfo.segreto) {
      Popup.showToast(I18n.t('err_secret_selection'));
      return;
    }
    // #2259 — la spiegazione estesa è la chat della home accanto alla pagina, con la selezione come riferimento: da lì
    // si continua a chiedere e Filo fa tutto quello che fa nella home. Dove il main dice di no resta il riquadro.
    if (action === ACTIONS.EXPLAIN_DEEP) {
      const frase = String(selInfo.sentence || '').trim();
      const testo = frase && frase !== String(selInfo.selection).trim() ? `${selInfo.selection}\n\nNella frase: ${frase}` : selInfo.selection;
      let host = '';
      try { host = /^https?:$/.test(location.protocol) ? location.hostname : ''; } catch (_) {}
      const riferimento = { titolo: host ? `Selezione da ${host}` : 'Selezione', testo };
      Promise.resolve(chrome.runtime.sendMessage({ type: MSG.CHAT_ACCANTO, op: 'apri', riferimento, spiega: true })).catch(() => null)
        .then((r) => { if (!(r && r.ok)) apriRiquadro(action, selInfo, anchorEvent); });
      return;
    }
    apriRiquadro(action, selInfo, anchorEvent);
  }

  function apriRiquadro(action, selInfo, anchorEvent) {
    let title;
    if (action === ACTIONS.EXPLAIN) title = I18n.t('popup_explain_title');
    else if (action === ACTIONS.EXPLAIN_DEEP) title = I18n.t('popup_explain_deep_title');
    else title = I18n.t('popup_translate_title');

    Popup.openStreaming({
      action,
      payload: {
        selection: selInfo.selection,
        sentence: selInfo.sentence,
      },
      anchor: ancoraSelezione(anchorEvent),
      title,
    });
  }

  function triggerExplainDeep(selInfo, anchorEvent) {
    triggerExplainOrTranslate(ACTIONS.EXPLAIN_DEEP, selInfo, anchorEvent);
  }

  // Sezione inline: avvia subito una richiesta EXPLAIN e mostra il risultato nel menu.
  // La sezione si nasconde solo se il modello rinuncia E non ha lasciato altro
  // (una conversione accanto alla rinuncia resta: #724).
  // ------------------------------------------------------------
  // Prefetch "Spiega" su selezione di testo (riduce latenza del menu)
  // ------------------------------------------------------------
  // Quando l'utente seleziona del testo, lanciamo subito la richiesta EXPLAIN in
  // background. Quando poi apre il menu (clic destro), il risultato è in cache:
  // il box inline lo mostra istantaneamente invece di aspettare il provider.
  // - Debounce 400ms (selectionchange spara molto durante il drag).
  // - Dedup per chiave selezione (no re-fetch sulla stessa selezione).
  // - No prefetch se tab nascosto, dominio bloccato, incognito, selezione troppo corta o troppo lunga.
  // - Una sola entry attiva: la selezione cambia velocemente, non serve cache larga.
  // - Parte solo dietro un gesto vero che seleziona (#1070): una selezione fatta da uno script spenderebbe i crediti dell'utente.
  let prefetchedExplain = null; // { key, sentence, promise<{text}|{errore: risposta dell'IPC}> }
  let prefetchTimer = null;
  // Oltre, una spiegazione «in anticipo» non vale il costo: si calcola intera al tasto destro.
  const PREFETCH_MAX_CHARS = 2000;

  function explainKey(text) { return (text || '').trim().slice(0, 2000); }

  function schedulePrefetchExplain() {
    clearTimeout(prefetchTimer);
    prefetchTimer = setTimeout(prefetchExplainNow, 400);
  }

  function prefetchExplainNow() {
    if (deps.isBlocked()) return;
    // Spenta dalle Preferenze, o per far durare i crediti (#818): la spiegazione parte al tasto destro.
    if (deps.spiegaAnticipata && !deps.spiegaAnticipata()) return;
    // In incognito la spiegazione parte solo dal tasto destro (#591, #1004).
    if (!deps.isIncognito || deps.isIncognito()) return;
    if (document.hidden) return;
    const Gesto = global.SN_GESTO;
    if (!Gesto || !Gesto.recente(Gesto.SELEZIONA)) return;
    const sel = Extract.getSelectionWithSentence();
    if (!sel || sel.segreto) return;
    if (sel.selection.length > PREFETCH_MAX_CHARS) return;
    const key = explainKey(sel.selection);
    if (key.length < 3) return;
    // Stessa selezione di prima: l'entry esistente sta già lavorando (o ha il risultato).
    if (prefetchedExplain && prefetchedExplain.key === key) return;
    // Solo il gesto che ha fatto o toccato questa selezione: un clic su un pulsante non paga il testo che la pagina
    // seleziona altrove (#1070).
    if (!Gesto.prendi('spiega', Gesto.SELEZIONA, Gesto.sullaSelezione)) return;
    prefetchedExplain = startExplainRequest(sel);
    prefetchedExplain.anticipata = true;
  }

  // `suRichiesta`: l'ha chiesta l'utente col tasto destro, e il tetto del main sulle automatiche non la ferma.
  // `anticipata`: parte da sola all'apertura del menu, e i livelli di privacy decidono se aspetta il clic (#1589).
  function startExplainRequest(selInfo, { suRichiesta = false, anticipata = false } = {}) {
    const key = explainKey(selInfo.selection);
    const entry = { key, sentence: selInfo.sentence, fermata: false };
    entry.promise = chrome.runtime.sendMessage({
      type: MSG.AI_REQUEST,
      action: ACTIONS.EXPLAIN,
      payload: { selection: selInfo.selection, sentence: selInfo.sentence },
      diceRipiego: true,
      conSeguito: true,
      // Preparata prima che la persona la chieda: l'uso lo conta l'apertura di Spiega, non questa chiamata (#969).
      ...(suRichiesta ? { suRichiesta: true } : { parteDiUnUso: true, anticipo: true }),
      ...(anticipata ? { anticipata: true } : {}),
    }).then(
      (res) => {
        // Per i contatori (#1465): l'anticipo era già qui quando la persona ha aperto Spiega, o ancora in volo.
        entry.arrivata = true;
        // Fermata dal tetto o dal livello di privacy della pagina (#1274, #1589): al clic si chiede davvero.
        if (res && (res.code === 'TROPPE_AUTOMATICHE' || res.code === 'CHIEDI_PRIMA')) entry.fermata = true;
        if (res && res.code === 'CHIEDI_PRIMA') {
          // Il livello di privacy nella famiglia degli anticipi (#1586): la spiegazione che la pagina non lascia preparare.
          if (!anticipata) {
            entry.perPrivacy = true;
            contaRiquadro('anticipo_privacy', { funzione: 'spiega', esito: 'saltato' });
          }
          return { chiedi: res.motivo || 'sempre' };
        }
        // L'errore resta la risposta intera: chi lo mostra ci legge anche dove si rimedia (#663).
        // Fermata dal tetto (#1302): la nota la dice, e già vista non torna al tasto destro dopo.
        if (res?.ok && global.SN_CHAT_ERRORS?.troncata?.(res.finishReason)) entry.tagliata = true;
        if (res?.ok && typeof res.text === 'string') return { text: res.text, keyFallback: res.keyFallback || null, finishReason: res.finishReason || null };
        // Fallita, non si riusa: la richiesta dopo riparte (#3444).
        entry.fallita = true;
        return { errore: res || {} };
      },
      (e) => { entry.arrivata = true; entry.fallita = true; return { errore: { message: e?.message } }; },
    );
    return entry;
  }

  function contaUso(action, attesaMs, anticipata = false) {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.CONTATORI_USO, action, attesaMs, anticipata })).catch(() => {}); } catch (_) {}
  }
  // I riquadri del tasto destro e del popup (#1465): nomi degli elenchi chiusi e numeri, mai il testo.
  const contaRiquadro = (cosa, campi) => Popup.conta({ misura: 'riquadro', cosa, ...campi });

  // Restituisce la Promise per la spiegazione di questa selezione.
  // Riusa il prefetch se è dello stesso testo; altrimenti parte ora.
  // Un anticipo fermato dal tetto delle automatiche non è la risposta: al tasto destro si chiede davvero.
  function getExplainPromise(selInfo, { anticipata = false } = {}) {
    const key = explainKey(selInfo.selection);
    // Com'era l'anticipo al gesto (#1465): contato alla prima apertura della selezione, una riapertura no.
    const anticipo = (stato) => contaRiquadro('anticipo_al_gesto', { funzione: 'spiega', stato });
    const chiedi = (stato = '') => {
      if (stato) anticipo(stato);
      // Con la spiegazione in anticipo spenta la chiede la persona: è il gesto che quella scelta le costa (#1461).
      if (deps.spiegaAnticipata && !deps.spiegaAnticipata()) Popup.conta({ misura: 'chiesto', action: ACTIONS.EXPLAIN });
      const entry = startExplainRequest(selInfo, { suRichiesta: true, anticipata });
      // Chiesta al tasto destro, è già aperta: interrotta, il tasto destro dopo la richiede.
      entry.aperta = true;
      prefetchedExplain = entry;
      return entry.promise;
    };
    const pre = prefetchedExplain;
    const stessa = !!pre && pre.key === key;
    const primaApertura = stessa && !!pre.anticipata && !pre.aperta;
    // Fermato da una pagina delicata, l'anticipo non è del tetto: è il gesto che il livello di privacy costa, e
    // «Chiedi» lo conta come quello dell'anticipo spento (#1586).
    const fermata = () => {
      if (!pre.perPrivacy) return 'fermato_tetto';
      contaRiquadro('anticipo_privacy', { funzione: 'spiega', esito: 'chiesto' });
      Popup.conta({ misura: 'chiesto', action: ACTIONS.EXPLAIN });
      return '';
    };
    // Una spiegazione interrotta già mostrata si richiede: rimostrata, si leggerebbe la stessa metà (#1302).
    const giaVistaTagliata = stessa && pre.tagliata && pre.aperta;
    if (stessa) pre.aperta = true;
    if (stessa && !pre.fermata && !giaVistaTagliata) {
      const stato = !primaApertura ? '' : pre.sentence !== selInfo.sentence ? 'contesto_cambiato' : pre.arrivata ? 'pronto' : 'in_volo';
      return pre.promise.then((res) => {
        if (pre.fermata) return chiedi(primaApertura ? fermata() : '');
        if (stato) anticipo(stato);
        if (pre.fallita) return chiedi();
        // Preparata e aperta: per i crediti non è una chiamata sprecata (#818). Una fermata non è partita.
        const primaVolta = !!pre.anticipata && !pre.usata;
        if (primaVolta) {
          pre.usata = true;
          Promise.resolve(chrome.runtime.sendMessage({ type: MSG.SPIEGAZIONE_ANTICIPATA_USATA })).catch(() => {});
        }
        // Per i contatori un anticipo è aperto una volta sola, e solo se era pronto: riaperto o fallito non conta (#1461).
        return { ...res, giaChiesta: true, anticipata: primaVolta && !!res && !res.errore && !!res.text };
      });
    }
    return chiedi(primaApertura ? fermata() : stessa ? '' : 'assente');
  }

  // Il tasto del rimedio sotto una spiegazione del menu apre un'altra scheda: il menu non resta aperto sopra il sito.
  function chiudiMenu() {
    try { global.SN_MENU?.close?.(); } catch (_) {}
  }

  // Dove il livello di privacy chiede prima (#1589), al posto della risposta c'è il tasto che la chiede: un clic e parte.
  function chiediPrima(el, body, etichetta, motivo, parti, attesa = 'menu_explain_loading') {
    el.classList.remove('sn-menu-inline-loading');
    el.classList.add('sn-menu-inline-chiedi');
    body.textContent = '';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sn-menu-inline-chiedi-tasto';
    b.textContent = I18n.t(etichetta);
    b.title = I18n.t(motivo === 'campi' ? 'menu_chiedi_perche_campi' : motivo === 'leggera' ? 'menu_chiedi_perche_leggera'
      : motivo === 'errore' ? 'menu_chiedi_perche_errore' : 'menu_chiedi_perche');
    b.addEventListener('click', (e) => {
      // Il clic spende: uno finto del sito non la fa partire.
      const vero = global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted;
      if (!vero) return;
      e.stopPropagation();
      el.classList.remove('sn-menu-inline-chiedi', 'sn-menu-inline-error');
      el.classList.add('sn-menu-inline-loading');
      body.textContent = I18n.t(attesa);
      parti();
    });
    body.appendChild(b);
  }

  // Una sezione partita da sola che non arriva aspetta il clic, senza errore (#3444): l'errore lo vede solo chi l'ha
  // chiesta, col tasto per rifarla. `rifai` la richiede come chiesta dall'utente.
  function sezioneNonArrivata(el, body, res, { chiesta, etichetta, rifai, attesa = 'menu_explain_loading' }) {
    if (!chiesta) { chiediPrima(el, body, etichetta, 'errore', rifai, attesa); return; }
    el.classList.remove('sn-menu-inline-loading');
    el.classList.add('sn-menu-inline-error');
    Popup.scriviErrore(body, res || {}, {
      dopo: chiudiMenu,
      riprova: () => {
        el.classList.remove('sn-menu-inline-error');
        el.classList.add('sn-menu-inline-loading');
        body.textContent = I18n.t(attesa);
        rifai();
      },
    });
  }

  function buildInlineExplain(selInfo, opts = {}) {
    const withDeepArrow = !!opts.withDeepArrow;
    return {
      type: 'inline',
      subject: 'text',
      content: I18n.t('menu_explain_loading'),
      onMount: (el) => {
        el.classList.add('sn-menu-inline-loading', 'sn-menu-inline-explain');
        const body = document.createElement('div');
        body.className = 'sn-menu-inline-body';
        body.textContent = I18n.t('menu_explain_loading');
        el.textContent = '';
        el.appendChild(body);

        if (withDeepArrow) {
          const arrow = document.createElement('button');
          arrow.type = 'button';
          arrow.className = 'sn-menu-inline-arrow';
          arrow.title = `${I18n.t('menu_explain_deep')} (${Tasti.etichettaFilo(Tasti.scorciatoiaFilo('explain-selection'))})`;
          arrow.textContent = '▸';
          arrow.addEventListener('click', (e) => {
            e.stopPropagation();
            approfondita = true;
            contaRiquadro('riquadro_uso', { action: ACTIONS.EXPLAIN, uso: 'approfondisci' });
            // Approfondisci è Spiega della scorciatoia, dal box del tasto destro (#1468).
            Popup.conta({ misura: 'strada', id: 'explain-selection', via: 'tasto_destro_altro' });
            try { global.SN_MENU?.close?.(); } catch (_) {}
            triggerExplainDeep(selInfo, deps.getLastMouseEvent());
          });
          el.appendChild(arrow);
        }

        let cancelled = false;
        let arrivata = false;
        let approfondita = false;
        let staccaSpiegazioni = null;
        // «Spiegami di più» su una parola della spiegazione (#2388) è Approfondisci su quella parola, con la spiegazione
        // breve come frase: anche dallo strato, che la chiede per nome (menuNelloStrato.js).
        let contesto = '';
        const spiegaDiPiu = (termine) => {
          try { global.SN_MENU?.close?.(); } catch (_) {}
          triggerExplainDeep({ ...selInfo, selection: String(termine || ''), sentence: contesto }, deps.getLastMouseEvent());
        };
        el._filoSpiegaDiPiu = spiegaDiPiu;
        const apertaIl = Date.now();
        // `chiesta`: l'ha chiesta la persona col tasto, e solo allora un errore si vede (#3444).
        const chiedila = () => { arrivata = false; getExplainPromise(selInfo).then((r) => mostra(r, true)); };
        const mostra = (res, chiesta = false) => {
          arrivata = true;
          // Una risposta già chiesta prima (l'anticipo alla selezione) non passa dal conto delle chiamate: l'uso lo
          // conta chi la mostra, con l'attesa da quando la persona ha aperto Spiega (#969).
          if (res && res.giaChiesta) contaUso(ACTIONS.EXPLAIN, !cancelled && res.text ? Date.now() - apertaIl : null, res.anticipata);
          if (cancelled) return;
          if (res && res.chiedi) {
            chiediPrima(el, body, 'menu_chiedi_spiega', res.chiedi, chiedila);
            return;
          }
          // Il tetto finito nel ragionamento prima di una parola (#1302): la nota e «Continua» al posto della spiegazione.
          const nota = res && !res.errore && !String(res.text || '').trim()
            ? (global.SN_CHAT_ERRORS?.rispostaInterrotta?.(res.finishReason) || '') : '';
          if (!res || res.errore || (!res.text && !nota)) {
            sezioneNonArrivata(el, body, (res && res.errore) || {}, { chiesta, etichetta: 'menu_chiedi_spiega', rifai: chiedila });
            return;
          }
          el.classList.remove('sn-menu-inline-loading');
          const daMostrare = spiegazioneDaMostrare(Popup.resolveCalcMarkers(res.text || ''));
          if (!daMostrare && !nota) {
            const prev = el.previousElementSibling;
            if (prev && prev.classList.contains('sn-menu-sep')) prev.remove();
            el.remove();
            return;
          }
          body.innerHTML = daMostrare ? Popup.renderMarkdown(daMostrare) : '';
          contesto = daMostrare && global.SN_MARKDOWN?.testo ? global.SN_MARKDOWN.testo(daMostrare) : daMostrare;
          // Le parole spiegate del riquadro si aprono qui come in ogni risposta (#2388). Nello strato il corpo nasce in un
          // documento senza finestra, che lo strato ricopia e collega da sé (src/pages/menu/menu.js).
          if (body.ownerDocument && body.ownerDocument.defaultView && !staccaSpiegazioni) {
            staccaSpiegazioni = global.SN_SPIEGAZIONI?.attacca(body, { chiedi: (_testo, _parola, termine) => spiegaDiPiu(termine) }) || null;
          }
          Popup.notaRipiego(body, res.keyFallback);
          // «Continua» porta la spiegazione nel riquadro di Spiega, che chiede il resto (#1302); senza testo il riquadro
          // riparte dalla nota, perché un turno del modello vuoto alcuni host lo rifiutano.
          Popup.notaInterrotta(body, res.finishReason, () => {
            try { global.SN_MENU?.close?.(); } catch (_) {}
            Popup.openStreaming({
              action: ACTIONS.EXPLAIN,
              payload: { selection: selInfo.selection, sentence: selInfo.sentence },
              anchor: ancoraSelezione(deps.getLastMouseEvent()),
              title: I18n.t('popup_explain_title'),
              seguito: daMostrare || nota,
            });
          });
        };
        getExplainPromise(selInfo, { anticipata: true }).then(mostra);
        // Il menu chiuso prima della spiegazione (#1465); passare ad Approfondisci non è lasciarla lì.
        return () => {
          cancelled = true;
          if (staccaSpiegazioni) { try { staccaSpiegazioni(); } catch (_) {} staccaSpiegazioni = null; }
          if (!arrivata && !approfondita) contaRiquadro('riquadro_chiuso_prima', { action: ACTIONS.EXPLAIN, attesaMs: Date.now() - apertaIl });
        };
      },
    };
  }

  // Un collegamento è anche la zona di una mappa d'immagine e l'<a> di un disegno SVG, anche con l'xlink:href dei disegni
  // vecchi (#725.6, #725.7). Lì `href` è un oggetto, non l'indirizzo: chi vuole l'indirizzo lo chiede qui.
  const SELETTORE_COLLEGAMENTO = 'a[href], a[*|href], area[href]';
  const XLINK = 'http://www.w3.org/1999/xlink';
  function indirizzoDelLink(el) {
    if (!el) return '';
    let h;
    try { h = el.href; } catch (_) { return ''; }
    if (typeof h === 'string') return h;
    const scritto = String((h && h.animVal) || el.getAttribute?.('href') || el.getAttributeNS?.(XLINK, 'href') || '').trim();
    if (!scritto) return '';
    try { return new URL(scritto, el.baseURI || location.href).href; } catch (_) { return scritto; }
  }

  // Il nome con cui il collegamento si presenta: una zona di mappa non ha testo, solo il suo `alt`.
  function nomeDelLink(el) {
    if (!el) return '';
    const testo = el.tagName === 'AREA' ? '' : (el.textContent || '').trim();
    return testo || String(el.getAttribute?.('alt') || el.getAttribute?.('aria-label') || el.getAttribute?.('title') || '').trim();
  }

  // L'avviso sull'indirizzo lo calcola Filo, non il modello: si mostra SUBITO e
  // resta anche se la spiegazione non arriva mai (#725).
  // Il posto dell'avviso si tiene subito, l'esame lo fa il main (#1816): marchi e siti più visitati non stanno nella pagina.
  // Senza risposta resta l'esame che la pagina sa fare da sé (azioni, chiavi nell'indirizzo).
  function mostraAvvisoLink(el, url) {
    const posto = document.createElement('div');
    posto.hidden = true;
    el.appendChild(posto);
    return chrome.runtime.sendMessage({ type: MSG.LINK_ESAME, url }).catch(() => null).then((r) => {
      const esito = r && Array.isArray(r.codici) ? r : { ...LinkSospetto.esame(url), avviso: '' };
      riempiAvvisoLink(posto, esito);
      return esito;
    });
  }

  // Rosso solo per i casi sicuri, i dubbi in giallo (D17, #725.3). `prima`: l'avviso va sopra la spiegazione già scritta.
  function disegnaAvvisoLink(el, esito, prima = null) {
    const w = document.createElement('div');
    el.insertBefore(w, prima);
    riempiAvvisoLink(w, esito);
  }

  function riempiAvvisoLink(w, { codici, grave, avviso }) {
    const testo = (typeof avviso === 'string' && avviso) || LinkSospetto.avviso(codici);
    if (!testo) { w.remove(); return; }
    w.className = 'sn-menu-link-warn';
    w.dataset.tono = grave ? 'grave' : 'dubbio';
    w.textContent = testo;
    w.hidden = false;
  }

  // Quello che Filo dice di un'immagine viene da byte che il sito non può leggere (altro dominio,
  // cookie dell'utente): la ricerca nel testo del sito attraversa lo shadow chiuso, quindi glifi, non testo (#946).
  function testoChiuso(el, s) {
    el.textContent = '';
    global.SN_MENU.testoNascosto(el, el, s);
  }

  // Le etichette di origine di un'immagine già scaricata (#711): le legge il main
  // dai byte, sul computer e senza crediti. Il menu e l'Aiuto passano entrambi da qui.
  function leggiOrigine(dataUrl) {
    return chrome.runtime.sendMessage({ type: MSG.IMAGE_PROVENANCE, dataUrl });
  }

  // Il Referer che la pagina concede (<meta name="referrer">, l'attributo dell'elemento) vale anche per i byte che il
  // main scarica per lei; la politica dell'intestazione HTTP la vede il main da sé.
  function politicheReferrer(el) {
    const meta = Array.from(document.querySelectorAll('meta[name="referrer" i]'), (m) => m.getAttribute('content') || '');
    return [meta.join(','), String((el && el.referrerPolicy) || '')].filter(Boolean);
  }

  // I byte originali di un'immagine della pagina, come data URL. Quella di un'altra
  // origine (quasi sempre: le foto stanno su un CDN) lo script non la può leggere,
  // e la scarica il main (#946): senza, descrizione e origine tacevano sulla maggior parte dei siti.
  async function scaricaImmagine(src, el) {
    try {
      const r = await fetch(src);
      if (r.ok) return await blobToDataUrl(await r.blob());
    } catch (_) {}
    if (!/^https?:/i.test(String(src || ''))) throw new Error('immagine non leggibile');
    const res = await chrome.runtime.sendMessage({ type: MSG.IMAGE_BYTES, url: src, politiche: politicheReferrer(el) });
    if (!res || !res.ok || !res.dataUrl) throw new Error((res && res.error) || 'immagine non leggibile');
    return res.dataUrl;
  }

  // Sezione inline "Spiega immagine": stessa filosofia di buildInlineExplain ma con dataUrl.
  // `linkEl` è il collegamento che l'immagine apre: l'unica sezione del menu parla
  // dell'immagine, ma l'avviso sull'indirizzo non si perde (#725.1).
  // I byte si scaricano UNA volta: descrizione e controllo dell'origine partono da quelli.
  function buildInlineExplainImage(imgEl, linkEl) {
    return {
      type: 'inline',
      subject: 'image',
      content: I18n.t('menu_explain_loading'),
      onMount: (el) => {
        el.classList.add('sn-menu-inline-loading');
        el.textContent = '';
        const origine = document.createElement('div');
        origine.className = 'sn-menu-origine';
        origine.hidden = true;
        el.appendChild(origine);
        const indirizzo = indirizzoDelLink(linkEl);
        if (indirizzo) mostraAvvisoLink(el, indirizzo);
        const body = document.createElement('div');
        body.className = 'sn-menu-link-body';
        body.textContent = I18n.t('menu_explain_loading');
        el.appendChild(body);
        const src = imgEl.currentSrc || imgEl.src;
        if (!src) {
          body.textContent = I18n.t('err_provider_failed');
          el.classList.remove('sn-menu-inline-loading');
          el.classList.add('sn-menu-inline-error');
          return () => {};
        }
        let cancelled = false;
        let arrivata = false;
        const apertaIl = Date.now();
        // Il sito in lista lo dice anche l'immagine che fa da link, come il link di testo; la domanda non contatta il sito.
        if (indirizzo) {
          chrome.runtime.sendMessage({ type: MSG.LINK_FERMATO, url: indirizzo }).then((r) => {
            if (cancelled || !r?.bloccato) return;
            const nota = document.createElement('div');
            nota.className = 'sn-menu-link-nota';
            nota.textContent = I18n.t(r.bloccato === 'lists' ? 'menu_link_blocked_lists' : r.bloccato === 'categoria' ? 'menu_link_blocked_categoria' : 'menu_link_blocked', r.host || '');
            el.insertBefore(nota, body);
          }).catch(() => {});
        }
        (async () => {
          let dataUrl;
          try {
            dataUrl = await scaricaImmagine(src, imgEl);
          } catch (_) {
            if (cancelled) return;
            arrivata = true;
            el.classList.remove('sn-menu-inline-loading');
            el.classList.add('sn-menu-inline-error');
            body.textContent = I18n.t('menu_image_unreadable');
            return;
          }
          if (cancelled) return;

          // Locale: arriva molto prima della descrizione, e si mostra appena c'è.
          leggiOrigine(dataUrl).then((p) => {
            if (cancelled || !p || !p.ok || !p.frase) return;
            testoChiuso(origine, p.frase);
            origine.title = I18n.t(p.firmatario === 'non_verificato' ? 'menu_origin_hint_unverified'
              : p.firmatario === 'provvisorio' ? 'menu_origin_hint_interim'
                : p.prova === 'marchio' ? 'menu_origin_hint_mark' : 'menu_origin_hint');
            origine.classList.toggle('sn-menu-origine-debole', !p.forte);
            origine.hidden = false;
          }).catch(() => {});

          // Aperto il menu parte da sola; dove il livello di privacy chiede prima (#1589), parte al clic su «Descrivi».
          const descrivi = async (anticipata) => {
            try {
              const res = await chrome.runtime.sendMessage({
                type: MSG.AI_REQUEST,
                action: ACTIONS.DESCRIBE_IMAGE,
                payload: { dataUrl },
                diceRipiego: true,
                ...(anticipata ? { anticipata: true } : {}),
              });
              if (cancelled) return;
              // Il tasto che la chiede è la risposta: chiuso il menu senza clic, non si è chiuso prima di lei.
              if (res && res.code === 'CHIEDI_PRIMA') {
                arrivata = true;
                chiediPrima(el, body, 'menu_chiedi_descrivi', res.motivo, richiedi);
                return;
              }
              arrivata = true;
              if (!res?.ok || !res.text) {
                sezioneNonArrivata(el, body, res, { chiesta: !anticipata, etichetta: 'menu_chiedi_descrivi', rifai: richiedi });
                return;
              }
              el.classList.remove('sn-menu-inline-loading');
              testoChiuso(body, res.text);
              Popup.notaRipiego(el, res.keyFallback);
              Popup.notaInterrotta(el, res.finishReason);
            } catch (e) {
              if (cancelled) return;
              arrivata = true;
              sezioneNonArrivata(el, body, { message: e?.message }, { chiesta: !anticipata, etichetta: 'menu_chiedi_descrivi', rifai: richiedi });
            }
          };
          const richiedi = () => { arrivata = false; descrivi(false); };
          await descrivi(true);
        })();
        return () => {
          cancelled = true;
          if (!arrivata) contaRiquadro('riquadro_chiuso_prima', { action: ACTIONS.DESCRIBE_IMAGE, attesaMs: Date.now() - apertaIl });
        };
      },
    };
  }

  // Sezione inline "Spiega link": il link non si apre in una scheda; titolo e descrizione li legge il main.
  function buildInlineExplainLink(linkEl) {
    return {
      type: 'inline',
      subject: 'link',
      content: I18n.t('menu_link_loading'),
      onMount: (el) => {
        el.classList.add('sn-menu-inline-loading');
        let cancelled = false;
        let arrivata = false;
        const apertaIl = Date.now();
        (async () => {
          const url = indirizzoDelLink(linkEl);
          const anchorText = nomeDelLink(linkEl).slice(0, 200);
          el.textContent = '';
          const esame = mostraAvvisoLink(el, url);
          const body = document.createElement('div');
          body.className = 'sn-menu-link-body';
          body.textContent = I18n.t('menu_link_loading');
          el.appendChild(body);
          const flags = [...(await esame).codici];
          if (cancelled) return;

          // Quando il sito non si contatta lo decide il main (#1307). Un sito bloccato non si spiega: si dice che è in lista.
          let ogTitle = '', ogDescription = '', r = null;
          // Scritto da un modello: mai giudicato, o con un dato che al clic chiede l'OK, non si contatta prima (#1505).
          // `delSito`: il collegamento è della pagina, che sa già dove porta.
          const proposta = global.SN_MARKDOWN?.scrittoDaUnModello
            ? global.SN_MARKDOWN.scrittoDaUnModello(linkEl)
            : !!(linkEl.closest && linkEl.closest('a.filo-md-link, [data-filo-verdetti]'));
          try { r = await chrome.runtime.sendMessage({ type: 'fetch_link_meta', url, proposta, delSito: !proposta }); } catch (_) {}
          if (cancelled) return;
          if (r?.ok) { ogTitle = r.ogTitle || ''; ogDescription = r.ogDescription || ''; }
          else if (r?.bloccato) {
            arrivata = true;
            el.classList.remove('sn-menu-inline-loading');
            body.textContent = I18n.t(r.bloccato === 'lists' ? 'menu_link_blocked_lists' : r.bloccato === 'categoria' ? 'menu_link_blocked_categoria' : 'menu_link_blocked', r.host || '');
            return;
          } else if (r?.sospetto && Array.isArray(r.codici)) {
            // #1307.1 — un rinvio porta a un sosia: l'avviso nomina la destinazione, e la spiegazione lo sa.
            const codici = r.codici.filter((c) => typeof c === 'string');
            disegnaAvvisoLink(el, { codici, grave: r.grave === true, avviso: typeof r.avviso === 'string' ? r.avviso : '' }, body);
            for (const c of codici) if (!flags.includes(c)) flags.push(c);
          }

          // Aperto il menu parte da sola; dove il livello di privacy chiede prima (#1589), parte al clic.
          const richiedi = () => { arrivata = false; spiega(false); };
          const nonArrivata = (anticipata, res) => {
            arrivata = true;
            sezioneNonArrivata(el, body, res, { chiesta: !anticipata, etichetta: 'menu_chiedi_link', rifai: richiedi, attesa: 'menu_link_loading' });
          };
          const spiega = (anticipata) => {
            let port;
            try {
              port = chrome.runtime.connect({ name: global.SN_MSG.PORTS.AI_STREAM });
            } catch (e) {
              nonArrivata(anticipata, { message: e?.message });
              return;
            }
            let buf = '';
            let firstDelta = true;
            port.onMessage.addListener((m) => {
              if (cancelled) return;
              if (m.type === 'error' && m.code === 'CHIEDI_PRIMA') {
                arrivata = true;
                chiediPrima(el, body, 'menu_chiedi_link', m.motivo, richiedi, 'menu_link_loading');
                return;
              }
              if (m.type === 'delta') {
                arrivata = true;
                if (firstDelta) {
                  el.classList.remove('sn-menu-inline-loading');
                  firstDelta = false;
                }
                buf += m.delta;
                // Sicurezza: niente HTML, è testo.
                body.textContent = buf;
              } else if (m.type === 'reset') {
                // Provider caduto a metà risposta, si riparte col fallback:
                // butta il testo parziale (l'avviso sicurezza resta).
                buf = '';
                body.textContent = '';
                contaRiquadro('riquadro_uso', { action: ACTIONS.EXPLAIN_LINK, uso: 'ricominciata' });
              } else if (m.type === 'done') {
                arrivata = true;
                Popup.notaRipiego(el, m.keyFallback);
                Popup.notaInterrotta(el, m.finishReason);
              } else if (m.type === 'error') {
                nonArrivata(anticipata, m);
              }
            });
            port.postMessage({
              type: 'start',
              action: ACTIONS.EXPLAIN_LINK,
              payload: { url, anchorText, ogTitle, ogDescription, suspiciousFlags: flags, ...(anticipata ? { anticipata: true } : {}) },
              origin: location.href,
            });
          };
          spiega(true);
        })();
        return () => {
          cancelled = true;
          if (!arrivata) contaRiquadro('riquadro_chiuso_prima', { action: ACTIONS.EXPLAIN_LINK, attesaMs: Date.now() - apertaIl });
        };
      },
    };
  }
  // ------------------------------------------------------------
  // Salva / condividi / cerca / immagini
  // ------------------------------------------------------------

  // Cattura del tab visibile SOLO dopo che il compositor ha ripresentato la
  // pagina. Le azioni di cattura partono quasi sempre da un click nel menu del
  // tasto destro: il menu viene rimosso dal DOM in modo sincrono, ma
  // capturePage nel main fotografa il frame del compositor, che in quel
  // momento non è ancora stato ridisegnato — e il menu finiva "stampato"
  // dentro l'immagine (miniatura di "Salva per dopo", screenshot, ritagli).
  // Doppio requestAnimationFrame: il primo callback apre il frame che
  // incorpora la rimozione, il secondo gira quando quel frame è stato
  // committato; il piccolo timeout copre la presentazione fuori processo del
  // compositor prima che il main scatti la foto.
  function attendiCompositor() {
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50)));
    });
  }

  // La foto resta com'è per l'utente; `perModello` è la copia dello stesso scatto coperta dal main (#1721), null se non
  // si è potuta coprire: allora al modello non parte niente.
  async function captureVisibleTab() {
    await attendiCompositor();
    return chrome.runtime.sendMessage({ type: MSG.CAPTURE_VISIBLE_TAB, copiaPerModello: true });
  }

  // Il pezzo `ritaglio` (pixel CSS di una finestra larga `vista.w`) di una foto in pixel del dispositivo, su un canvas.
  // Uno solo per la foto dell'utente e per la copia coperta: i due pezzi devono coincidere.
  function tagliaInCanvas(img, larga, alta, ritaglio, vista) {
    const sx = larga / vista.w, sy = alta / vista.h;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(ritaglio.w * sx));
    canvas.height = Math.max(1, Math.round(ritaglio.h * sy));
    canvas.getContext('2d').drawImage(img, Math.round(ritaglio.x * sx), Math.round(ritaglio.y * sy), canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function ritagliaCopia(dataUrl, ritaglio, vista) {
    // Decodificata qui e non caricata come <img>: la politica dei contenuti del sito può vietare le immagini data:.
    const byte = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const img = await createImageBitmap(new Blob([byte]));
    return tagliaInCanvas(img, img.width, img.height, ritaglio, vista).toDataURL('image/png');
  }

  // Il nome del file lo sceglie un modello guardando la foto: gli arriva la copia coperta, o non gli arriva.
  async function descrizioneCoperta(dataUrl, perModello, ritaglio = null, vista = null) {
    if (typeof perModello !== 'string' || !perModello) return null;
    const pezzo = ritaglio ? await ritagliaCopia(perModello, ritaglio, vista || { w: window.innerWidth, h: window.innerHeight }) : perModello;
    return requestImageDescription(pezzo, dataUrl);
  }

  function buildSavePayload() {
    // Del sito non raggiungibile si salva solo dove sta: il testo qui è quello dell'errore.
    if (paginaDErrore()) return { url: indirizzoDellaPagina(), title: document.title, favicon: '' };
    return {
      url: location.href,
      title: document.title,
      favicon: document.querySelector('link[rel~="icon"]')?.href || '',
    };
  }

  // Un secondo Alt+S (o clic) mentre il salvataggio è in corso non apre una seconda conferma: la scheda sta già per
  // chiudersi, e chi chiede riceve lo stesso esito (la voce salvata, o null).
  let salvataggioInCorso = null;
  const confermeMostrate = new Set();

  // Le pagine di Filo non si mettono da parte, tranne quella d'errore, che salva il sito non caricato (#1283): una
  // regola per menu, barra, tasto e Aiuto.
  function paginaSalvabile() {
    try { return location.protocol !== 'filo:' || paginaDErrore(); } catch (_) { return false; }
  }

  function savePage() {
    if (!paginaSalvabile()) {
      Popup.showToast(I18n.t('toast_save_internal'));
      return Promise.resolve(null);
    }
    if (!salvataggioInCorso) {
      // Un salvataggio fallito non lascia acceso il «chiudi appena hai finito» di un Alt+S di raffica: il prossimo, riuscito,
      // chiuderebbe la scheda senza conferma (#1719). La scheda non salvata resta aperta.
      salvataggioInCorso = salva().then((entry) => {
        if (!entry) { salvataggioInCorso = null; chiudiSubito = false; }
        return entry;
      }, () => {
        salvataggioInCorso = null;
        chiudiSubito = false;
        return null;
      });
    }
    return salvataggioInCorso;
  }

  // Alt+S a raffica (#1283): un secondo tasto mentre questa scheda è salvata o la sta salvando la chiude subito, e il
  // main salva quella che resta davanti. Torna false se qui non c'è un salvataggio da far passare.
  let confermaPropria = null;
  let chiudiSubito = false;
  // La chiusura parte al giro dopo: prima deve uscire la risposta al main, che una scheda chiusa non manda più.
  function passaAvanti() {
    if (!salvataggioInCorso) return false;
    if (confermaPropria) { const chiudi = confermaPropria; setTimeout(() => chiudi(false), 0); }
    else chiudiSubito = true;
    return true;
  }

  // La miniatura è della pagina: l'Aiuto aperto sopra non ci finisce dentro.
  function nascondiPannelli() {
    const aperti = [...document.querySelectorAll('.sn-sidebar')].filter((el) => el.style.visibility !== 'hidden');
    for (const el of aperti) el.style.visibility = 'hidden';
    return () => { for (const el of aperti) el.style.visibility = ''; };
  }

  async function salva() {
    // Committa il salvataggio SUBITO, prima di qualsiasi attesa. La cattura
    // della miniatura attende ~120ms che il menu sparisca
    // dal compositor: se in quella finestra la pagina fa un redirect o si
    // ricarica, il contesto del content script viene distrutto e il messaggio
    // di salvataggio non partirebbe mai — l'utente crederebbe di aver salvato
    // ma non ci sarebbe nulla, senza alcun avviso (#334). Raccogliamo i dati e
    // inviamo SAVE_PAGE in modo sincrono al click (l'IPC parte prima di ogni
    // await): la miniatura arriva dopo, ed è best-effort.
    const base = buildSavePayload();
    let entry = null;
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.SAVE_PAGE, page: base });
      if (!res?.ok) {
        Popup.toastErrore('toast_save_failed');
        return null;
      }
      entry = res.entry;
    } catch (e) {
      // Contesto distrutto da un redirect immediato o errore IPC: avvisa
      // invece di fallire in silenzio.
      console.error('[SN] savePage', e);
      Popup.toastErrore('toast_save_failed');
      return null;
    }

    // Miniatura best-effort: la scatta il main (piccola, #839) dopo che il menu
    // è sparito dal compositor. La cattura DEVE precedere il toast di conferma,
    // altrimenti il toast finisce dentro la miniatura (#325): si aspetta la
    // risposta. Se la pagina è già cambiata la cattura può fallire: il
    // salvataggio resta comunque valido, solo senza anteprima.
    const rimetti = nascondiPannelli();
    try {
      await attendiCompositor();
      if (entry?.id) await chrome.runtime.sendMessage({ type: MSG.SET_SAVED_PAGE_THUMB, id: entry.id });
    } catch (_) { /* miniatura opzionale */ }
    rimetti();

    if (chiudiSubito) {
      chiudiSubito = false;
      salvataggioInCorso = null;
      chrome.runtime.sendMessage({ type: MSG.CLOSE_TAB, via: 'salva_per_dopo' }).catch(() => {});
      return entry;
    }
    // Conferma CLICCABILE: porta alla lista dove la pagina è finita (#252).
    showSaveConfirm(entry);
    return entry;
  }

  // Riquadro di conferma di "Salva per dopo" (#252). La scheda salvata sta per
  // chiudersi: prima di farlo diamo qualche secondo per raggiungere la lista
  // dove la pagina è finita. Cliccandolo apre "Aperti per dopo" con la scheda
  // appena messa da parte evidenziata; ignorandolo, la scheda si chiude da sola
  // come prima. È l'unico modo per far scoprire la lista proprio nel momento in
  // cui serve, senza aggiungere voci di menu.
  // `chiudiScheda: false` quando la mostra la scheda davanti per un salvataggio che la scheda salvata non poteva confermare (#839).
  // `conferma` è l'etichetta di quel salvataggio: il main la riprova finché una pagina risponde, e ogni salvataggio si conferma una volta sola.
  function showSaveConfirm(entry, { chiudiScheda = true, conferma = '' } = {}) {
    const AUTO_CLOSE_MS = 4000;
    let done = false;
    let timer = null;
    if (conferma) {
      if (confermeMostrate.has(conferma)) return;
      confermeMostrate.add(conferma);
    }

    const finish = (openList) => {
      if (done) return;
      done = true;
      if (chiudiScheda) { salvataggioInCorso = null; confermaPropria = null; }
      if (timer) { timer.annulla(); timer = null; }
      pill.dataset.snClosing = '1';
      pill.classList.remove('sn-save-confirm-visible');
      setTimeout(() => { try { Popup.unmountToast(pill); } catch (_) {} }, self.SN_THEME_TOKENS?.motionMs(220) ?? 220);
      if (openList && entry && entry.id) {
        chrome.runtime.sendMessage({ type: MSG.OPEN_HOME, highlight: entry.id }).catch(() => {});
      }
      if (chiudiScheda) chrome.runtime.sendMessage({ type: MSG.CLOSE_TAB, via: 'salva_per_dopo' }).catch(() => {});
    };

    const pill = document.createElement('div');
    pill.className = 'sn-save-confirm';
    pill.setAttribute('role', 'button');
    pill.tabIndex = 0;
    // La scheda si chiude dopo: sopra un video a schermo intero la conferma può prendersi i clic della pagina (#1719).
    if (chiudiScheda) pill.dataset.snModale = '1';
    const text = document.createElement('span');
    text.className = 'sn-save-confirm-text';
    text.textContent = I18n.t('toast_saved');
    const cta = document.createElement('span');
    cta.className = 'sn-save-confirm-cta';
    cta.textContent = I18n.t('toast_saved_open');
    pill.appendChild(text);
    pill.appendChild(cta);
    // Nello stack degli avvisi in pagina (#409). `sticky`: porta l'unica strada
    // verso la lista "Aperti per dopo", un toast in arrivo non deve sfrattarla.
    Popup.mountToast(pill, {
      sticky: true,
      chiudi: () => finish(false),
      azioni: [{ label: I18n.t('toast_saved_open'), fn: () => finish(true) }],
    });
    requestAnimationFrame(() => pill.classList.add('sn-save-confirm-visible'));
    pill.addEventListener('click', (e) => { if (gestoVero(e)) finish(true); });
    pill.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && gestoVero(e)) { e.preventDefault(); finish(true); }
    });
    if (chiudiScheda) confermaPropria = finish;
    // Nella pila: col puntatore sopra aspetta, come gli altri avvisi (la scheda si chiude dopo).
    timer = Popup.tempoAvviso(AUTO_CLOSE_MS, () => finish(false), { deveScadere: true });
  }

  // Ciò che non è un indirizzo non si salva: nella lista resterebbe una voce che non apre niente (#454).
  async function saveLink(linkEl) {
    const url = indirizzoDelLink(linkEl);
    if (!isAddress(url)) { Popup.toastErrore('toast_not_an_address_save'); return false; }
    let res = null;
    try {
      res = await chrome.runtime.sendMessage({ type: MSG.SAVE_LINK, url, title: nomeDelLink(linkEl) || url });
    } catch (_) { res = null; }
    if (res?.ok) { Popup.showToast(I18n.t('toast_link_saved')); return true; }
    Popup.toastErrore(res?.error === 'not_an_address' ? 'toast_not_an_address_save' : 'toast_save_failed');
    return false;
  }

  function dataUrlToBlob(dataUrl) {
    const m = /^data:([^;,]*)[^,]*;base64,(.*)$/s.exec(String(dataUrl || ''));
    if (!m) throw new Error('immagine non leggibile');
    const bin = atob(m[2]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: m[1] || 'application/octet-stream' });
  }

  async function copyImage(imgEl) {
    try {
      const originale = await scaricaImmagine(imgEl.currentSrc || imgEl.src, imgEl);
      const blob = dataUrlToBlob(originale);
      let pngBlob = blob;
      if (blob.type !== 'image/png') {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        pngBlob = await new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
        URL.revokeObjectURL(url);
      }
      const dataUrl = await blobToDataUrl(pngBlob);
      // Dal menu nello strato la pagina non ha il fuoco (#3082): scrive il main, come per il testo.
      if (!(await immagineNegliAppunti(dataUrl, async () => pngBlob))) throw new Error('appunti');
      // Dopo la scrittura: il main legge gli appunti per riconoscere la copia quando torna incollata.
      chrome.runtime.sendMessage({ type: MSG.IMAGE_COPIED, originale, copia: dataUrl }).catch(() => {});
      Popup.showToast(I18n.t('toast_copied'));
      const description = await describeImage(pngBlob);
      pushClipboardEntry({ type: 'image', dataUrl, description });
    } catch (_) {
      Popup.toastErrore('toast_image_copy_failed');
    }
  }

  async function downloadImage(imgEl) {
    const src = imgEl.currentSrc || imgEl.src;
    if (!src) return;
    // data: e blob: vivono solo nella pagina: lì Chromium onora l'attributo download e il
    // main non saprebbe risolverli, quindi restano sul cammino anchor.
    if (/^(data:|blob:)/i.test(src)) {
      const a = document.createElement('a');
      a.href = src;
      const m = /^data:image\/([a-z0-9.+-]+)/i.exec(src);
      a.download = 'image.' + (m ? m[1].replace(/[^a-z0-9]/gi, '') : 'png');
      document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    // Una copia che Filo tiene per sé (filo://, le immagini delle risposte #2272): i byte li legge la pagina, che la
    // mostra già; il main scarica solo dal web.
    if (/^filo:/i.test(src)) {
      try {
        const r = await fetch(src);
        const blob = r.ok ? await r.blob() : null;
        if (!blob || !blob.size || !/^image\//i.test(blob.type)) throw new Error('non leggibile');
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
        const daFuori = indirizzoDellImmagine(imgEl);
        const base = daFuori ? decodeURIComponent(new URL(daFuori).pathname.split('/').pop() || '').replace(/\.[a-z0-9]{2,5}$/i, '') : '';
        a.download = `${base || 'immagine'}.${ext}`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => { try { URL.revokeObjectURL(objUrl); } catch (_) {} }, 20000);
      } catch (_) {
        Popup.toastErrore('toast_image_save_failed');
      }
      return;
    }
    // Sulle immagini http(s) cross-origin Chromium ignora l'attributo download e la scheda
    // NAVIGAVA sull'immagine (#274): scarica il main, che risponde a download concluso.
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_IMAGE, url: src, politiche: politicheReferrer(imgEl) });
      // `annunciato`: la fine l'ha detta la finestra, al posto del suo avviso di via (#941.4).
      if (res?.annunciato) return;
      if (res?.ok) Popup.showToast(I18n.t('toast_image_saved'));
      else if (!res?.cancelled) Popup.toastErrore('toast_image_save_failed');
    } catch (_) {
      Popup.toastErrore('toast_image_save_failed');
    }
  }

  // «Salva file» solo per i link a un file: su una pagina scaricherebbe l'HTML. Si decide
  // dagli indizi locali (attributo download, estensione non navigabile), senza una HEAD.
  const PAGE_EXTS = new Set([
    'html', 'htm', 'xhtml', 'shtml', 'php', 'php3', 'php4', 'php5', 'phtml',
    'asp', 'aspx', 'jsp', 'jspx', 'cgi', 'pl', 'do', 'action', 'cfm',
  ]);
  function isDownloadableLink(linkEl) {
    if (!linkEl) return false;
    const href = indirizzoDelLink(linkEl);
    if (!/^https?:/i.test(href)) return false;
    try { if (linkEl.hasAttribute && linkEl.hasAttribute('download')) return true; } catch (_) {}
    let pathname = '';
    try { pathname = new URL(href).pathname || ''; } catch (_) { return false; }
    const base = pathname.split('/').filter(Boolean).pop() || '';
    const m = /\.([a-z0-9]{1,8})$/i.exec(base);
    if (!m) return false;                       // nessuna estensione ⇒ pagina
    return !PAGE_EXTS.has(m[1].toLowerCase());
  }

  // Instrada il download NATIVO della scheda, così il menu e il clic sul link danno lo
  // stesso risultato visibile: barra, cartella Download, cronologia (#410.2).
  async function downloadLink(linkEl) {
    const href = indirizzoDelLink(linkEl);
    if (!href) return;
    // Vedi downloadImage: data: e blob: restano sul cammino anchor.
    if (/^(data:|blob:)/i.test(href)) {
      const a = document.createElement('a');
      a.href = href;
      a.download = (linkEl.getAttribute && linkEl.getAttribute('download')) || '';
      document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_LINK, url: href });
      if (res && res.ok === false) Popup.toastErrore('toast_file_save_failed');
    } catch (_) {
      Popup.toastErrore('toast_file_save_failed');
    }
  }

  function toggleFullscreen() {
    // Demanda al main: requestFullscreen() su una WebContentsView non porta
    // la BrowserWindow in fullscreen OS, resta confinato al bounds della view.
    chrome.runtime.sendMessage({ type: MSG.TOGGLE_FULLSCREEN });
  }

  async function shareCurrentPage() {
    await condividiIndirizzo(indirizzoDellaPagina());
  }

  // L'indirizzo deve essere apribile: vale il discorso di «Copia URL» (#437).
  async function shareLink(linkEl) {
    await condividiIndirizzo(indirizzoDelLink(linkEl));
  }

  // Un filmato si condivide da dove lo si guarda: il collegamento che lo apre, il suo file, o la pagina quando il file
  // non ha un indirizzo (uno streaming, blob:).
  async function shareMedia(el, link = null) {
    const src = mediaSrc(el);
    const dalLink = link ? indirizzoDelLink(link) : '';
    const url = isAddress(dalLink) ? dalLink : src && !/^(blob:|data:)/i.test(src) && isAddress(src) ? src : indirizzoDellaPagina();
    await condividiIndirizzo(url);
  }

  // Il costruttore sta in urlNav, dove la conferma riconosce la stessa ricerca (#1840).
  function searchUrlFor(text) {
    return global.SN_URL_NAV.indirizzoRicerca(text || '');
  }

  // Una voce del menu di Filo non usa il gesto della pagina (è di Filo): l'indirizzo scelto lo dichiara prima (#737.1).
  function apriInSchedaNuova(url) {
    if (!url) return;
    // Questi Chromium li rifiuta a una pagina senza dire niente: li ferma il main, che lo dice (#482).
    if (/^(?:file|data|javascript|vbscript):/i.test(String(url).trim())) {
      chrome.runtime.sendMessage({ type: MSG.OPEN_NEW_TAB, url: String(url) }).catch(() => {});
      return;
    }
    try {
      if (typeof global.SN_APERTURA_SCELTA === 'function') {
        const voce = global.SN_MENU && typeof global.SN_MENU.azioneInCorso === 'function' ? global.SN_MENU.azioneInCorso() : null;
        if (voce) voce.apre = true;
        global.SN_APERTURA_SCELTA(url, voce ? { id: voce.id, t0: voce.t0 } : null);
      }
    } catch (_) {}
    window.open(url, '_blank', 'noopener');
  }

  function searchTextOnWeb(text) {
    apriInSchedaNuova(searchUrlFor(text));
  }

  // Il menu di Filo prende il posto di quello di Chromium ovunque: senza queste voci il
  // tasto destro su un filmato non offrirebbe nulla (#400).

  const MEDIA_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  function isAudioEl(el) {
    return !!el && el.tagName === 'AUDIO';
  }

  // `currentSrc` è la sorgente che il browser sta davvero riproducendo (risolve i <source>
  // multipli); prima del caricamento si ripiega sull'attributo e sul primo <source>.
  function mediaSrc(el) {
    if (!el) return '';
    const direct = el.currentSrc || el.src || '';
    if (direct) return direct;
    try {
      const s = el.querySelector('source[src]');
      return s ? s.src : '';
    } catch (_) { return ''; }
  }

  function formatSpeed(rate) {
    const r = Math.round(Number(rate) * 100) / 100;
    return `${String(r).replace('.', ',')}×`;
  }

  function toggleMediaPlay(el) {
    if (!el) return;
    try {
      if (el.paused) { const p = el.play(); if (p && p.catch) p.catch(() => {}); }
      else el.pause();
    } catch (_) {}
  }

  function toggleMediaMute(el) {
    if (!el) return;
    try { el.muted = !el.muted; } catch (_) {}
  }

  // Ripetizione e controlli non danno riscontro a schermo (il filmato continua identico):
  // il toast è l'unica conferma che l'azione ha avuto effetto.
  function toggleMediaLoop(el) {
    if (!el) return;
    try {
      el.loop = !el.loop;
      Popup.showToast(I18n.t(el.loop ? 'toast_media_loop_on' : 'toast_media_loop_off'));
    } catch (_) {}
  }

  function toggleMediaControls(el) {
    if (!el) return;
    try { el.controls = !el.controls; } catch (_) {}
  }

  function setMediaSpeed(el, rate) {
    if (!el) return;
    try {
      el.playbackRate = rate;
      Popup.showToast(I18n.t('toast_media_speed', formatSpeed(rate)));
    } catch (_) {}
  }

  // Velocità successiva "in su" fra quelle >= 1 (il caso comune è accelerare);
  // dopo 2× si torna a 1×. Le velocità rallentate restano nel sotto-menu.
  function nextMediaSpeed(rate) {
    const up = MEDIA_SPEEDS.filter((s) => s >= 1);
    for (const s of up) if (s > rate + 0.001) return s;
    return 1;
  }

  function mediaPipAvailable(el) {
    if (!el || el.tagName !== 'VIDEO') return false;
    try {
      return !!document.pictureInPictureEnabled && !el.disablePictureInPicture
        && typeof el.requestPictureInPicture === 'function';
    } catch (_) { return false; }
  }

  function isMediaInPip(el) {
    try { return document.pictureInPictureElement === el; } catch (_) { return false; }
  }

  async function toggleMediaPip(el) {
    try {
      if (isMediaInPip(el)) { await document.exitPictureInPicture(); return; }
      await el.requestPictureInPicture();
    } catch (_) {
      Popup.toastErrore('toast_pip_failed');
    }
  }

  // Un blob: non è un indirizzo utilizzabile fuori dalla scheda: dirlo è meglio che
  // copiare una stringa che altrove non apre nulla (#437).
  function copyMediaUrl(el) {
    const src = mediaSrc(el);
    if (!src || /^blob:/i.test(src)) {
      Popup.toastErrore('toast_media_stream_only');
      return;
    }
    copyUrlToClipboard(src);
  }

  async function downloadMedia(el, link = null) {
    const audio = isAudioEl(el);
    const failToast = audio ? 'toast_audio_save_failed' : 'toast_video_save_failed';
    const src = mediaSrc(el);
    if (!src) { Popup.toastErrore(failToast); return; }

    // Come in downloadImage, blob: e data: restano sul cammino anchor. Un blob: di
    // MediaSource non è leggibile: il file non esiste, e lo ricompone yt-dlp dalla pagina (#1488).
    if (/^(blob:|data:)/i.test(src)) {
      try {
        const r = await fetch(src);
        if (!r.ok) throw new Error('non leggibile');
        const blob = await r.blob();
        if (!blob || !blob.size) throw new Error('vuoto');
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        const ext = (blob.type.split('/')[1] || (audio ? 'mp3' : 'mp4')).replace(/[^a-z0-9]/gi, '');
        a.download = (audio ? 'audio.' : 'video.') + ext;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => { try { URL.revokeObjectURL(objUrl); } catch (_) {} }, 20000);
      } catch (_) {
        if (/^blob:/i.test(src)) await salvaInStreaming(audio, indirizzoDelVideo(el, link));
        else Popup.toastErrore('toast_media_stream_only');
      }
      return;
    }

    // Come per le immagini (#274) scarica il main, con Referer e cookie della scheda: così
    // regge il cross-origin e la protezione hotlink.
    try {
      const res = await chrome.runtime.sendMessage({
        type: MSG.DOWNLOAD_MEDIA,
        url: src,
        kind: audio ? 'audio' : 'video',
        politiche: politicheReferrer(el),
      });
      if (res?.annunciato) return;
      if (res?.ok) Popup.showToast(I18n.t(audio ? 'toast_audio_saved' : 'toast_video_saved'));
      else if (!res?.cancelled) Popup.toastErrore(failToast);
    } catch (_) {
      Popup.toastErrore(failToast);
    }
  }

  // L'indirizzo del filmato cliccato quando la pagina non è lui (#1488): il collegamento a cui il menu lo lega, quello
  // che il lettore di YouTube dà al suo video, o il permalink col <time> del post che lo contiene. '' = la pagina.
  function indirizzoDelVideo(el, link) {
    const di = (a) => {
      const h = a && (typeof a.href === 'string' ? a.href : a.href?.baseVal);
      if (!h) return '';
      try { const u = new URL(String(h), location.href); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch (_) { return ''; }
    };
    const delLink = di(link);
    if (delLink) return delLink;
    const lettore = el.closest?.('.html5-video-player, #movie_player');
    const titolo = di(lettore && lettore.querySelector('a.ytp-title-link[href]'));
    if (titolo) return titolo;
    if (el.staccato) return '';
    // Il post più piccolo che contiene il filmato e un solo permalink. Un contenitore con un altro filmato, o molto
    // più grande del filmato, è la pagina e non il post: il suo <time> può essere una data qualunque.
    const area = (x) => { const r = x.getBoundingClientRect(); return r.width * r.height; };
    const delFilmato = area(el);
    for (let n = el.parentElement, i = 0; n && n !== document.body && i < 25; n = n.parentElement, i++) {
      if (n.querySelectorAll('video, audio').length > 1 || !(delFilmato > 0) || area(n) > 8 * delFilmato) break;
      const permalink = new Set(Array.from(n.querySelectorAll('a[href] time'), (t) => di(t.closest('a'))).filter(Boolean));
      if (permalink.size === 1) return [...permalink][0];
      if (permalink.size > 1) break;
    }
    return '';
  }

  // La risposta arriva a video salvato, anche dopo minuti. Attesa, via e fine li dice la finestra, in un avviso solo
  // (#2971): qui solo i no che arrivano prima che il salvataggio parta.
  async function salvaInStreaming(audio, indirizzo = '') {
    let res = null;
    try {
      res = await chrome.runtime.sendMessage({ type: MSG.SAVE_STREAMING_VIDEO, kind: audio ? 'audio' : 'video', titolo: document.title || '', indirizzo });
    } catch (_) { res = null; }
    if (res?.cancelled || res?.annunciato) return;
    if (res?.ok) { Popup.showToast(I18n.t(audio ? 'toast_audio_saved' : 'toast_video_saved')); return; }
    // Una build senza la funzione (quelle da negozio) dice com'era prima: lo streaming non ha un file.
    if (res?.spento) { Popup.toastErrore('toast_media_stream_only'); return; }
    const chiave = `streaming_${res?.motivo || 'generico'}`;
    const frase = I18n.t(chiave) !== chiave ? I18n.t(chiave) : I18n.t('streaming_generico');
    Popup.toastErrore('streaming_non_riuscito', { duration: 9000 }, frase);
  }

  // La velocità come valore dell'icona nel tasto destro a icone (#2555): il clic apre l'elenco, la rotella cambia di
  // uno scatto e il menu si ridisegna col valore nuovo.
  function velocitaDelMedia(el) {
    const rate = Number(el.playbackRate) || 1;
    const vicina = (verso) => (verso > 0 ? MEDIA_SPEEDS.find((s) => s > rate + 0.001) : [...MEDIA_SPEEDS].reverse().find((s) => s < rate - 0.001));
    return {
      label: `${I18n.t('menu_media_speed')} ${formatSpeed(rate)}`,
      onClick: () => setMediaSpeed(el, nextMediaSpeed(rate)),
      valore: {
        testo: formatSpeed(rate),
        valori: MEDIA_SPEEDS.map((s) => ({
          label: `${formatSpeed(s)}${s === 1 ? ` (${I18n.t('menu_media_speed_normal')})` : ''}`,
          scelto: Math.abs(s - rate) < 0.001,
          onClick: () => setMediaSpeed(el, s),
        })),
        passo: (verso) => {
          const s = vicina(verso);
          if (s == null) return;
          setMediaSpeed(el, s);
          global.SN_MENU_ICONS?.aggiorna?.();
        },
      },
    };
  }

  // Le azioni di un filmato o di un audio, una volta sola: le voci del menu e le icone della fila (#1434) le prendono da
  // qui, coi nomi che dicono lo stato. `icona`: il disegno per la fila, quando lo stato lo cambia. Manca chi qui non c'è
  // (la finestra mobile dove il filmato non la permette).
  function azioniDelMedia(el, link = null) {
    const audio = isAudioEl(el);
    // Un vocale mai partito ha il file solo dopo il primo play (#1815.4): chi ne vuole i byte lo fa partire, muto.
    const conFile = (fai) => (el.daAvviare
      ? () => global.SN_TRASCRIVI_MEDIA_PAGINA.avvia(el).then((m) => m && fai(m))
      : () => fai(el));
    const transcribe = { label: I18n.t('menu_transcribe'), onClick: conFile((m) => trascriviMedia(m, link)) };
    // Un media suonato fuori dal documento (il vocale di WhatsApp) è solo il suo indirizzo: niente comandi del lettore.
    const solo = el.staccato;
    return {
      transcribe,
      ...(solo ? {} : {
      playPause: { label: I18n.t(el.paused ? 'menu_media_play' : 'menu_media_pause'), icona: el.paused ? 'play' : 'pause', onClick: () => toggleMediaPlay(el) },
      mute: { label: I18n.t(el.muted ? 'menu_media_unmute' : 'menu_media_mute'), icona: el.muted ? 'volume' : 'volumeMute', onClick: () => toggleMediaMute(el) },
      loop: { label: I18n.t(el.loop ? 'menu_media_loop_off' : 'menu_media_loop'), onClick: () => toggleMediaLoop(el) },
      ...(mediaPipAvailable(el)
        ? { pip: { label: I18n.t(isMediaInPip(el) ? 'menu_media_pip_exit' : 'menu_media_pip'), acceso: isMediaInPip(el), onClick: () => toggleMediaPip(el) } }
        : {}),
      speed: velocitaDelMedia(el),
      controls: { label: I18n.t(el.controls ? 'menu_media_hide_controls' : 'menu_media_show_controls'), onClick: () => toggleMediaControls(el) },
      }),
      share: { label: I18n.t('menu_share_media'), onClick: () => shareMedia(el, link) },
      save: { label: I18n.t(audio ? 'menu_save_audio_as' : 'menu_save_video_as'), onClick: conFile((m) => downloadMedia(m, link)) },
    };
  }

  // «Trascrivi» (#1660) sta in trascriviMediaPagina.js, su richiesta; qui il clic che fa partire un vocale.
  const aiutiMedia = { isAudioEl, mediaSrc, politicheReferrer, indirizzoDelVideo, ultimoMouse: () => deps.getLastMouseEvent() };
  const trascriviMedia = (el, link = null) => global.SN_TRASCRIVI_MEDIA_PAGINA.trascrivi(el, aiutiMedia, link);
  const mediaDelLettore = (target) => global.SN_TRASCRIVI_MEDIA_PAGINA?.mediaDelLettore(target, aiutiMedia) || null;
  let ultimoClic = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.isTrusted) ultimoClic = { el: (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target, t: Date.now() };
  }, true);
  if (global.SN_MEDIA_STACCATI) {
    window.addEventListener(global.SN_MEDIA_STACCATI, (e) => global.SN_TRASCRIVI_MEDIA_PAGINA?.suonato(e.detail, ultimoClic));
  }

  // Lens-style reverse search (più affidabile di searchbyimage)
  function imageSearchUrlFor(imgEl) {
    return global.SN_URL_NAV.indirizzoRicercaImmagine(indirizzoDellImmagine(imgEl));
  }

  // L'indirizzo di un'immagine per chi lo usa fuori da Filo (copiarlo, cercarlo). Una copia di Filo (#2272) vale
  // l'indirizzo da cui viene (`data-originale`), o nessuno se è stata creata: mai il rimando interno alla copia.
  function indirizzoDellImmagine(imgEl) {
    if (!imgEl) return '';
    const src = imgEl.currentSrc || imgEl.src || '';
    if (imgEl.hasAttribute && imgEl.hasAttribute('data-originale')) {
      const o = imgEl.getAttribute('data-originale') || '';
      return /^https?:\/\//i.test(o) ? o : '';
    }
    return /^filo:/i.test(src) ? '' : src;
  }

  function searchImageOnWeb(imgEl) {
    const url = imageSearchUrlFor(imgEl);
    apriInSchedaNuova(url);
  }

  // Come copyToClipboard: prima il main, che non chiede il fuoco alla pagina; se dice no, la pagina. `blobPng()` → Blob.
  async function immagineNegliAppunti(dataUrl, blobPng) {
    if (/^data:image\/png;base64,/.test(String(dataUrl || ''))) {
      try {
        const r = await chrome.runtime.sendMessage({ type: MSG.COPY_IMAGE_TO_CLIPBOARD, dataUrl });
        if (r && r.ok) return true;
      } catch (_) {}
    }
    try {
      const pngBlob = await blobPng();
      if (!pngBlob || !navigator.clipboard?.write) return false;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      return true;
    } catch (_) { return false; }
  }

  async function takeScreenshot() {
    try {
      const cap = await captureVisibleTab();
      if (!cap?.dataUrl) {
        Popup.toastErrore('err_provider_failed');
        return;
      }
      const copied = await immagineNegliAppunti(cap.dataUrl, () => dataUrlToPngBlob(cap.dataUrl));
      // Toast immediato: feedback istantaneo prima che il LLM generi il nome file
      if (copied) Popup.showToast(I18n.t('toast_copied_saving'));
      const desc = await descrizioneCoperta(cap.dataUrl, cap.perModello).catch(() => null);
      try {
        chrome.runtime.sendMessage({
          type: MSG.PUSH_CLIPBOARD_ENTRY,
          entry: { type: 'image', dataUrl: cap.dataUrl, description: desc || imagePlaceholderLabel(cap.dataUrl) },
        }).catch(() => {});
      } catch (_) {}
      const a = document.createElement('a');
      a.href = cap.dataUrl;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      a.download = descriptionToFilename(desc) || `screenshot-${stamp}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    } catch (_) {}
  }

  // Mirino disegnato da noi: quello di sistema su sfondo variabile può risultare invisibile. Hotspot al centro (16,16).
  const CURSORE_MIRINO = `url("data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">' +
    '<line x1="16" y1="2" x2="16" y2="30" stroke="black" stroke-width="3"/>' +
    '<line x1="2" y1="16" x2="30" y2="16" stroke="black" stroke-width="3"/>' +
    '<line x1="16" y1="2" x2="16" y2="30" stroke="white" stroke-width="1.5"/>' +
    '<line x1="2" y1="16" x2="30" y2="16" stroke="white" stroke-width="1.5"/>' +
    '</svg>')}") 16 16, crosshair`;

  // Risolve con { dataUrl, rect } — ritaglio PNG e rettangolo in pixel CSS — o null se
  // l'utente annulla. Gli errori escono come reject, non loggati.
  async function selectScreenRegion() {
    const cap = await captureVisibleTab();
    if (!cap?.dataUrl) throw new Error('capture failed');

    // L'immagine catturata è in pixel del device, l'overlay in pixel CSS: il viewport CSS si
    // conserva qui per calcolare la scala a immagine caricata.
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = cap.dataUrl;
    });

    return new Promise((resolve) => {
      const cursorRule = CURSORE_MIRINO;
      const overlay = document.createElement('div');
      overlay.className = 'sn-region-overlay';
      global.SN_FILO_UI?.mark(overlay);
      // Stili inline per non dipendere da CSS esterni: l'overlay deve funzionare in qualsiasi
      // pagina, anche con CSP o stili restrittivi.
      Object.assign(overlay.style, {
        position: 'fixed', inset: '0', zIndex: '2147483647',
        cursor: cursorRule, userSelect: 'none', pointerEvents: 'auto',
      });
      overlay.setAttribute('data-sn-theme', document.documentElement.dataset.snTheme || '');

      // Il cursore va impostato sui figli: `cursor` si eredita, ma alcuni runtime Electron non
      // lo propagano durante il drag e l'utente resta senza riferimento visivo.
      const mask = ['t', 'r', 'b', 'l'].map(() => {
        const d = document.createElement('div');
        Object.assign(d.style, { position: 'absolute', background: 'rgba(0,0,0,0.45)', cursor: cursorRule });
        return d;
      });
      Object.assign(mask[0].style, { left: '0', top: '0', right: '0', bottom: '0' });
      mask.forEach((d) => overlay.appendChild(d));

      const rectBox = document.createElement('div');
      Object.assign(rectBox.style, {
        position: 'absolute', border: '1px solid #fff',
        boxShadow: '0 0 0 1px rgba(0,0,0,0.5)',
        display: 'none', pointerEvents: 'none', cursor: cursorRule,
      });
      overlay.appendChild(rectBox);

      const hint = document.createElement('div');
      hint.textContent = I18n.t('region_select_hint');
      Object.assign(hint.style, {
        position: 'absolute', left: '50%', top: '12px', transform: 'translateX(-50%)',
        background: 'rgba(0,0,0,0.75)', color: '#fff', font: '12px/1.4 system-ui, sans-serif',
        padding: '6px 10px', borderRadius: '6px', pointerEvents: 'none', cursor: cursorRule,
      });
      overlay.appendChild(hint);

      let startX = 0, startY = 0, curX = 0, curY = 0, dragging = false;

      function updateMask(x1, y1, x2, y2) {
        const minX = Math.min(x1, x2), minY = Math.min(y1, y2);
        const maxX = Math.max(x1, x2), maxY = Math.max(y1, y2);
        rectBox.style.display = 'block';
        rectBox.style.left = minX + 'px';
        rectBox.style.top = minY + 'px';
        rectBox.style.width = (maxX - minX) + 'px';
        rectBox.style.height = (maxY - minY) + 'px';
        Object.assign(mask[0].style, { left: '0', top: '0', width: '100%', height: minY + 'px', right: 'auto', bottom: 'auto' });
        Object.assign(mask[2].style, { left: '0', top: maxY + 'px', width: '100%', bottom: '0', height: 'auto', right: 'auto' });
        Object.assign(mask[3].style, { left: '0', top: minY + 'px', width: minX + 'px', height: (maxY - minY) + 'px', right: 'auto', bottom: 'auto' });
        Object.assign(mask[1].style, { left: maxX + 'px', top: minY + 'px', right: '0', height: (maxY - minY) + 'px', width: 'auto', bottom: 'auto' });
      }

      function cleanup() {
        overlay.remove();
        document.removeEventListener('keydown', onKey, true);
      }
      function cancel() {
        cleanup();
        resolve(null);
      }
      function finish() {
        const minX = Math.min(startX, curX), minY = Math.min(startY, curY);
        const maxX = Math.max(startX, curX), maxY = Math.max(startY, curY);
        const w = maxX - minX, h = maxY - minY;
        cleanup();
        if (w < 4 || h < 4) { resolve(null); return; }
        const rect = { x: minX, y: minY, w, h }, vista = { w: vw, h: vh };
        const canvas = tagliaInCanvas(img, img.naturalWidth, img.naturalHeight, rect, vista);
        canvas.toBlob((blob) => {
          if (!blob) { resolve(null); return; }
          const r = new FileReader();
          r.onload = () => resolve({ dataUrl: r.result, blob, rect, vista, perModello: cap.perModello });
          r.onerror = () => resolve(null);
          r.readAsDataURL(blob);
        }, 'image/png');
      }
      function onKey(e) {
        if (e.key === 'Escape') {
          e.preventDefault(); e.stopPropagation();
          cancel();
        }
      }

      // Il riquadro scelto diventa una chiamata al modello, un file e gli appunti: lo disegna solo il mouse dell'utente.
      overlay.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || !gestoVero(e)) return;
        dragging = true;
        startX = curX = e.clientX;
        startY = curY = e.clientY;
        updateMask(startX, startY, startX, startY);
      });
      overlay.addEventListener('mousemove', (e) => {
        if (!dragging || !gestoVero(e)) return;
        curX = e.clientX; curY = e.clientY;
        updateMask(startX, startY, curX, curY);
      });
      overlay.addEventListener('mouseup', (e) => {
        if (!dragging || !gestoVero(e)) return;
        dragging = false;
        curX = e.clientX; curY = e.clientY;
        finish();
      });
      document.addEventListener('keydown', onKey, true);

      document.documentElement.appendChild(overlay);
    });
  }

  // Stessi effetti dello screenshot pieno: download, appunti, cronologia.
  async function takePartialScreenshot() {
    try {
      const region = await selectScreenRegion();
      if (!region) { Popup.showToast(I18n.t('toast_region_cancelled')); return; }
      const { dataUrl, blob } = region;
      const copied = await immagineNegliAppunti(dataUrl, async () => blob);
      if (copied) Popup.showToast(I18n.t('toast_copied_saving'));
      const desc = await descrizioneCoperta(dataUrl, region.perModello, region.rect, region.vista).catch(() => null);
      try {
        chrome.runtime.sendMessage({
          type: MSG.PUSH_CLIPBOARD_ENTRY,
          entry: { type: 'image', dataUrl, description: desc || imagePlaceholderLabel(dataUrl) },
        }).catch(() => {});
      } catch (_) {}
      const a = document.createElement('a');
      a.href = dataUrl;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      a.download = descriptionToFilename(desc) || `screenshot-${stamp}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    } catch (_) {
      Popup.toastErrore('err_provider_failed');
    }
  }

  // La porzione resta a schermo col suo testo selezionabile sopra (#2374): il riquadro è SN_TRASCRIZIONE.
  async function transcribeRegion() {
    try {
      const region = await selectScreenRegion();
      if (!region) { contaRiquadro('ocr', { esito: 'annullato' }); Popup.showToast(I18n.t('toast_region_cancelled')); return; }
      await global.SN_TRASCRIZIONE.apri({ dataUrl: region.dataUrl, rect: soloNelFramePrincipale(region.rect) });
    } catch (_) {
      Popup.toastErrore('err_provider_failed');
    }
  }

  // Lo stesso riquadro su un'immagine della pagina o dell'Editor, aperto sopra di lei.
  async function transcribeImage(imgEl) {
    try {
      const src = imgEl && (imgEl.currentSrc || imgEl.src);
      if (!src) return;
      const dataUrl = await scaricaImmagine(src, imgEl).catch(() => null);
      if (!dataUrl) { Popup.showToast(I18n.t('menu_image_unreadable')); return; }
      const r = imgEl.getBoundingClientRect();
      const rect = soloNelFramePrincipale({ x: r.left, y: r.top, w: r.width, h: r.height });
      await global.SN_TRASCRIZIONE.apri({ dataUrl, rect, fondo: coloreSotto(imgEl) });
    } catch (_) {
      Popup.toastErrore('err_provider_failed');
    }
  }

  // Il colore che la pagina mostra sotto un elemento ('#rrggbb'): i fondi dell'elemento e dei suoi antenati, sovrapposti
  // con la loro trasparenza; senza un fondo pieno sotto, il bianco della pagina.
  function coloreSotto(el) {
    const strati = [];
    for (let n = el, i = 0; n && n.nodeType === 1 && i < 64; i++) {
      let c = null;
      try { c = /rgba?\(([^)]+)\)/.exec(getComputedStyle(n).backgroundColor); } catch (_) { c = null; }
      const v = c ? c[1].split(/[\s,/]+/).filter(Boolean).map(Number) : [];
      const alfa = v.length >= 4 ? v[3] : 1;
      if (v.length >= 3 && alfa > 0) {
        strati.push({ rgb: v.slice(0, 3), alfa });
        if (alfa >= 0.99) break;
      }
      n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
    }
    let rgb = [255, 255, 255];
    for (let i = strati.length - 1; i >= 0; i--) {
      const { rgb: s, alfa } = strati[i];
      rgb = rgb.map((x, j) => x * (1 - alfa) + s[j] * alfa);
    }
    return `#${rgb.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('')}`;
  }

  // Lo strato è grande quanto la scheda: un punto di un riquadro incorporato lì non cade dove sta, e si va al centro.
  function soloNelFramePrincipale(rect) {
    try { return window.top === window ? rect : null; } catch (_) { return null; }
  }

  // La Clipboard API accetta solo image/png: il data URL (di solito JPEG) passa da canvas.
  function dataUrlToPngBlob(dataUrl) {
    return new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            c.getContext('2d').drawImage(img, 0, 0);
            c.toBlob((b) => resolve(b), 'image/png');
          } catch (_) { resolve(null); }
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      } catch (_) { resolve(null); }
    });
  }

  // ------------------------------------------------------------
  // Color picker + QR code
  // ------------------------------------------------------------
  // Il contagocce di sistema (EyeDropper) in Electron non c'è: risponde subito «annullato» (#2651). Lo apre il main su
  // tutto lo schermo, o sulla sola pagina quando lo schermo non si fotografa (src/main/contagocce.js); qui gli appunti e
  // gli avvisi. Esc o il tasto destro rinunciano senza dire niente.
  let contagocceAperto = false;
  const NOTE_CONTAGOCCE = { permesso: 'toast_color_solo_pagina_permesso', schermo: 'toast_color_solo_pagina' };

  async function pickColor() {
    if (contagocceAperto) return;
    contagocceAperto = true;
    try {
      // La barra o il menu appena chiusi non devono finire nella foto.
      await attendiCompositor();
      let r = null;
      try { r = await chrome.runtime.sendMessage({ type: MSG.CONTAGOCCE }); } catch (_) { r = null; }
      if (r && r.code === 'aperto') return;
      if (r && r.code === 'permesso') { Popup.toastErrore('err_color_picker_permesso', { duration: 9000 }); return; }
      if (!r || !r.ok) { Popup.toastErrore('err_color_picker_failed', { duration: 4000 }); return; }
      if (r.hex) {
        if (await scriviNegliAppunti(r.hex)) Popup.showToast(I18n.t('toast_color_copied') + r.hex);
        else Popup.toastErrore('err_color_not_copied', { duration: 4000 }, r.hex);
      }
      if (NOTE_CONTAGOCCE[r.nota]) Popup.toastErrore(NOTE_CONTAGOCCE[r.nota], { duration: 9000 });
    } finally {
      contagocceAperto = false;
    }
  }

  // La foto piena della pagina in un canvas a pixel del dispositivo, o null. Decodificata qui e non come <img>: la
  // politica dei contenuti del sito può vietare le immagini data:.
  async function fotoDaCampionare() {
    try {
      await attendiCompositor();
      const cap = await chrome.runtime.sendMessage({ type: MSG.CAPTURE_VISIBLE_TAB });
      const dataUrl = cap && cap.ok ? String(cap.dataUrl || '') : '';
      if (!dataUrl.startsWith('data:image/')) return null;
      const byte = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([byte], { type: 'image/png' }));
      if (!bmp.width || !bmp.height) return null;
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width; canvas.height = bmp.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0);
      bmp.close?.();
      return { canvas, ctx };
    } catch (_) { return null; }
  }

  const esa = (n) => n.toString(16).padStart(2, '0');

  // Risolve con il colore '#RRGGBB' scelto, o '' se l'utente rinuncia. Le frecce spostano di un pixel (Maiusc: dieci),
  // Invio prende quello sotto la lente.
  function scegliColore({ canvas, ctx }) {
    const LATO = 11, CELLA = 11;
    const sx = canvas.width / Math.max(1, window.innerWidth), sy = canvas.height / Math.max(1, window.innerHeight);
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'sn-color-overlay';
      global.SN_FILO_UI?.mark(overlay);
      overlay.tabIndex = -1;
      Object.assign(overlay.style, {
        position: 'fixed', inset: '0', zIndex: '2147483647', cursor: CURSORE_MIRINO, userSelect: 'none', outline: 'none',
      });
      // La foto ferma copre la pagina: si sceglie su quello che si vede, anche se sotto un video va avanti. Sta in uno
      // strato chiuso: ha anche i pixel dei riquadri d'altra origine, che lo script del sito non deve poter leggere.
      const strato = global.SN_FILO_UI ? global.SN_FILO_UI.ombra(overlay, { riquadro: false }) : overlay.attachShadow({ mode: 'closed' });
      Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', cursor: CURSORE_MIRINO });
      strato.appendChild(canvas);

      const lente = document.createElement('div');
      Object.assign(lente.style, {
        position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px',
        pointerEvents: 'none', left: '0', top: '0',
      });
      const vetro = document.createElement('canvas');
      vetro.width = vetro.height = LATO * CELLA;
      Object.assign(vetro.style, {
        width: LATO * CELLA + 'px', height: LATO * CELLA + 'px', borderRadius: '50%',
        border: '2px solid #fff', boxShadow: '0 0 0 1px rgba(0,0,0,0.5), 0 4px 14px rgba(0,0,0,0.35)', imageRendering: 'pixelated',
      });
      const vctx = vetro.getContext('2d');
      vctx.imageSmoothingEnabled = false;
      const codice = document.createElement('div');
      Object.assign(codice.style, {
        background: 'rgba(0,0,0,0.75)', color: '#fff', font: '12px/1.4 ui-monospace, Consolas, monospace',
        padding: '4px 8px', borderRadius: '6px',
      });
      lente.append(vetro, codice);
      strato.appendChild(lente);

      const ultimo = deps.getLastMouseEvent?.() || {};
      let px = Math.floor((Number(ultimo.clientX) || window.innerWidth / 2) * sx);
      let py = Math.floor((Number(ultimo.clientY) || window.innerHeight / 2) * sy);
      let hex = '';

      function ridisegna() {
        px = Math.min(canvas.width - 1, Math.max(0, px));
        py = Math.min(canvas.height - 1, Math.max(0, py));
        const [r, g, b] = ctx.getImageData(px, py, 1, 1).data;
        hex = ('#' + esa(r) + esa(g) + esa(b)).toUpperCase();
        const meta = (LATO - 1) / 2;
        vctx.fillStyle = '#000';
        vctx.fillRect(0, 0, vetro.width, vetro.height);
        vctx.drawImage(canvas, px - meta, py - meta, LATO, LATO, 0, 0, LATO * CELLA, LATO * CELLA);
        vctx.lineWidth = 2; vctx.strokeStyle = '#000';
        vctx.strokeRect(meta * CELLA - 1, meta * CELLA - 1, CELLA + 2, CELLA + 2);
        vctx.lineWidth = 1; vctx.strokeStyle = '#fff';
        vctx.strokeRect(meta * CELLA + 0.5, meta * CELLA + 0.5, CELLA - 1, CELLA - 1);
        codice.textContent = hex;
        // In basso a destra del punto; dove non ci sta, dall'altra parte.
        const x = px / sx, y = py / sy, w = lente.offsetWidth || LATO * CELLA, h = lente.offsetHeight || LATO * CELLA + 30;
        const left = x + 20 + w > window.innerWidth ? x - 20 - w : x + 20;
        const top = y + 20 + h > window.innerHeight ? y - 20 - h : y + 20;
        lente.style.transform = `translate(${Math.max(0, left)}px, ${Math.max(0, top)}px)`;
      }

      function chiudi(scelto) {
        overlay.remove();
        window.removeEventListener('keydown', suTasto, true);
        window.removeEventListener('resize', rinuncia, true);
        document.removeEventListener('visibilitychange', suVisibilita, true);
        if (contagocceSotto === overlay) contagocceSotto = null;
        resolve(scelto);
      }
      const rinuncia = () => chiudi('');
      const suVisibilita = () => { if (document.visibilityState !== 'visible') rinuncia(); };
      const FRECCE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      function suTasto(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); rinuncia(); return; }
        if (e.key === 'Enter' && gestoVero(e)) { e.preventDefault(); e.stopPropagation(); ridisegna(); chiudi(hex); return; }
        const f = FRECCE[e.key];
        if (!f || !gestoVero(e)) return;
        e.preventDefault(); e.stopPropagation();
        const passo = e.shiftKey ? 10 : 1;
        px += f[0] * passo; py += f[1] * passo;
        ridisegna();
      }

      overlay.addEventListener('pointermove', (e) => {
        if (!gestoVero(e)) return;
        px = Math.floor(e.clientX * sx); py = Math.floor(e.clientY * sy);
        ridisegna();
      });
      // Il colore va negli appunti: lo sceglie solo il mouse dell'utente.
      overlay.addEventListener('mousedown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (e.button !== 0 || !gestoVero(e)) return;
        px = Math.floor(e.clientX * sx); py = Math.floor(e.clientY * sy);
        ridisegna();
        chiudi(hex);
      });
      overlay.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); rinuncia(); });
      overlay._snRinuncia = rinuncia;
      contagocceSotto = overlay;
      window.addEventListener('keydown', suTasto, true);
      window.addEventListener('resize', rinuncia, true);
      document.addEventListener('visibilitychange', suVisibilita, true);

      document.documentElement.appendChild(overlay);
      ridisegna();
      try { overlay.focus({ preventScroll: true }); } catch (_) {}
    });
  }

  // La codifica del QR è locale (src/shared/qr.js): l'URL non va mai a servizi esterni.
  // Resta nero su bianco a prescindere dal tema: il contrasto che gli scanner pretendono.
  function showPageQrCode() {
    const QR = global.SN_QR;
    const url = indirizzoDellaPagina();
    if (!QR || typeof QR.toMatrix !== 'function') {
      Popup.toastErrore('qr_error', { duration: 3000 });
      return;
    }
    let matrix;
    try {
      matrix = QR.toMatrix(url, { ecc: 'M' });
    } catch (e) {
      Popup.toastErrore('qr_error', { duration: 3500 });
      return;
    }

    const n = matrix.length;
    const quiet = 4;            // quiet zone (moduli) richiesta dallo standard
    const total = n + quiet * 2;
    const cell = 8;             // px per modulo nel PNG/SVG sorgente
    const dim = total * cell;

    const rects = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          const x = (c + quiet) * cell;
          const y = (r + quiet) * cell;
          rects.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}"/>`);
        }
      }
    }
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges">` +
      `<rect width="${dim}" height="${dim}" fill="#ffffff"/>` +
      `<g fill="#000000">${rects.join('')}</g>` +
      `</svg>`;
    const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

    // documentElement porta data-sn-theme e le variabili della palette anche sulle pagine
    // esterne: si usano quelle, col fallback se il tema non è ancora applicato.
    const overlay = document.createElement('div');
    overlay.className = 'sn-qr-overlay';
    global.SN_FILO_UI?.mark(overlay);
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:2147483646',
      'display:flex', 'align-items:center', 'justify-content:center',
      'background:rgba(0,0,0,.45)', 'backdrop-filter:blur(2px)',
    ].join(';');

    const card = document.createElement('div');
    card.className = 'sn-qr-card';
    card.style.cssText = [
      'background:var(--sn-overlay-bg,#f8f6f0)', 'color:var(--sn-fg,#1a1918)',
      'border:1px solid var(--sn-border,#e0dcd4)', 'border-radius:14px',
      'padding:22px 22px 18px', 'box-shadow:0 12px 48px rgba(0,0,0,.4)',
      'max-width:min(92vw,360px)', 'font-family:var(--sn-font,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif)',
      'text-align:center',
    ].join(';');
    card.addEventListener('mousedown', (e) => e.stopPropagation());

    const title = document.createElement('div');
    title.textContent = I18n.t('qr_title');
    title.style.cssText = 'font-size:17px;font-weight:600;margin-bottom:2px;color:var(--sn-fg,#1a1918);';

    const subtitle = document.createElement('div');
    subtitle.textContent = I18n.t('qr_subtitle');
    subtitle.style.cssText = 'font-size:12px;color:var(--sn-muted,#6e6b63);margin-bottom:14px;';

    // Tile bianca: stacca il QR dal tema scuro e garantisce la quiet zone che gli scanner
    // pretendono, qualunque sia il colore della card.
    const qrTile = document.createElement('div');
    qrTile.style.cssText = 'background:#fff;border-radius:10px;padding:10px;display:inline-block;margin:0 auto;box-shadow:0 1px 4px rgba(0,0,0,.12);';

    const img = document.createElement('img');
    img.src = svgDataUrl;
    img.alt = 'QR code';
    img.style.cssText = 'width:240px;height:240px;display:block;border-radius:4px;image-rendering:pixelated;';
    qrTile.appendChild(img);

    const urlLine = document.createElement('div');
    urlLine.textContent = url;
    urlLine.title = url;
    urlLine.style.cssText = 'font-size:11px;color:var(--sn-muted,#6e6b63);margin:12px 4px 14px;word-break:break-all;max-height:3.2em;overflow:hidden;';

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;gap:8px;justify-content:center;';

    const mkBtn = (label, primary) => {
      const b = document.createElement('button');
      b.textContent = label;
      const base = [
        'flex:1', 'padding:9px 12px', 'border-radius:8px', 'font-size:13px',
        'font-family:inherit', 'cursor:pointer', 'transition:background calc(.12s * var(--sn-motion, 1)),border-color calc(.12s * var(--sn-motion, 1))',
      ];
      if (primary) {
        base.push('border:1px solid var(--sn-accent,#c45a3b)', 'background:var(--sn-accent,#c45a3b)', 'color:#fff');
      } else {
        base.push('border:1px solid var(--sn-border,#e0dcd4)', 'background:transparent', 'color:var(--sn-fg,#1a1918)');
      }
      b.style.cssText = base.join(';');
      b.addEventListener('mouseenter', () => {
        if (primary) b.style.filter = 'brightness(1.08)';
        else b.style.borderColor = 'var(--sn-accent,#c45a3b)';
      });
      b.addEventListener('mouseleave', () => {
        if (primary) b.style.filter = '';
        else b.style.borderColor = 'var(--sn-border,#e0dcd4)';
      });
      return b;
    };

    const downloadBtn = mkBtn(I18n.t('qr_download'), true);
    downloadBtn.addEventListener('click', (e) => { if (gestoVero(e)) downloadQrPng(matrix, quiet, url); });

    const copyBtn = mkBtn(I18n.t('qr_copy_link'), false);
    copyBtn.addEventListener('click', async (e) => {
      if (!gestoVero(e)) return;
      if (await scriviNegliAppunti(url)) Popup.showToast(I18n.t('qr_link_copied'));
      else Popup.toastErrore('appunti_non_scritti');
    });

    btnRow.appendChild(downloadBtn);
    btnRow.appendChild(copyBtn);
    card.appendChild(title);
    card.appendChild(subtitle);
    card.appendChild(qrTile);
    card.appendChild(urlLine);
    card.appendChild(btnRow);
    overlay.appendChild(card);

    // Dove si vede e si usa anche dentro una finestra modale del sito o a schermo intero (#586.2).
    const togli = global.SN_FILO_UI?.inPrimoPiano
      ? global.SN_FILO_UI.inPrimoPiano(overlay)
      : (document.documentElement.appendChild(overlay), () => overlay.remove());
    const closeOverlay = () => {
      togli();
      document.removeEventListener('keydown', onKey, true);
    };
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeOverlay(); } }
    overlay.addEventListener('mousedown', closeOverlay);
    document.addEventListener('keydown', onKey, true);
  }

  function downloadQrPng(matrix, quiet, url) {
    try {
      const n = matrix.length;
      const total = n + quiet * 2;
      const scale = 10; // px per modulo nel PNG scaricato (alta risoluzione)
      const dim = total * scale;
      const canvas = document.createElement('canvas');
      canvas.width = dim; canvas.height = dim;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, dim, dim);
      ctx.fillStyle = '#000000';
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (matrix[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
      const finish = (href) => {
        const a = document.createElement('a');
        a.href = href;
        let host = 'pagina';
        try { host = new URL(url).hostname || 'pagina'; } catch (_) {}
        a.download = `qr-${host}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      };
      if (canvas.toBlob) {
        canvas.toBlob((blob) => {
          if (!blob) { finish(canvas.toDataURL('image/png')); return; }
          const objUrl = URL.createObjectURL(blob);
          finish(objUrl);
          setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
        }, 'image/png');
      } else {
        finish(canvas.toDataURL('image/png'));
      }
    } catch (e) {
      Popup.toastErrore('qr_error', { duration: 2500 });
    }
  }

  function init(d) { deps = { ...deps, ...d }; }

  global.SN_ACTIONS = {
    init,
    mediaDelLettore,
    trascriviMedia,
    copyToClipboard,
    copySelection,
    testoCopiato,
    copyUrlToClipboard,
    copiaIndirizzoImmagine,
    scriviNegliAppunti,
    isAddress,
    cutSelection,
    prendiLaSelezioneDiAdesso,
    blobToDataUrl,
    blobDaDataUrl,
    pasteFromClipboard,
    pasteHistoryEntry,
    insertTextAtSelection,
    insertDictatedText,
    campoDellaDettatura,
    buildPasteItem,
    getClipboardHistory,
    pushClipboardEntry,
    requestImageDescription,
    descriptionToFilename,
    triggerExplainOrTranslate,
    triggerExplainDeep,
    schedulePrefetchExplain,
    buildInlineExplain,
    buildInlineExplainImage,
    leggiOrigine,
    scaricaImmagine,
    buildInlineExplainLink,
    SELETTORE_COLLEGAMENTO,
    indirizzoDelLink,
    nomeDelLink,
    // salva / condividi / cerca / immagini
    buildSavePayload,
    savePage,
    paginaSalvabile,
    passaAvanti,
    showSaveConfirm,
    saveLink,
    isDownloadableLink,
    downloadLink,
    copyImage,
    downloadImage,
    toggleFullscreen,
    shareCurrentPage,
    shareLink,
    shareMedia,
    condividiIndirizzo,
    searchTextOnWeb,
    apriInSchedaNuova,
    searchUrlFor,
    searchImageOnWeb,
    imageSearchUrlFor,
    indirizzoDellImmagine,
    // video / audio
    azioniDelMedia,
    downloadMedia,
    copyMediaUrl,
    mediaSrc,
    toggleMediaPlay,
    toggleMediaMute,
    toggleMediaLoop,
    toggleMediaControls,
    toggleMediaPip,
    mediaPipAvailable,
    isMediaInPip,
    isAudioEl,
    setMediaSpeed,
    takeScreenshot,
    takePartialScreenshot,
    transcribeRegion,
    transcribeImage,
    pickColor,
    tastoDestroSulContagocce,
    showPageQrCode,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
