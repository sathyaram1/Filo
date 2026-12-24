// Le risposte a una domanda che aspettano la fine della manutenzione del server (#2825): lo dice sotto la domanda, e
// rimette nel campo il testo di quelle che il server poi rifiuta. La coda sta nel main (services/rispostePendenti.js).

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const T = {
    inAttesa: MSG.DOMANDE_IN_ATTESA || 'domande_in_attesa',
    finita: MSG.DOMANDA_ATTESA_FINITA || 'domanda_attesa_finita',
  };
  const ASPETTA = 'Il server è in manutenzione: la risposta parte da sola appena torna.';

  /** `bozza(id)` e `scriviBozza(id, testo)` sono il campo della domanda; `partita(id)` rilegge l'elenco. */
  function crea({ chiedi, avvisi, bozza, scriviBozza, partita, ridisegna }) {
    // A parte dagli altri avvisi, che se ne vanno aprendo un'altra domanda: questi valgono finché la risposta aspetta.
    const attese = new Map();

    function aspetta(id) { avvisi.delete(id); attese.set(id, { testo: ASPETTA, tipo: '' }); }

    function rifiutata({ id, testo, errore }) {
      const ora = bozza(id);
      // Quello che l'owner sta scrivendo adesso non si tocca: il testo tornato si aggiunge sotto.
      if (testo && !ora.includes(testo)) scriviBozza(id, [ora.trimEnd(), testo].filter(Boolean).join('\n'));
      attese.set(id, { testo: `Non riuscito: ${errore || 'il server l’ha rifiutata'}`, tipo: 'err' });
      chiedi({ type: T.inAttesa, ripresa: id });
    }

    async function leggi() {
      const r = await chiedi({ type: T.inAttesa });
      if (!r.ok || !Array.isArray(r.voci) || !r.voci.length) return;
      for (const v of r.voci) { if (v.errore) rifiutata(v); else aspetta(v.id); }
      ridisegna();
    }

    if (window.chrome && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((m) => {
        if (!m || m.type !== T.finita || !m.id) return;
        if (m.ok) { attese.delete(m.id); avvisi.set(m.id, { testo: 'Mandata.', tipo: 'ok' }); partita(m.id); } else rifiutata(m);
        ridisegna();
      });
    }
    leggi();
    return {
      aspetta,
      avviso: (id) => attese.get(id) || null,
      /** Chi riscrive toglie l'errore; una risposta arrivata per un'altra strada toglie anche l'attesa. */
      togli(id, { soloErrore = false } = {}) {
        if (!soloErrore || (attese.get(id) || {}).tipo === 'err') attese.delete(id);
      },
    };
  }

  window.SN_MG_DOMANDE_IN_ATTESA = { crea };
})();
