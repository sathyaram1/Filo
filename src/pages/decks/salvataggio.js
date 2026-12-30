// Salvataggio del mazzo aperto nella pagina dei mazzi: le modifiche in fila, ognuna sul mazzo salvato per ultimo e
// rifatta sul salvato se è andato avanti da un'altra strada (#1859.2). Non disegna: dice a decks.js com'è andata.

(function (global) {
  'use strict';

  const TENTATIVI = 5;

  // `mazzo()` legge il mazzo aperto, `imposta(d)` lo sostituisce: il mazzo resta di decks.js.
  function crea({ mazzo, imposta, send, MSG }) {
    let fila = Promise.resolve();
    const aperto = (id) => !!(mazzo() && mazzo().id === id);

    // `op(id)` gira dopo le modifiche già partite, sul mazzo aperto al clic anche se nel frattempo se n'è aperto un altro.
    // `quale`: un mazzo per nome, per «Rimetti» premuto con un altro mazzo davanti.
    function inCoda(op, quale = null) {
      const id = quale || (mazzo() && mazzo().id);
      const run = fila.then(() => (id ? op(id) : false));
      fila = run.catch(() => {});
      return run;
    }

    // Il mazzo che `res` porta diventa quello della pagina solo se è ancora lui quello aperto.
    function prendi(id, deck) {
      if (deck && deck.id === id && aperto(id)) imposta(deck);
    }

    // `change(mazzo) → mazzo nuovo`, lo stesso riferimento se non c'è niente da salvare. `esito`: 'salvato',
    // 'invariato', 'not_found', 'errore'; `riletto`: il mazzo salvato era più avanti di quello della pagina, che ora
    // lo mostra; `aperto`: il mazzo è ancora quello sullo schermo.
    async function salva(change, su = null) {
      let riletto = false;
      let quale = null;
      const esito = await inCoda(async (id) => {
        quale = id;
        let base = aperto(id) ? mazzo() : null;
        if (!base) {
          const r = await send({ type: MSG.DECKS_GET, id }).catch(() => null);
          if (!r || !r.ok) return (r && r.error) || 'errore';
          base = r.deck;
        }
        for (let i = 0; i < TENTATIVI; i++) {
          const next = change(base);
          if (!next || next === base) return 'invariato';
          const res = await send({ type: MSG.DECKS_UPDATE, deck: next, base: base.versione }).catch(() => null);
          if (res && res.deck && res.deck.id === id) { base = res.deck; prendi(id, res.deck); }
          if (res && res.ok) return 'salvato';
          if (!res || res.error !== 'conflict' || !res.deck) return (res && res.error) || 'errore';
          riletto = true;
        }
        return 'errore';
      }, su);
      return { esito: esito === false ? 'invariato' : esito, riletto, aperto: aperto(quale) };
    }

    return { inCoda, prendi, salva };
  }

  global.SN_DECK_SALVA = { crea };
})(typeof window !== 'undefined' ? window : globalThis);
