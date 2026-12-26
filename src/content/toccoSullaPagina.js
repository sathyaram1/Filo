// Il tocco dell'utente per la traduzione della pagina: quando ha premuto, e se da allora il sito ha cambiato schermata.
// Non decide cosa si traduce: lo decide translatePage.js, che chiede qui.
// Prove: tests/translate-page-riscritture.spec.mjs e tests/translate-page-aperture.spec.mjs.

(function (global) {
  'use strict';

  // Il testo che compare entro TOCCO_MS viene dal tocco: il tempo di chiedere la sezione alla rete, non quello di un sito
  // che si aggiorna da sé.
  const TOCCO_MS = 3000;
  let toccoAlle = 0;
  // Un gesto è uno solo dalla pressione al rilascio: il sito può cambiare schermata a metà, e conta quella di partenza.
  let premuto = false;
  let premutoInCampo = false;
  let entrati = new WeakSet();
  let schermata = null;
  const ascoltati = new WeakSet();

  function recente() { return Date.now() - toccoAlle <= TOCCO_MS; }

  const bersaglio = (e) => (e.composedPath && e.composedPath()[0]) || e.target;

  // I suggerimenti che compaiono mentre si scrive in un campo non sono una sezione aperta.
  function inUnCampo(e) {
    const el = bersaglio(e);
    if (!el || el.nodeType !== 1) return false;
    return el.isContentEditable || el.tagName === 'TEXTAREA'
      || (el.tagName === 'INPUT' && !/^(button|submit|reset|checkbox|radio|image|file|range|color)$/i.test(el.type));
  }

  // Trascinare la barra di scorrimento preme sulla pagina, ma non apre niente: conterebbe come tocco il testo che un sito
  // a scorrimento infinito aggiunge da sé.
  function suUnaBarra(e) {
    const el = bersaglio(e);
    if (!el || el.nodeType !== 1) return false;
    if (el === el.ownerDocument.documentElement) return e.clientX >= el.clientWidth || e.clientY >= el.clientHeight;
    if (el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth) return false;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left - el.clientLeft;
    const y = e.clientY - r.top - el.clientTop;
    return x < 0 || y < 0 || x >= el.clientWidth || y >= el.clientHeight;
  }

  // Lo stesso per i tasti che, senza niente di selezionato, fanno solo scorrere.
  function tastoCheScorre(e) {
    if (!/^(PageUp|PageDown|Home|End|ArrowUp|ArrowDown| )$/.test(e.key || '')) return false;
    const el = bersaglio(e);
    return !!el && (el.nodeType !== 1 || el === el.ownerDocument.body || el === el.ownerDocument.documentElement);
  }

  let avvisi = null;
  function tocco(e) {
    const tasto = e.type === 'keydown' || e.type === 'keyup';
    // Il tasto di fuga chiude, non apre: è quello con cui si esce dal menu.
    if (tasto && (e.key === 'Escape' || e.key === 'Esc')) return;
    const preme = e.type === 'pointerdown' || e.type === 'keydown';
    // Il tasto destro apre il menu, non una sezione.
    if (preme && (e.repeat || (e.type === 'pointerdown' && e.button !== 0))) return;
    avvisi.mosso();
    // Un clic fabbricato dal sito non apre niente per l'utente, e tradurre si paga.
    if (!global.SN_FILO_UI?.gestoVero(e)) return;
    if ((tasto && tastoCheScorre(e)) || (e.type === 'pointerdown' && suUnaBarra(e))) return;
    if (preme || !premuto) {
      if (!recente()) entrati = new WeakSet();
      avvisi.inizio();
    }
    const campo = inUnCampo(e);
    if (preme) { premuto = true; premutoInCampo = campo; }
    else if (tasto || e.detail > 0) premuto = false;
    // Il dito che si posa può voler solo scorrere: vale il clic che segue.
    if (e.type === 'pointerdown' && e.pointerType === 'touch') return;
    // Un pannello aperto alla pressione che sposta il cursore in un suo campo riceve lì il rilascio: resta un'apertura.
    if (!campo) toccoAlle = Date.now();
    else if (e.type !== 'keyup' || premutoInCampo) toccoAlle = 0;
    avvisi.tocco();
  }

  // La pressione e non solo il clic: molti menu e pannelli si scrivono quando il tasto scende (#1290.7). Sulla finestra,
  // per arrivare prima del sito.
  function ascolta(win) {
    if (!win || ascoltati.has(win)) return;
    ascoltati.add(win);
    for (const t of ['pointerdown', 'keydown', 'click', 'keyup']) {
      try { win.addEventListener(t, tocco, true); } catch (_) {}
    }
  }

  // `mosso`: qualcosa può essersi aperto; `inizio`: comincia un tocco dell'utente, prima che valga; `tocco`: vale.
  function avvia(quando) {
    if (!avvisi) ascolta(window);
    avvisi = quando;
  }

  // Un nodo che il sito ha aggiunto a un tocco (vedi puntaNellaPagina).
  function entrato(n) { if (recente()) entrati.add(n); }

  // Un'ancora punta a un pezzo che c'era già. Un «#inbox» che non punta a niente, o a qualcosa scritto adesso, è il nome
  // di una schermata.
  function puntaNellaPagina(hash) {
    if (!hash || hash === '#' || hash === '#!' || hash === '#top') return true;
    let nome = hash.slice(1);
    try { nome = decodeURIComponent(nome); } catch (_) {}
    for (let su = document.getElementById(nome) || document.getElementsByName(nome)[0]; su; su = su.parentElement) {
      if (entrati.has(su)) return false;
      if (su === document.documentElement) return true;
    }
    return false;
  }

  function adesso() {
    const { pathname, search, hash } = location;
    return { pagina: pathname + search, hash, ancora: puntaNellaPagina(hash) };
  }

  // La schermata di adesso è quella tradotta. Un sito che cambia indirizzo senza ricaricare, anche solo dopo «?» o «#»,
  // mostra un'altra pagina, che costa come una pagina: la offre il menu (#1290.7).
  function fissaSchermata() { schermata = adesso(); }
  function stessaSchermata() {
    if (!schermata) return false;
    const ora = adesso();
    return ora.pagina === schermata.pagina && (ora.hash === schermata.hash || (ora.ancora && schermata.ancora));
  }

  global.SN_TOCCO_PAGINA = { avvia, ascolta, recente, entrato, fissaSchermata, stessaSchermata };
})(typeof globalThis !== 'undefined' ? globalThis : self);
