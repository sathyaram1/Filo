// L'uscita di Filo aspetta il lavoro di `raccogli`, una volta sola. Non mette tetti: ogni attesa porta il suo.
// Prove: tests/unit/congedoUscita.test.mjs, tests/versioni-ritirate.spec.mjs.
'use strict';

// Ogni congedo, finito, richiama `app.quit()`: finché questo aspetta ferma anche le uscite chieste dagli altri, o il
// più svelto farebbe uscire Filo a metà del lavoro degli altri (#2120).
function trattieniUscita(app, raccogli) {
  let congedo = '';
  app.on('before-quit', (e) => {
    if (congedo === 'fatto') return;
    if (congedo === 'in corso') { e.preventDefault(); return; }
    const attese = raccogli().filter(Boolean);
    if (!attese.length) return;
    congedo = 'in corso';
    e.preventDefault();
    const esci = () => { congedo = 'fatto'; try { app.quit(); } catch (_) {} };
    Promise.allSettled(attese).then(esci);
  });
}

module.exports = { trattieniUscita };
