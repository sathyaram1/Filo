// Il driver che git lancia sugli elenchi condivisi (.gitattributes, merge=elenchi): `%O %A %B %L %P`. La config la scrive
// scripts/lib/prepara-copia.mjs. Regole: scripts/lib/driver-elenchi.mjs; sentinella: tests/unit/driverElenchi.test.mjs.

import { driver } from './lib/driver-elenchi.mjs';

const [base, ours, theirs, marcatori, percorso] = process.argv.slice(2);
if (!base || !ours || !theirs || !percorso) {
  process.stderr.write('Uso: node scripts/elenchi-driver.mjs <base> <ours> <theirs> <marcatori> <percorso>\n');
  process.exit(2);
}
process.exit(driver({ base, ours, theirs, marcatori, percorso }));
