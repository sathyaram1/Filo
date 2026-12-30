// handlers/auth.js è diviso per area (#2490): chi ne legge il sorgente per percorso legge l'insieme da qui, l'entrata e
// i gestori della Gestione che registra.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HANDLERS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services', 'handlers');
const GESTIONE = join(HANDLERS, 'gestione');

// I percorsi assoluti, l'entrata per prima.
export function fileDellaGestione() {
  return [join(HANDLERS, 'auth.js'), ...readdirSync(GESTIONE).filter((n) => n.endsWith('.js')).sort().map((n) => join(GESTIONE, n))];
}

export function sorgenteGestione() {
  return fileDellaGestione().map((f) => readFileSync(f, 'utf8')).join('\n');
}
