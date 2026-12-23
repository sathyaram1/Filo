// Scrive novita.json, l'allegato della release che dice alle copie di Filo più vecchie cosa troveranno aggiornandosi (#3487).
// Senza segreti: legge i registri dell'albero che si costruisce, dopo il passo delle novità. Prove: tests/unit/novitaInArrivo.test.mjs.
//
// USO   node scripts/release-allegato-novita.mjs <X.Y.Z | vX.Y.Z> <file da scrivere>

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Il contenuto dell'allegato, dai registri di questa cartella. */
export function allegato(versione) {
  const require = createRequire(import.meta.url);
  for (const f of ['patchNotes', 'capabilities', 'novitaInArrivo']) require(resolve(RADICE, 'src', 'shared', `${f}.js`));
  const v = String(versione || '').replace(/^v/, '');
  const fatto = globalThis.SN_NOVITA_IN_ARRIVO.componi({
    versione: v, note: globalThis.SN_PATCH_NOTES.NOTES, capacita: globalThis.SN_CAPABILITIES.CAPABILITIES,
  });
  if (!globalThis.SN_NOVITA_IN_ARRIVO.leggi(fatto, v)) throw new Error(`versione fuori forma: ${versione}`);
  return fatto;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [versione, file] = process.argv.slice(2);
  if (!versione || !file) { console.error('uso: release-allegato-novita.mjs <versione> <file>'); process.exit(1); }
  const testo = JSON.stringify(allegato(versione));
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, testo);
  console.log(`novita.json della ${versione}: ${Math.round(Buffer.byteLength(testo) / 1024)} KB`);
}
