// Le chiamate partite da un gesto dell'utente (#3148 § 6.3): in modalità leggera una funzione spenta, chiesta di
// persona, parte lo stesso. Il segno segue le attese del main (AsyncLocalStorage); chi parte da solo non lo porta.
// Regola: tests/unit/suRichiesta.test.mjs.

const { AsyncLocalStorage } = require('node:async_hooks');

const segno = new AsyncLocalStorage();

function suRichiesta(fn) { return segno.run(true, fn); }
function richiesta() { return segno.getStore() === true; }

module.exports = { suRichiesta, richiesta };
