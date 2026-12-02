// Un testo da ricopiare dentro le virgolette di `--guasto "…"` e nelle note: una regola sola per tutti gli strumenti.
// Non sa da dove viene il testo. Le regole: tests/unit/rigaDelGuasto.test.mjs.

/**
 * Una riga, senza virgolette doppie, apici inversi né dollari (romperebbero la riga di comando), e la barra rovescia di
 * un percorso di Windows come barra normale. Con `max` si accorcia dicendolo, coi puntini. PURA.
 */
export function rigaPerGuasto(t, max = 0) {
  const s = String(t ?? '').replace(/\\/g, '/').replace(/["`$]/g, "'").replace(/\s+/g, ' ').trim();
  return max > 0 && s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
