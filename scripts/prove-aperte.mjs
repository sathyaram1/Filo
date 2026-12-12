// La riga delle prove aperte per il recap del manutentore (#3073): quante sono e quali da più di tre settimane.
// Non decide niente: legge l'elenco di src/shared/prove.js.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

createRequire(import.meta.url)(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'shared', 'prove.js'));
console.log(globalThis.SN_PROVE.riassunto(new Date()));
