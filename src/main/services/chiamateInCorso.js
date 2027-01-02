// Le chiamate ai modelli aperte adesso, da qualunque funzione di Filo. Le conta chi parla col fornitore
// (providers/openrouter.js), le legge chi deve sapere se Filo sta lavorando (src/main/impedimentiAggiornamento.js).
'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');

// Fra una chiamata e la successiva dello stesso lavoro (un clic in pagina, un comando) passano secondi.
const PAUSA_FRA_DUE_MS = 60 * 1000;

let aperte = 0;
let ultimaFine = -Infinity;

function fine() {
  aperte = Math.max(0, aperte - 1);
  ultimaFine = Date.now();
}

// Le domande che Filo fa per sapere se può chiudersi non sono un lavoro.
const senzaConto = new AsyncLocalStorage();
const nonContare = (fn) => senzaConto.run(true, fn);

function segui(fn) {
  return function seguita(...args) {
    if (senzaConto.getStore()) return fn.apply(this, args);
    aperte++;
    let esito;
    try { esito = fn.apply(this, args); } catch (e) { fine(); throw e; }
    return Promise.resolve(esito).finally(fine);
  };
}

const alLavoro = (ora = Date.now()) => aperte > 0 || ora - ultimaFine < PAUSA_FRA_DUE_MS;
const inCorso = () => aperte > 0;

module.exports = { segui, nonContare, alLavoro, inCorso, PAUSA_FRA_DUE_MS };
