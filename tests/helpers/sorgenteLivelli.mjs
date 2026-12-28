// Il registro delle azioni sta in più file (#3521): chi ne legge il sorgente intero lo legge da qui. L'elenco dei pezzi lo
// dà actionLevels.js, che li carica: nessuna copia a mano. Chi cerca una cosa sola legge il file del suo pezzo.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');

// I nomi dei file in src/shared/: i pezzi nell'ordine di caricamento, poi l'entrata.
export function fileDeiLivelli() {
  const m = /const PEZZI = \{([\s\S]*?)\n {2}\};/.exec(readFileSync(join(SHARED, 'actionLevels.js'), 'utf8'));
  const pezzi = m ? [...m[1].matchAll(/'\.\/([\w-]+\.js)'/g)].map((x) => x[1]) : [];
  if (!pezzi.length) throw new Error('actionLevels.js non dichiara più i suoi pezzi in `const PEZZI = {...}`');
  return [...pezzi, 'actionLevels.js'];
}

export const sorgenteDeiLivelli = () => fileDeiLivelli().map((f) => readFileSync(join(SHARED, f), 'utf8')).join('\n');
