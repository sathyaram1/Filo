// Dentro una prova (node --test) il server vero non si tocca: un biglietto finto mandato lì è un rifiuto nel registro (#2855).
// Una regola sola per tutti gli strumenti che chiamano il server; la tiene tests/unit/nienteServerVeroInProva.test.mjs.

export const MOTIVO_IN_PROVA = 'niente server vero dentro una prova';

// Il freno sulle letture avvolge la fetch globale e ne cambia il nome: il riferimento a quella avvolta lo tiene qui.
const AVVOLTA = Symbol.for('filo.frenoLetture.avvolta');
const MACCHINA = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Vero se `f`, tolti gli involucri che lasciano passare la rete, è la fetch di Node e non una finta messa da una prova. */
export function fetchDiNode(f = globalThis.fetch) {
  let g = f;
  for (let i = 0; i < 10 && typeof g === 'function' && typeof g[AVVOLTA] === 'function'; i += 1) g = g[AVVOLTA];
  return typeof g === 'function' && g.name === 'fetch';
}

/** Un server finto sta su questa macchina: ogni altro indirizzo, o nessuno, è un server vero. */
function indirizzoDiProva(url) {
  try {
    const host = new URL(String(url)).hostname.toLowerCase();
    return MACCHINA.has(host) || /^127\.\d+\.\d+\.\d+$/.test(host);
  } catch (_) {
    return false;
  }
}

/**
 * Vero quando la chiamata partirebbe da una prova verso un server vero. Il server è finto se la prova passa la sua fetch
 * (`fetchImpl`), sostituisce quella globale, o indica un indirizzo di questa macchina. `credenzialeVera`: prima di
 * chiamare si conierebbe il token dell'owner, e il conio passa dalla fetch globale anche quando `fetchImpl` c'è.
 */
export function serverVeroInProva({ fetchImpl, url, credenzialeVera = false } = {}, env = process.env) {
  if (!env.NODE_TEST_CONTEXT || !fetchDiNode()) return false;
  if (credenzialeVera) return true;
  return !fetchImpl && !indirizzoDiProva(url);
}
