// Le parole che il pavimento può leggere come nomi comuni accanto a «codice» («Codice Abbonamento», «Event code:»,
// #1834): le conosce il dizionario del correttore e non sono un servizio che manda codici d'accesso.
// Prove: tests/unit/pavimentoEtichetteMaiuscole.test.mjs.

'use strict';

const Dizionario = require('./dizionarioDiFilo');
const { SERVIZI } = require('../../shared/etichetteMaiuscole.js');

// Oltre, la chiamata al modello non aspetta il dizionario: le etichette incerte restano coperte.
const ATTESA_MAX_MS = 5000;
const RICORDATE_MAX = 20000;
const ricordate = new Map();

function entro(promessa, ms) {
  let timer;
  return Promise.race([promessa, new Promise((ok) => { timer = setTimeout(() => ok(null), ms); })]).finally(() => clearTimeout(timer));
}

async function chiedi(parole) {
  // La prima domanda fa partire il caricamento con la lingua del sistema, se l'avvio non è ancora arrivato lì.
  const subito = await Dizionario.sbagliate(parole);
  if (subito) return subito;
  await Dizionario.prepara();
  return Dizionario.sbagliate(parole);
}

/** Fra queste parole minuscole, i nomi comuni; quelle che il dizionario non ha potuto dire mancano. */
async function comuni(parole) {
  const nuove = parole.filter((p) => !ricordate.has(p));
  if (nuove.length) {
    let risposta = null;
    try { risposta = await entro(chiedi(nuove), ATTESA_MAX_MS); } catch (_) {}
    if (Array.isArray(risposta) && risposta.length === nuove.length) {
      if (ricordate.size + nuove.length > RICORDATE_MAX) ricordate.clear();
      nuove.forEach((p, i) => ricordate.set(p, !risposta[i] && !SERVIZI.has(p)));
    }
  }
  return parole.filter((p) => ricordate.get(p) === true);
}

module.exports = { comuni };
