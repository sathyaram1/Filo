// L'ordine del manutentore (SPEC-MANUTENTORE § 3): i numeri dei feedback (e gli id dei compiti) da accendere, nell'ordine
// dato. Logica pura per Gestione → Automazioni e scripts/manutentore.mjs; l'ultima parola resta al server. Prove:
// tests/unit/manutentore.test.mjs. Vuole SN_FB_ATTESE (feedbackAttese.js) caricato prima.

(function (global) {
  'use strict';

  // Lo stesso tetto del server (functions/src/routine/manutentoreRegole.js, ORDINE_MAX, #2823): oltre si rifiuta col numero.
  const ORDINE_MAX = 200;

  const NUMERO_RE = /^#?[1-9]\d{0,6}(?:\.[1-9]\d{0,3})?$/;
  const numeroDi = (v) => (NUMERO_RE.test(String(v || '').trim()) ? String(v).trim().replace(/^#/, '') : '');
  // Un compito senza feedback nell'ordine (#2269): il suo id, come lo dà il comando `compito`.
  const eCompito = (v) => global.SN_FB_ATTESE.eCompito(v);
  /** Un numero di feedback senza «#», o l'id di un compito (`C-12`, anche scritto `c-12`); '' se non è né l'uno né l'altro. PURA. */
  const voceDi = (v) => (eCompito(String(v || '').trim().toUpperCase()) ? String(v).trim().toUpperCase() : numeroDi(v));

  /**
   * «812, #815,C-12,815.2» → { ok, numeri } senza doppioni nell'ordine dato, o { ok:false, motivo }: numeri di feedback e,
   * con `compiti`, id di compiti (#2269; l'ordine sì, un pacchetto no). PURA.
   */
  function leggiOrdine(testo, { compiti = true } = {}) {
    const pezzi = String(testo || '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
    if (!pezzi.length) return { ok: false, motivo: 'accendi vuole i numeri in ordine (accendi 812,C-12,815) o --niente per svuotare l\'ordine' };
    const voce = (x) => (compiti ? voceDi(x) : numeroDi(x));
    const storti = pezzi.filter((x) => !voce(x));
    if (storti.length) return { ok: false, motivo: `non sono numeri di feedback${compiti ? ' né id di compiti (C-12)' : ''}: ${storti.slice(0, 5).join(', ')}` };
    const numeri = [...new Set(pezzi.map(voce))];
    if (numeri.length > ORDINE_MAX) return { ok: false, motivo: `${numeri.length} numeri, il massimo è ${ORDINE_MAX}` };
    return { ok: true, numeri };
  }

  global.SN_MANUTENTORE_ORDINE = Object.freeze({ ORDINE_MAX, leggiOrdine, voceDi });
})(typeof globalThis !== 'undefined' ? globalThis : this);
