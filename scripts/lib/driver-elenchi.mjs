// Il driver di git per gli elenchi dove ogni lavoro aggiunge una riga (#3036): dove git si ferma su un conflitto, la
// regola del cancello (src/shared/elenchiFusione.js) tiene le aggiunte dei due lati; se non basta, i marcatori di sempre.
// Si imposta dove nasce la copia di lavoro (scripts/lib/prepara-copia.mjs). Sentinella: tests/unit/driverElenchi.test.mjs.

import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFLITTO, etichette, gitIn, scriviVociDriver } from './driver-novita.mjs';

const elenchiFusione = () => {
  if (!globalThis.SN_ELENCHI_FUSIONE) createRequire(import.meta.url)(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared', 'elenchiFusione.js'));
  return globalThis.SN_ELENCHI_FUSIONE;
};

export const NOME = 'elenchi';
export const SCRIPT = 'scripts/elenchi-driver.mjs';
// Come per le novità: uno script che manca o non arriva in fondo lascia la fusione di testo coi marcatori.
export const COMANDO = `if [ -f ${SCRIPT} ]; then node ${SCRIPT} %O %A %B %L %P; r=$?; if [ $r -eq 0 ]; then exit 0; fi; if [ $r -eq ${CONFLITTO} ]; then exit 1; fi; fi; git merge-file --marker-size=%L %A %O %B`;
const VOCI = Object.freeze({ [`merge.${NOME}.name`]: 'elenchi condivisi: le aggiunte dei due lati (#3036)', [`merge.${NOME}.driver`]: COMANDO });

/** Il driver nella config del repo. Idempotente e best-effort: non lancia mai. */
export function ensureDriverElenchi(root) {
  return scriviVociDriver(root, VOCI);
}

/**
 * Quello che fa il driver lanciato da git (nel rebase e nella fusione): la fusione di testo di git se è pulita, la regola
 * degli elenchi se git ha un conflitto, altrimenti i marcatori. «ours» viene prima di «theirs». → 0 risolto, CONFLITTO.
 */
export function driver({ base, ours, theirs, marcatori = '7', percorso = '', cwd = process.cwd() }) {
  const misura = /^\d+$/.test(String(marcatori)) ? marcatori : '7';
  const pulita = gitIn(cwd, ['merge-file', '-p', `--marker-size=${misura}`, ours, base, theirs]);
  if (pulita.status === 0) {
    writeFileSync(ours, pulita.out, 'utf8');
    return 0;
  }
  try {
    const file = String(percorso).replace(/\\/g, '/');
    const u = elenchiFusione().uniscaElenco({ file, base: readFileSync(base, 'utf8'), main: readFileSync(ours, 'utf8'), ramo: readFileSync(theirs, 'utf8') });
    if (u.ok) {
      writeFileSync(ours, u.src, 'utf8');
      return 0;
    }
  } catch (_) { /* un lato che non si legge: restano i marcatori */ }
  const [lA, lO, lB] = etichette(cwd);
  const m = gitIn(cwd, ['merge-file', `--marker-size=${misura}`, '-L', lA, '-L', lO, '-L', lB, ours, base, theirs]);
  if (m.status === 0) return 0;
  return m.status > 0 && m.status < 128 ? CONFLITTO : 2;
}
