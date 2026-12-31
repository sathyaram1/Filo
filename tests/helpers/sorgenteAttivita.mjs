// Le attività della home stanno in più file (#3521): chi ne legge il sorgente intero lo legge da qui. L'elenco dei pezzi lo
// dà dashboard-attivita.js, che li inizializza: nessuna copia a mano. Chi cerca una cosa sola legge il file del suo pezzo.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'pages', 'dashboard');

// I nomi dei file in src/pages/dashboard/: i pezzi nell'ordine di caricamento, poi l'entrata.
export function fileDelleAttivita() {
  const m = /const PEZZI = \{([\s\S]*?)\n {2}\};/.exec(readFileSync(join(DIR, 'dashboard-attivita.js'), 'utf8'));
  const pezzi = m ? [...m[1].matchAll(/'\.\/([\w-]+\.js)'/g)].map((x) => x[1]) : [];
  if (!pezzi.length) throw new Error('dashboard-attivita.js non dichiara più i suoi pezzi in `const PEZZI = {...}`');
  return [...pezzi, 'dashboard-attivita.js'];
}

export const sorgenteDelleAttivita = () => fileDelleAttivita().map((f) => readFileSync(join(DIR, f), 'utf8')).join('\n');
