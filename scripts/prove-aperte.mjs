// La riga delle prove aperte per il recap del manutentore (#3073): quante sono e quali da più di tre settimane.
// Non decide niente: legge l'elenco di src/shared/prove.js del progetto in cui si lavora, anche dalla copia degli strumenti.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { repoDelLavoro, absolutizeOutput } from './lib/tools-pin.mjs';

absolutizeOutput();
createRequire(import.meta.url)(join(repoDelLavoro(), 'src', 'shared', 'prove.js'));
console.log(globalThis.SN_PROVE.riassunto(new Date()));
