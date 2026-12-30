// Lo strato dei riquadri sopra un sito (#1509.1), lato disegno: apre il riquadro che il content script della pagina ha
// chiesto, dice al main cosa c'è aperto (posa e tastiera) e rigira alla pagina i gesti del vuoto. Gira solo lì.
// Regole: patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md

(function (global) {
  'use strict';

  const S = global.SN_STRATO_RIQUADRI;
  if (!S) return;
  // L'Aiuto non c'è: Esc non lo chiude, nemmeno quando stava nella pagina, e sulla pagina sotto il tasto resta suo.
  const RADICI = '.sn-fb-overlay, .sn-editbox-overlay, .sn-rt-overlay, .sn-tr-overlay, .sn-popup';
  const MODALI = '.sn-fb-overlay, .sn-editbox-overlay, .sn-rt-overlay, .sn-tr-overlay';

  // La pagina sotto, per il feedback e le bozze: la manda il main con ogni apertura.
  global.SN_PAGINA_SOTTO = S.pagina || null;

  // Le misure arrivano al documento un attimo dopo che il main le ha date alla vista: il riquadro le aspetta.
  function misure(m) {
    return new Promise((fatto) => {
      if (!m) { fatto(); return; }
      const fine = Date.now() + 1000;
      const guarda = () => {
        if ((innerWidth === m.w && innerHeight === m.h) || Date.now() > fine) fatto();
        else requestAnimationFrame(guarda);
      };
      guarda();
    });
  }

  S.onApri((d) => {
    if (!d || typeof d !== 'object') return;
    misure(d.misura).then(() => apri(d));
  });

  function apri(d) {
    if (d.pagina) global.SN_PAGINA_SOTTO = d.pagina;
    const dati = d.dati || {};
    if (d.tipo === 'feedback') global.SN_FEEDBACK_UI?.open({ testo: String(dati.testo || '') });
    else if (d.tipo === 'redteam') global.SN_REDTEAM_ATTACK_UI?.open();
    else if (d.tipo === 'modifica') {
      global.SN_EDITBOX?.openEditBox(String(dati.testo || ''), {
        sostituisci: (testo) => S.inPagina({ id: d.id, cosa: 'sostituisci', testo: String(testo) }),
      });
    } else if (d.tipo === 'risposta') {
      global.SN_POPUP?.openStreaming({
        action: dati.action, payload: dati.payload || {}, anchor: dati.anchor || undefined, title: dati.title || '',
        seguito: typeof dati.seguito === 'string' ? dati.seguito : '',
      });
    } else if (d.tipo === 'trascrizione') {
      if (dati.dataUrl) global.SN_TRASCRIZIONE?.apri({ dataUrl: dati.dataUrl, rect: dati.rect || null });
    } else if (d.tipo === 'aiuto') {
      const SB = global.SN_SIDEBAR;
      // Il campo da valutare resta nella pagina sotto: qui arriva il suo testo e il numero con cui chiederle il resto.
      if (dati.valuta) SB?.valuta({ campo: { sotto: String(dati.valuta.campo) }, testo: String(dati.valuta.testo || ''), blocchi: !!dati.valuta.blocchi });
      else SB?.open(dati.invocazione || undefined);
      if (dati.allegati) Promise.resolve(SB?.allegaDaFuori?.(dati.allegati)).catch(() => {});
    }
    // Detto anche se non cambia niente (l'Aiuto già aperto): è il segnale al main che il riquadro c'è, e la tastiera
    // trattenuta dalla richiesta passa a lui invece di tornare al sito dopo secondi.
    detto = '';
    riferisci();
  }

  // Dalla pagina sotto al suo Aiuto, che sta qui (#1509.3).
  S.onAiuto?.((d) => global.SN_SIDEBAR?.dallaPagina?.(d));

  S.onAddio?.(() => global.SN_FEEDBACK_UI?.paginaVia());

  // Esc premuto sulla pagina: si chiude il riquadro più in alto, come se il tasto fosse arrivato qui.
  S.onEsc(() => {
    const radici = [...document.querySelectorAll(RADICI)].filter(visibile);
    if (!radici.length) return;
    const z = (el) => Number.parseInt(getComputedStyle(el).zIndex, 10) || 0;
    const cima = radici.reduce((a, b) => (z(b) >= z(a) ? b : a));
    const bersaglio = cima.contains(document.activeElement) ? document.activeElement : cima;
    bersaglio.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true, cancelable: true }));
  });

  function visibile(el) {
    if (!el || !el.isConnected) return false;
    try { if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) return false; } catch (_) {}
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  // Disegnato da noi e a schermo: un pezzo in cima al documento, o qualcosa dentro di lui (la pila degli avvisi).
  function aSchermo(el) {
    if (visibile(el)) return true;
    for (const c of el.querySelectorAll('*')) if (visibile(c)) return true;
    return false;
  }

  // La zona dove c'è qualcosa (#1509.3): fuori dalla sua cornice la pagina riceve i gesti veri, trascinamenti e file
  // compresi, che il vuoto non sa rigirare. È l'unione delle scatole dei pezzi in cima al documento; un pezzo senza
  // scatola sua (il menu, nell'ombra) si posa dove vuole, e allora la zona è la scheda intera (null). Il margine tiene
  // dentro l'ombra dei riquadri.
  const MARGINE = 32;
  const IGNORATI = /^(HEAD|BODY|SCRIPT|STYLE|LINK|META|TEMPLATE)$/;
  // Le scatole dei pezzi, senza margine: un trascinamento che dalla pagina arriva sopra uno di loro rimette lo strato.
  const SCATOLE_MAX = 50;
  let scatole = [];
  function zona() {
    let u = null;
    scatole = [];
    const aggiungi = (r) => {
      if (!(r.width > 0 && r.height > 0)) return;
      if (scatole.length < SCATOLE_MAX) scatole.push({ x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) });
      u = u ? { l: Math.min(u.l, r.left), t: Math.min(u.t, r.top), r: Math.max(u.r, r.right), b: Math.max(u.b, r.bottom) }
        : { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    for (const el of [...document.documentElement.children, ...(document.body ? document.body.children : [])]) {
      if (IGNORATI.test(el.tagName)) continue;
      const display = getComputedStyle(el).display;
      if (display === 'none') continue;
      if (display === 'contents') {
        if (el.firstChild || global.SN_FILO_UI?.ombraDi?.(el)) { scatole = []; return null; }
        continue;
      }
      if (visibile(el)) { aggiungi(el.getBoundingClientRect()); continue; }
      for (const c of el.querySelectorAll('*')) if (visibile(c)) aggiungi(c.getBoundingClientRect());
    }
    if (!u) return null;
    const x = Math.max(0, Math.floor(u.l - MARGINE));
    const y = Math.max(0, Math.floor(u.t - MARGINE));
    return { x, y, width: Math.min(innerWidth, Math.ceil(u.r + MARGINE)) - x, height: Math.min(innerHeight, Math.ceil(u.b + MARGINE)) - y };
  }

  let detto = '';
  function riferisci() {
    const pezzi = [...document.documentElement.children].filter((el) => el !== document.head && el !== document.body);
    const aperti = pezzi.filter(aSchermo).length;
    const riquadri = [...document.querySelectorAll(RADICI)].filter(visibile).length;
    const modale = [...document.querySelectorAll(MODALI)].some(visibile);
    // Un Aiuto nascosto mentre Filo risponde tiene vivo lo strato: la risposta resta da aprire.
    const aiuto = !!global.SN_SIDEBAR?.isOpen?.();
    const z = zona();
    const firma = `${aperti}|${riquadri}|${modale}|${aiuto}|${z ? `${z.x},${z.y},${z.width},${z.height}` : ''}|${scatole.map((r) => `${r.x},${r.y},${r.width},${r.height}`).join(';')}`;
    if (firma === detto) return;
    detto = firma;
    S.stato({ aperti, riquadri, modale, aiuto, zona: z, scatole });
  }
  let inCoda = false;
  const presto = () => {
    if (inCoda) return;
    inCoda = true;
    requestAnimationFrame(() => { inCoda = false; riferisci(); });
  };
  new MutationObserver(presto).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
  // Un'animazione che finisce (la chiusura di un avviso) non muta niente: si ricontrolla anche dopo.
  document.addEventListener('animationend', presto, true);
  document.addEventListener('transitionend', presto, true);
  window.addEventListener('resize', presto);

  // Fuori dai riquadri lo strato è della pagina sotto: clic, rotella e trascinamenti le tornano (src/renderer/vuoto.js).
  try {
    require('../renderer/vuoto.js');
    const V = global.SN_VUOTO || (global.window && global.window.SN_VUOTO);
    V?.collega({
      inoltra: (g) => S.inoltra(g),
      onCursore: (fn) => S.onCursore(fn),
      // Alla pagina sotto torna solo un gesto vero: i suoi clic sono veri anche per lei.
      proprio: (e) => {
        if (!e.isTrusted || document.querySelector(MODALI)) return true;
        const t = e.target;
        return !!t && t !== document.documentElement && t !== document.body;
      },
      // Uscire dalla cornice dentro la scheda è entrare nella pagina, che da lì riceve i gesti veri.
      versoLaPagina: (e) => e.clientX > 0 && e.clientY > 0 && e.clientX < innerWidth - 1 && e.clientY < innerHeight - 1,
      lasciaPassare: () => S.lasciaPassare(),
    });
  } catch (e) { console.error('[Filo riquadri] vuoto', e); }

  riferisci();
})(typeof globalThis !== 'undefined' ? globalThis : self);
