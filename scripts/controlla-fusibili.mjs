// Rilegge la fila dei fusibili di un pacchetto costruito (#1540) e l'impronta dell'archivio: la pubblicazione lo chiama
// prima di rendere pubblica la bozza, ed esce 1 se un filo non è quello di src/shared/fusibiliDelPacchetto.js.
// Uso: node scripts/controlla-fusibili.mjs <win32|darwin|linux> <cartella del pacchetto, es. dist/win-unpacked>

import { createRequire } from 'node:module';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const P = require('./lib/fusibili-pacchetto.js');
const F = require('./lib/fusibili-electron.js');
const { FILA } = require('../src/shared/fusibiliDelPacchetto.js');
const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..');

// { eseguibile, difformi: [frasi], impronta: frase o null }. Lancia se il pacchetto non ha l'eseguibile o il filo.
export function controllaPacchetto({ sistema, cartella, pkg = JSON.parse(readFileSync(join(RADICE, 'package.json'), 'utf8')) }) {
  if (!['win32', 'darwin', 'linux'].includes(sistema)) throw new Error(`sistema sconosciuto: ${sistema}`);
  const context = {
    electronPlatformName: sistema,
    appOutDir: cartella,
    packager: { appInfo: { productFilename: pkg.build?.productName || pkg.name }, executableName: pkg.build?.linux?.executableName || pkg.name },
  };
  const eseguibile = F.eseguibileDelPacchetto(context);
  return {
    eseguibile,
    difformi: P.difformi(eseguibile),
    impronta: FILA.EnableEmbeddedAsarIntegrityValidation ? P.improntaChePerde(context) : null,
  };
}

function principale(argv) {
  const [sistema, cartella] = argv;
  if (!sistema || !cartella) {
    console.error('uso: node scripts/controlla-fusibili.mjs <win32|darwin|linux> <cartella del pacchetto>');
    return 2;
  }
  let esito;
  try { esito = controllaPacchetto({ sistema, cartella }); } catch (e) {
    console.log(`::error::fusibili del pacchetto illeggibili in ${cartella}: ${e.message}`);
    return 1;
  }
  console.log(`fusibili attesi in ${esito.eseguibile}:`);
  for (const [nome, acceso] of Object.entries(FILA)) console.log(`  ${nome}: ${acceso ? 'acceso' : 'spento'}`);
  for (const d of esito.difformi) console.log(`::error::fusibile diverso dall'atteso, ${d}: il pacchetto non si pubblica`);
  if (esito.impronta) console.log(`::error::${esito.impronta}: Filo non partirebbe, il pacchetto non si pubblica`);
  if (esito.difformi.length || esito.impronta) return 1;
  console.log('fila dei fusibili e impronta dell\'archivio come attese');
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = principale(process.argv.slice(2));
}
