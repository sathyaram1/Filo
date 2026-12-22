// «L'utente sta leggendo questa pagina?», e allora le spiegazioni che probabilmente chiederà si preparano insieme, una
// volta per indirizzo. La carica spiega.js al primo scorrimento; cosa si spiega lo sceglie il modello
// (src/main/services/spiegazioniPagina.js). Prove: tests/unit/spiegaPagina.test.mjs, tests/spiega-pagina.spec.mjs.

(function (global) {
  'use strict';

  const { ACTIONS } = global.SN_CONST;
  const { MSG } = global.SN_MSG;

  // Chi legge resta e scorre: venti secondi con la pagina davanti e due scorrimenti suoi in momenti diversi. Chi apre,
  // dà un'occhiata e torna indietro non paga niente.
  const LETTURA_MS = 20 * 1000;
  const SCORRIMENTI = 2;
  const STACCO_MS = 1500;
  // Come in spiegazioniPagina.js: sotto non si chiede, oltre non si manda.
  const TESTO_MIN = 1500;
  const TESTO_MAX = 12000;

  const unaRiga = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const compatta = (t) => String(t || '').replace(/\s+/g, '').toLowerCase();
  // Un doppio clic prende anche lo spazio dopo, un trascinamento la virgola accanto.
  const termine = (t) => unaRiga(t).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').toLowerCase();
  const adesso = () => performance.now();
  const paginaDiAdesso = () => location.href.split('#')[0];

  let deps = null;
  let stato = null; // la lettura della pagina di adesso
  let timer = null;

  const nuova = (pagina) => ({ pagina, letti: 0, da: document.hidden ? null : adesso(), scorrimenti: 0, ultimo: -Infinity, chiesta: false, voci: null, testo: '' });
  // Un'app di una pagina sola cambia indirizzo senza ricaricarsi: è un'altra lettura, e le voci di prima non valgono.
  function lettura() {
    const qui = paginaDiAdesso();
    if (!stato || stato.pagina !== qui) stato = nuova(qui);
    return stato;
  }
  const tempoDavanti = (s) => s.letti + (s.da === null ? 0 : adesso() - s.da);
  const permesso = () => deps.spiegaPagina() && !deps.isBlocked() && !deps.isIncognito();

  function valuta() {
    clearTimeout(timer);
    const s = lettura();
    if (s.chiesta || s.scorrimenti < SCORRIMENTI || document.hidden || !permesso()) return;
    const manca = LETTURA_MS - tempoDavanti(s);
    if (manca > 0) { timer = setTimeout(valuta, manca + 20); return; }
    s.chiesta = true;
    prepara(s);
  }

  function suScorrimento(e) {
    const s = lettura();
    if (s.chiesta || adesso() - s.ultimo < STACCO_MS) return;
    // Lo scorrimento di uno script non è una lettura.
    if (!global.SN_SCORRIMENTO_DA_GESTO?.daGesto(e.target)) return;
    s.ultimo = adesso();
    s.scorrimenti += 1;
    valuta();
  }

  function suVisibilita() {
    const s = lettura();
    if (document.hidden) {
      if (s.da !== null) s.letti += adesso() - s.da;
      s.da = null;
      clearTimeout(timer);
    } else if (s.da === null) { s.da = adesso(); valuta(); }
  }

  function testoDellaPagina() {
    let testo = '';
    for (const n of global.SN_EXTRACT.extractMainTextNodes()) {
      if (testo.length + n.text.length > TESTO_MAX) break;
      testo += `${testo ? '\n' : ''}${n.text}`;
    }
    return testo;
  }

  async function prepara(s) {
    try {
      const testo = testoDellaPagina();
      if (testo.length < TESTO_MIN) return;
      const r = await chrome.runtime.sendMessage({
        type: MSG.AI_REQUEST, action: ACTIONS.EXPLAIN_PAGE, payload: { titolo: document.title, testo }, parteDiUnUso: true,
      });
      if (!r || !r.ok || !Array.isArray(r.voci)) return;
      s.testo = compatta(testo);
      s.voci = new Map(r.voci.map((v) => [termine(v.t), v.s]));
    } catch (_) { /* si spiega alla selezione, come senza */ }
  }

  // La spiegazione già pronta di questa selezione, o ''. La sua frase deve stare nel testo che il modello ha letto: in
  // un pezzo arrivato dopo la stessa parola può voler dire altro.
  function per(sel) {
    if (!deps || !deps.spiegaPagina()) return '';
    const s = lettura();
    const spiegazione = s.voci && s.voci.get(termine(sel.selection));
    if (!spiegazione) return '';
    const frase = compatta(sel.sentence);
    return frase && s.testo.includes(frase) ? spiegazione : '';
  }

  // `primo`: lo scorrimento che ha fatto caricare questo modulo conta come gli altri.
  function avvia(d, primo = null) {
    if (deps) return;
    deps = d;
    lettura();
    window.addEventListener('scroll', suScorrimento, { capture: true, passive: true });
    document.addEventListener('visibilitychange', suVisibilita);
    if (primo) suScorrimento(primo);
  }

  global.SN_SPIEGA_PAGINA = { avvia, per, LETTURA_MS, SCORRIMENTI, STACCO_MS, TESTO_MIN, TESTO_MAX };
})(typeof globalThis !== 'undefined' ? globalThis : self);
