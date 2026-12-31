// Riconoscere un banner dei cookie e il suo «rifiuta» quando nessuna regola lo nomina: dalle parole, dai nomi, dalla forma.
// Solo giudizi, non preme e non nasconde: lo fa content/cookies.js, che lo vuole caricato prima di sé.
// Mai il nome di un sito.

(function (global) {
  'use strict';

  const CLICKABLE = 'button, a[role="button"], [role="button"], a, input[type="button"], input[type="submit"]';

  function flat(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }

  // Chromium non calcola lo stile di una parte che non disegna: chiederlo farebbe partire da qui gli sfondi che la CSP
  // della pagina vieta (shared/aStileFatto.js). Prima di ogni misura si passa di qui.
  function rendered(el) {
    try { return el.checkVisibility({ contentVisibilityAuto: true }); } catch (_) { return false; }
  }

  function pinned(el) {
    if (!rendered(el)) return false;
    try { const p = getComputedStyle(el).position; return p === 'fixed' || p === 'sticky'; } catch (_) { return false; }
  }

  // ─── il pulsante ────────────────────────────────────────────────────────────

  // Frasi di rifiuto (fallback testuale, multilingua) — usate SOLO dentro
  // contenitori che sembrano un banner cookie, per non premere pulsanti a caso.
  const REJECT_PHRASES = [
    'reject all', 'reject', 'decline all', 'decline', 'refuse all', 'refuse',
    'deny', 'rifiuta tutto', 'rifiuta', 'rifiuto', 'non accetto', 'continua senza accettare',
    'continue without accepting', 'tout refuser', 'refuser', 'ablehnen', 'alle ablehnen',
    'rechazar', 'rechazar todo', 'reject non-essential', 'only necessary', 'solo necessari',
    'non acconsento', 'do not consent',
  ];

  // «Rifiuta e abbonati» porta alla pagina dell'abbonamento: non è un rifiuto, è l'altra metà di un banner da nascondere.
  const NOT_A_REJECT = /(abbona|abbonati|subscri|abonn|suscri|assin|premium|paga|pay|acquista|compra|buy|accedi|login|log in|sign in|registr)/i;

  // I due controlli in testa scartano senza normalizzare i link che avvolgono un intero blocco (un post, una scheda).
  function isRejectText(el) {
    if (el.childElementCount > 3) return false;
    const raw = el.textContent || '';
    if (raw.length > 120) return false;
    const txt = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!txt || txt.length > 40) return false;
    if (!REJECT_PHRASES.some((p) => txt === p || txt.startsWith(p))) return false;
    return !NOT_A_REJECT.test(txt);
  }

  // Un «rifiuta» che porta a un'altra pagina non è il tasto del banner: premerlo porterebbe via l'utente.
  function leavesPage(a) {
    if (a.target === '_blank') return true;
    const href = (a.getAttribute('href') || '').trim();
    if (!href || href[0] === '#' || /^javascript:/i.test(href)) return false;
    try {
      const u = new URL(href, location.href);
      return u.origin !== location.origin || u.pathname !== location.pathname || u.search !== location.search;
    } catch (_) { return true; }
  }

  // ─── il contenitore ─────────────────────────────────────────────────────────

  // Container che hanno l'aria di un consenso cookie (per limitare il fallback).
  const CONSENT_HINT = /(cookie|consent|gdpr|cmp|privacy|consenso|cmpwrapper|didomi|onetrust|cybot|qc-cmp|sp_message|usercentrics|iubenda|truste)/i;

  // Le regole riconoscono un banner dalla forma, e la stessa forma porta anche l'avviso adblock o il limite di
  // articoli gratuiti: si nasconde solo un messaggio che parla di cookie o di consenso.
  const CONSENT_TEXT = /cookie|\bconsent\b|consenso|consentement|consentimiento|consentimento|einwilligung|zustimmung|toestemming|samtycke|samtykke|eväste/i;

  function textOf(el) {
    try { return (el && (el.innerText || el.textContent)) || ''; } catch (_) { return ''; }
  }

  function aboutConsent(el) { return CONSENT_TEXT.test(textOf(el)); }

  // Per premere «rifiuta» senza un nome che dica cos'è, «consenso» non basta: lo chiedono anche una firma, una chiamata
  // registrata o una visita medica, e lì il rifiuto arriva a una persona e non si riprende (#2800.1).
  const COOKIE_TEXT = /cookie|eväste/i;

  const LEVELS = 6;
  const SHAPE_TEXT_MAX = 400;

  // «Cookie policy» fra i collegamenti in fondo non fa un banner; dentro una frase sì («usiamo i <a>cookie</a>»).
  function looseLink(node) {
    const a = node.parentElement && node.parentElement.closest('a');
    if (!a || !leavesPage(a) || !a.parentElement) return false;
    return ![...a.parentElement.childNodes].some((n) => n.nodeType === 3 && /\p{L}+\s+\p{L}+/u.test(n.data));
  }

  // Un'app a tutto schermo è fissa anche lei: il banner che porta non parla per il «rifiuta» di una sua scheda.
  function inOtherBox(node, box, btn) {
    for (let p = node.parentElement; p && p !== box; p = p.parentElement) {
      if (p.contains(btn)) return false;
      if (pinned(p)) return true;
    }
    return false;
  }

  function saysCookies(box, btn) {
    const text = flat(textOf(box));
    if (text.length > SHAPE_TEXT_MAX || !COOKIE_TEXT.test(text)) return false;
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!COOKIE_TEXT.test(n.data) || n.parentElement.closest('script, style')) continue;
      if (!looseLink(n) && !inOtherBox(n, box, btn)) return true;
    }
    return false;
  }

  // Un banner fatto dal sito, con classi generate (#2800): una barra ferma sullo schermo, corta, che parla di cookie.
  // Si ferma al primo contenitore fisso: quello che c'è fuori è un'altra cosa.
  // Di un pulsante nascosto la forma non si può chiedere: bastano le parole, tanto lo si sorveglia e basta.
  function consentByShape(el) {
    const shape = rendered(el);
    let n = el.parentElement;
    for (let i = 0; i < LEVELS && n && n !== document.body; i++, n = n.parentElement) {
      if (shape && !pinned(n)) continue;
      if (saysCookies(n, el)) return true;
      if (shape && getComputedStyle(n).position === 'fixed') return false;
    }
    return false;
  }

  function looksLikeConsent(el) {
    let n = el;
    for (let i = 0; i < LEVELS && n && n !== document.body; i++) {
      const id = (n.id || '') + ' ' + (typeof n.className === 'string' ? n.className : '');
      if (CONSENT_HINT.test(id)) return true;
      n = n.parentElement;
    }
    return consentByShape(el);
  }

  // Il collegamento per riaprire le preferenze resta in pagina dopo la risposta, e la lista lo nomina: non è un banner,
  // né da nascondere né da contare (#1279.4). Per forma: un comando solo, senza una scritta fuori da lui.
  const REOPEN = [
    '.ot-sdk-show-settings', '#ot-sdk-btn', '.optanon-show-settings', '#cookie-law-info-again', '#cookie_hdr_showagain',
    '.cky-btn-revisit-wrapper', '.cmplz-manage-consent', '#CookiebotWidget', '.iubenda-tp-btn',
  ].join(',');

  function reopenLink(el) {
    try { if (el.matches(REOPEN)) return true; } catch (_) {}
    let text = '';
    try { text = flat(el.innerText); } catch (_) {}
    if (text.length > 60) return false;
    let btns = [];
    try { btns = el.matches(CLICKABLE) ? [el] : [...el.querySelectorAll(CLICKABLE)].slice(0, 2); } catch (_) {}
    if (btns.length !== 1) return false;
    let own = '';
    try { own = flat(btns[0].innerText); } catch (_) {}
    return own === text;
  }

  global.SN_COOKIE_RICONOSCI = { CLICKABLE, rendered, pinned, isRejectText, leavesPage, aboutConsent, looksLikeConsent, reopenLink };
})(typeof globalThis !== 'undefined' ? globalThis : self);
