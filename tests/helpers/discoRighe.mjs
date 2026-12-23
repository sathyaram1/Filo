// Una copiaRighe vera su un file vero per gli unit della Gestione: `disco` letto di nuovo è un Filo riavviato sullo
// stesso file.

import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from './percorsi.mjs';

const require = createRequire(import.meta.url);
const { creaCopiaRighe } = require('../../src/main/services/copiaRighe.js');

export function discoRighe(daVecchio, opts = {}) {
  const file = join(cartellaTemporanea('filo-copia-righe-'), 'copia.json');
  const aperte = [];
  return {
    file,
    get disco() {
      const c = creaCopiaRighe({ percorso: () => file, daVecchio, ...opts });
      aperte.push(c);
      return c;
    },
    testo: () => (existsSync(file) ? readFileSync(file, 'utf8') : null),
    byte: () => statSync(file).size,
    /** Quello che ci rilegge un Filo appena avviato. */
    riletto: () => creaCopiaRighe({ percorso: () => file, daVecchio, ...opts }).leggi(),
    scritto: () => Promise.all(aperte.map((c) => c.scritto())),
    scritture: () => aperte.reduce((n, c) => n + c.scritture(), 0),
  };
}
