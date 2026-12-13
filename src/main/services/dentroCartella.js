// Se un percorso sta dentro una cartella: la regola sola per chi concede, cerca o cancella per cartella (permessi delle
// pagine, file del computer, indice e lettura dei documenti, scaricamenti). Non tocca il disco: collegamenti e maiuscole
// li risolve chi chiama. Regole: tests/unit/dentroCartella.test.mjs.

'use strict';

const nodePath = require('node:path');

// `stretto`: la cartella stessa non è dentro sé. `path`: path.win32 o path.posix quando il percorso è di un altro sistema.
// Una sottocartella che si chiama «..qualcosa» è dentro; esce solo «..» intero.
function dentro(cartella, percorso, { path: P = nodePath, stretto = false } = {}) {
  if (!cartella || !percorso) return false;
  const r = P.relative(P.resolve(String(cartella)), P.resolve(String(percorso)));
  if (r === '') return !stretto;
  return r !== '..' && !r.startsWith(`..${P.sep}`) && !P.isAbsolute(r);
}

module.exports = { dentro };
