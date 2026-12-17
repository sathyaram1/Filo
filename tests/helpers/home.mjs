// La home come la carica la pagina (#3040): dashboard.js e le sue fette dashboard.<compito>.js, che ne condividono lo scope.
// Una sentinella che cerca un pezzo della home per testo legge sorgenteHome(): una funzione spostata fra le fette resta vista.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CARTELLA = 'src/pages/dashboard';

// Percorsi dalla radice del repo, nell'ordine degli <script> di dashboard.html (le parti dashboard-*.js no: sono moduli loro).
export function fileDellaHome() {
  const html = readFileSync(join(ROOT, CARTELLA, 'dashboard.html'), 'utf8');
  return [...html.matchAll(/<script src="(dashboard(?:\.[a-z-]+)?\.js)"/g)].map((m) => `${CARTELLA}/${m[1]}`);
}

export const sorgenteHome = () => fileDellaHome().map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');
