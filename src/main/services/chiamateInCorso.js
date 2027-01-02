// Le chiamate ai modelli aperte adesso, da qualunque funzione di Filo. Le conta chi parla col fornitore
// (providers/openrouter.js), le legge chi deve sapere se Filo sta lavorando (src/main/impedimentiAggiornamento.js).
'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const Lavori = require('./lavoriInCorso');

// Fra una chiamata e la successiva dello stesso lavoro (un clic in pagina, un comando) passano secondi.
const PAUSA_FRA_DUE_MS = 60 * 1000;

const aperte = new Set(); // { lavoro }: l'id del lavoro che l'ha fatta, o null
let ultimaFine = -Infinity;

// Le domande che Filo fa per sapere se può chiudersi non sono un lavoro.
const senzaConto = new AsyncLocalStorage();
const nonContare = (fn) => senzaConto.run(true, fn);

function segui(fn) {
  return function seguita(...args) {
    if (senzaConto.getStore()) return fn.apply(this, args);
    const di = Lavori.mio();
    const questa = { lavoro: di ? di.id : null };
    const fine = () => { aperte.delete(questa); ultimaFine = Date.now(); };
    aperte.add(questa);
    let esito;
    try { esito = fn.apply(this, args); } catch (e) { fine(); throw e; }
    return Promise.resolve(esito).finally(fine);
  };
}

const alLavoro = (ora = Date.now()) => aperte.size > 0 || ora - ultimaFine < PAUSA_FRA_DUE_MS;
// Le chiamate che nessun lavoro dell'elenco racconta già; `tranne`: quelle del lavoro che chiede.
function senzaNome(tranne = null) {
  const detti = new Set([tranne, ...Lavori.tutti().map((l) => l.id)]);
  return [...aperte].some((c) => !c.lavoro || !detti.has(c.lavoro));
}

module.exports = { segui, nonContare, alLavoro, senzaNome, PAUSA_FRA_DUE_MS };
