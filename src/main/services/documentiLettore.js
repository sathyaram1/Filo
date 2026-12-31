// Chi legge il testo dei documenti: un processo a parte (documentiLettoreFiglio.js) quando c'è, il processo stesso
// altrimenti (unit test, Electron che non lo avvia). Uno per l'indice e gli archivi, uno per ciò che l'utente ha appena
// chiesto (chat, schede, nomi dei file), che così non aspetta l'indice. Le regole del testo: documentiTesto.js.

'use strict';

const path = require('node:path');

// Una bolletta si legge in decimi di secondo, un PDF di quaranta pagine in qualche secondo: oltre, il file è
// costruito male o il lettore è bloccato.
const TEMPO_MAX_MS = 45_000;
// Il lettore si spegne da sé quando non serve: pdf.js tiene memoria anche a riposo.
const RIPOSO_MS = 60_000;

const niente = (altro = {}) => ({ testo: '', pagine: 0, vuoto: false, errore: 'illeggibile', ...altro });

function lettore({ tempoMs = TEMPO_MAX_MS } = {}) {
  let figlio = null;
  let senzaFiglio = false;
  let riposo = null;
  let prossimo = 1;
  // Uno alla volta, e il tempo di ognuno parte quando tocca a lui: chi è in coda dietro un file lento non scade.
  const coda = [];
  let inCorso = null;

  function avvia() {
    let utilityProcess;
    try { ({ utilityProcess } = require('electron')); } catch (_) { utilityProcess = null; }
    if (!utilityProcess || typeof utilityProcess.fork !== 'function') { senzaFiglio = true; return null; }
    try {
      const f = utilityProcess.fork(path.join(__dirname, 'documentiLettoreFiglio.js'), [], { serviceName: 'Filo · lettura documenti' });
      f.on('message', (msg) => { if (inCorso && msg && msg.id === inCorso.id) chiudi(msg.r || niente()); });
      f.on('exit', () => { if (figlio === f) { figlio = null; chiudi(niente()); } });
      return f;
    } catch (_) {
      senzaFiglio = true;
      return null;
    }
  }

  function spegni() {
    const f = figlio;
    figlio = null;
    try { if (f) f.kill(); } catch (_) {}
  }

  // Il documento in corso ha il suo esito: tocca al prossimo.
  function chiudi(r) {
    const a = inCorso;
    if (!a) return;
    inCorso = null;
    clearTimeout(a.timer);
    a.resolve(r);
    avanti();
  }

  function avanti() {
    if (inCorso || !coda.length) return;
    if (!senzaFiglio && !figlio) figlio = avvia();
    inCorso = coda.shift();
    const a = inCorso;
    if (!figlio) {
      require('./documentiTesto').estrai(a.percorso, a.misure).then(chiudi, () => chiudi(niente()));
      return;
    }
    clearTimeout(riposo);
    riposo = setTimeout(() => { if (!inCorso) spegni(); }, Math.max(RIPOSO_MS, tempoMs + 1));
    if (riposo.unref) riposo.unref();
    // Fermo su questo file: il prossimo riparte da un lettore nuovo.
    a.timer = setTimeout(() => { spegni(); chiudi(niente({ scaduto: true })); }, tempoMs);
    try { figlio.postMessage({ id: a.id, percorso: a.percorso, misure: a.misure }); } catch (_) { spegni(); chiudi(niente()); }
  }

  /** Il testo di un documento: gli esiti di documentiTesto.js, più `scaduto`. Non rifiuta mai. */
  const estrai = (percorso, misure = {}) => new Promise((resolve) => {
    coda.push({ id: prossimo++, percorso: String(percorso), misure, resolve, timer: null });
    avanti();
  });

  function ferma() {
    clearTimeout(riposo);
    for (const a of coda.splice(0)) a.resolve(niente());
    spegni();
    chiudi(niente());
  }

  return { estrai, ferma };
}

const sfondo = lettore();
const subito = lettore();

module.exports = {
  estrai: sfondo.estrai,
  estraiSubito: subito.estrai,
  ferma: () => { sfondo.ferma(); subito.ferma(); },
  lettore, TEMPO_MAX_MS,
};
