// Salvataggio del mazzo aperto nella pagina dei mazzi: le modifiche in fila, ognuna sul mazzo salvato per ultimo e
// rifatta sul salvato se è andato avanti da un'altra strada (#1859.2). Non disegna: dice a decks.js com'è andata.

(function (global) {
  'use strict';

  const TENTATIVI = 5;

  // `mazzo()` legge il mazzo aperto, `imposta(d)` lo sostituisce: il mazzo resta di decks.js.
  function crea({ mazzo, imposta, send, MSG }) {
    let fila = Promise.resolve();

    // `op` gira dopo le modifiche già partite, e solo se il mazzo aperto è ancora quello del clic; se no dà false.
    function inCoda(op) {
      const id = mazzo() && mazzo().id;
      const run = fila.then(() => (id && mazzo() && mazzo().id === id ? op() : false));
      fila = run.catch(() => {});
      return run;
    }

    // `change(mazzo) → mazzo nuovo`, lo stesso riferimento se non c'è niente da salvare. `esito`: 'salvato',
    // 'invariato', 'altrove' (aperto un altro mazzo), 'not_found', 'errore'; `riletto`: il mazzo salvato era più avanti
    // di quello della pagina, che ora lo mostra.
    async function salva(change) {
      let riletto = false;
      const esito = await inCoda(async () => {
        for (let i = 0; i < TENTATIVI; i++) {
          const prima = mazzo();
          const next = change(prima);
          if (!next || next === prima) return riletto ? 'riletto' : 'invariato';
          const res = await send({ type: MSG.DECKS_UPDATE, deck: next, base: prima.versione }).catch(() => null);
          if (!mazzo() || (res && res.deck && res.deck.id !== mazzo().id)) return 'altrove';
          if (res && res.deck) imposta(res.deck);
          if (res && res.ok) return 'salvato';
          if (!res || res.error !== 'conflict') return (res && res.error) || 'errore';
          riletto = true;
        }
        return 'errore';
      });
      if (esito === false) return 'altrove';
      return esito === 'errore' && riletto ? 'errore-riletto' : esito;
    }

    return { inCoda, salva };
  }

  global.SN_DECK_SALVA = { crea };
})(typeof window !== 'undefined' ? window : globalThis);
