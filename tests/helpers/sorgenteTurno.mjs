// Il turno della chat sta in più file (#3520): chi ne legge il sorgente intero lo legge da qui. L'elenco dei pezzi lo dà
// turnoChat.js, che li carica: nessuna copia a mano. Chi cerca una regola sola legge il file del suo pezzo.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVIZI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services');

export const pezzoDelTurno = (file) => readFileSync(join(SERVIZI, file), 'utf8');

// I nomi dei file del turno in src/main/services/: l'entrata, poi i pezzi nell'ordine in cui li carica.
export function fileDelTurno() {
  const pezzi = [...pezzoDelTurno('turnoChat.js').matchAll(/require\('\.\/(turn[oi][A-Z]\w*)'\)/g)].map((m) => `${m[1]}.js`);
  if (!pezzi.length) throw new Error('turnoChat.js non carica più i pezzi del turno');
  return ['turnoChat.js', ...pezzi];
}

export const sorgenteDelTurno = () => fileDelTurno().map(pezzoDelTurno).join('\n');
