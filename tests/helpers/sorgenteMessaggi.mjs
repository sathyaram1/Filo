// I messaggi stanno in più file (#2497): chi ne legge il sorgente intero lo legge da qui. L'elenco delle parti lo dà
// messages.js, che le carica: nessuna copia a mano.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ENTRATA = 'src/shared/messages.js';

// [{ nome, file }]: il nome con cui la parte si registra e il suo percorso nel repo, nell'ordine in cui si compongono.
export function partiDeiMessaggi() {
  const m = /const PARTI = \{([\s\S]*?)\n {2}\};/.exec(readFileSync(join(ROOT, ENTRATA), 'utf8'));
  const parti = m ? [...m[1].matchAll(/(\w+): \(\) => require\('\.\/(messages\/[\w-]+\.js)'\)/g)].map((x) => ({ nome: x[1], file: `src/shared/${x[2]}` })) : [];
  if (!parti.length) throw new Error('messages.js non dichiara più le sue parti in `const PARTI = {...}`');
  return parti;
}

export const fileDeiMessaggi = () => [...partiDeiMessaggi().map((p) => p.file), ENTRATA];

export const sorgenteDeiMessaggi = () => fileDeiMessaggi().map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');

// Vero per ogni file che definisce i nomi dei messaggi: chi cerca chi li usa lo salta.
export const definisceMessaggi = (f) => /(^|\/)shared\/messages(\.js|\/[^/]+\.js)$/.test(f);
