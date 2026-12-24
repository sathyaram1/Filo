// Una foto della pagina (capturePage) tiene 4-5 MB fuori da V8, che non li conta: venti schede fotografate lasciavano
// 150 MB occupati finché non passava da sé. Qui la pulizia leggera (3-5 ms) parte quando le foto sono finite.
// Prova: tests/unit/fotoUsate.test.mjs

const DOPO_MS = 800;
// Una fila di foto senza pause (la riapertura) non rimanda la pulizia per sempre.
const TETTO_MS = 3_000;

let pulisci;
function pulizia() {
  if (pulisci !== undefined) return pulisci;
  pulisci = null;
  const v8 = require('node:v8');
  try {
    v8.setFlagsFromString('--expose-gc');
    pulisci = require('node:vm').runInNewContext('gc');
  } catch (_) {
  } finally {
    // Il codice già compilato vale solo con le opzioni di quando è nato: lasciata accesa, si butterebbe.
    try { v8.setFlagsFromString('--no-expose-gc'); } catch (_) {}
  }
  return pulisci;
}

let timer = null;
let dal = 0;

function passa() {
  timer = null;
  dal = 0;
  try { pulizia()?.({ type: 'minor' }); } catch (_) {}
}

/** Da chiamare quando una foto della pagina è stata usata. */
function fotoUsata() {
  const ora = Date.now();
  if (!dal) dal = ora;
  clearTimeout(timer);
  timer = setTimeout(passa, Math.max(0, Math.min(DOPO_MS, dal + TETTO_MS - ora)));
  timer.unref?.();
}

module.exports = { fotoUsata, pulizia };
