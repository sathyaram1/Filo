// I prompt di sistema stanno in più file (#3520): chi ne legge il sorgente intero lo legge da qui. L'elenco delle parti lo
// dà prompts.js, che le carica: nessuna copia a mano. Chi cerca un prompt solo legge il file della sua parte.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');

// [{ nome, file }]: il nome con cui la parte si registra e il suo file in src/shared/, nell'ordine di caricamento.
export function partiDeiPrompt() {
  const m = /const PARTI = \{([\s\S]*?)\n {2}\};/.exec(readFileSync(join(SHARED, 'prompts.js'), 'utf8'));
  const parti = m ? [...m[1].matchAll(/(\w+): \(\) => require\('\.\/([\w-]+\.js)'\)/g)].map((x) => ({ nome: x[1], file: x[2] })) : [];
  if (!parti.length) throw new Error('prompts.js non dichiara più le sue parti in `const PARTI = {...}`');
  return parti;
}

// I nomi dei file dei prompt in src/shared/: le parti, poi l'entrata.
export const fileDeiPrompt = () => [...partiDeiPrompt().map((p) => p.file), 'prompts.js'];

export const sorgenteDeiPrompt = () => fileDeiPrompt().map((f) => readFileSync(join(SHARED, f), 'utf8')).join('\n');
