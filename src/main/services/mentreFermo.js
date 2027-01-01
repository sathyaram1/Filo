// Un lavoro che gira finché l'utente non torna: la riflessione (#3450) e la lettura del disco (#4270) si fermano con la
// stessa regola.
'use strict';

// Più spesso del giro che li fa partire: chi torna non deve accorgersi di niente.
const VEGLIA_MS = 1000;
const TORNATO_S = 5;

/** `fn(segnale)` finché `fermo()` non dice che qualcuno c'è, o `basta()` che non è più il momento. */
async function mentreFermo(fn, { fermo, basta = () => false }) {
  const stop = new AbortController();
  const veglia = setInterval(() => { try { if (fermo() < TORNATO_S || basta()) stop.abort(); } catch (_) { /* senza risposta si riguarda fra un secondo */ } }, VEGLIA_MS);
  try { return await fn(stop.signal); } finally { clearInterval(veglia); }
}

module.exports = { mentreFermo };
