// Come gli strumenti leggono i motivi che il server dà nelle sue risposte: una regola sola per la consegna e la fusione.
// Non chiama il server. Le regole: tests/unit/motiviDelServer.test.mjs.

/**
 * GitHub che non risponde al server (irraggiungibile, o in 5xx): un guasto che passa da sé, niente registrato. È la
 * regola con cui il server ne fa un 503 (routineStatusFor in functions/index.js di filo-security). PURA.
 */
export function githubNonRisponde(reason) {
  const r = String(reason || '');
  return r === 'github_unreachable' || /^github_5/.test(r);
}
