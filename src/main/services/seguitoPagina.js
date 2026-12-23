// Una lettura fermata prima della fine della pagina (la scheda, o la vista nascosta) prende il seguito da una copia
// scaricata (#1307.5). Dove le due si attaccano lo decide pageText.js (`seguito`); cosa ne sa il modello,
// osservazioniPerModello.js. Prove: tests/unit/seguitoPagina.test.mjs e tests/leggi-pagina.spec.mjs.

'use strict';

/**
 * `scarica(url, wc)` → l'esito dello scaricamento; `attacca(prima, copia)` → il seguito, '' o null;
 * `continua(testo, da)` → vero se il pezzo da `da` sta tutto nella parte già letta; `attesa()` → ms.
 */
function crea({ scarica, attacca, continua, attesa }) {
  // La lettura tenuta per i pezzi dopo resta com'è: il suo seguito sta qui accanto, e si scarica una volta sola.
  const seguiti = new WeakMap();

  async function prendi(esito, wc, pericolo) {
    const senza = (seguitoMancato) => ({ ...esito, seguitoMancato });
    if (pericolo(esito.url)) return senza('rete');
    let copia = null;
    let resto = null;
    try {
      copia = await scarica(esito.url, wc);
      if (!copia.ok || pericolo(copia.url)) return senza('rete');
      // Il contorno sta in fondo al testo, ma nella pagina veniva prima del punto in cui la lettura si è fermata.
      resto = await attacca(esito.testo.slice(0, esito.finePrincipale || esito.testo.length), copia.testo);
    } catch (_) { return senza('rete'); }
    if (resto == null) return senza('diversa');
    if (!resto.trim()) return senza('finita');
    const prima = esito.testo ? `${esito.testo}\n` : '';
    return { ...esito, testo: prima + resto, seguitoDa: prima.length, scaricataInParte: !!copia.scaricataInParte };
  }

  // → la lettura con in coda il testo della copia (`seguitoDa`: da dove comincia), col perché non c'è (`seguitoMancato`),
  // o con `seguitoInArrivo`: un pezzo tutto nella parte già letta non tiene ferma la risposta oltre l'attesa.
  return async function conSeguito(esito, da, { wc = null, pericolo }) {
    if (!esito.ok || !esito.lettaInParte || esito.video) return esito;
    let s = seguiti.get(esito);
    if (!s) {
      s = { fatto: null, promessa: null };
      s.promessa = prendi(esito, wc, pericolo).then((x) => { s.fatto = x; });
      seguiti.set(esito, s);
    }
    if (!s.fatto) {
      let t = null;
      const basta = continua(esito.testo, da) ? [new Promise((ok) => { t = setTimeout(ok, attesa()); })] : [];
      await Promise.race([s.promessa, ...basta]);
      clearTimeout(t);
    }
    return s.fatto || { ...esito, seguitoInArrivo: true };
  };
}

module.exports = { crea };
