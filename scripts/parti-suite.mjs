// In quante parti si divide la suite completa in GitHub (suite.yml), dai casi di tests/suite-misura.json: la suite cresce, e
// un numero scritto a mano resta indietro finché ogni parte passa il suo tetto di tempo (#3411).
// Stampa `parti=[1,…]` e `totale=N` per GITHUB_OUTPUT. Prove: tests/unit/partiSuite.test.mjs.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Casi per parte. Misura del 24/12/2026: 6-7 secondi a caso, coi tentativi dei rossi: una parte dura circa 80 minuti, e
 * i 140 del suo tetto lasciano spazio a una parte coi casi più lenti e alla suite che cresce.
 */
export const CASI_PER_PARTE = 750;
/** I secondi di un caso nel conto qui sopra, arrotondati in su: la sentinella ci confronta il tetto di suite.yml. */
export const SECONDI_A_CASO = 7;
/** Senza la misura: abbastanza per la suite di oggi, meglio di nessuna corsa. */
export const PARTI_SENZA_MISURA = 12;
const PARTI_MAX = 40;

/** Il numero delle parti per una suite di `casi`. PURA. */
export function quanteParti(casi) {
  const n = Number(casi);
  if (!(Number.isFinite(n) && n > 0)) return PARTI_SENZA_MISURA;
  return Math.min(PARTI_MAX, Math.max(2, Math.ceil(n / CASI_PER_PARTE)));
}

/** Le due uscite del passo. PURA. */
export function uscite(totale) {
  return `parti=${JSON.stringify(Array.from({ length: totale }, (_, i) => i + 1))}\ntotale=${totale}`;
}

function casiMisurati() {
  try { return JSON.parse(readFileSync(resolve(ROOT, 'tests', 'suite-misura.json'), 'utf8')).casi; } catch { return 0; }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(uscite(quanteParti(casiMisurati())));
