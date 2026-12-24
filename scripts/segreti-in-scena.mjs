// Per l'hook di salvataggio: `<cartella>` stampa i file in scena che porterebbero un segreto nel repo pubblico, a coppie
// file e cosa contiene, separati da NUL (mai il valore). L'indice lo tocca l'hook. Regole: lib/segreti-nel-lavoro.mjs (#3154).

import { segretiInScena } from './lib/segreti-nel-lavoro.mjs';

const visti = new Map();
for (const s of segretiInScena(process.argv[2] || process.cwd())) if (!visti.has(s.file)) visti.set(s.file, s.cosa);
process.stdout.write([...visti].map(([f, cosa]) => `${f}\0${cosa}\0`).join(''));
