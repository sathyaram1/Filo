// Mette insieme il motore con cui il PC agisce in una pagina, per il telefono: `node scripts/android-motore.mjs`.
// Il file che ne esce non si tocca a mano. Lo tiene pari al PC tests/unit/androidMotore.test.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..');
export const MOTORE = 'android/app/src/main/assets/browserazioni/motore.js';

export function motorePerAndroid() {
  const richiedi = createRequire(join(RADICE, 'package.json'));
  for (const f of ['guardianoStatico', 'etichetteSegrete', 'campiSegreti']) richiedi(`./src/shared/${f}.js`);
  const { SN_GUARDIANO_STATICO: G, SN_CAMPI_SEGRETI: C } = globalThis;
  const regole = ['agirePagina', 'ricercaCampo', 'campoAccesso', 'campoCredenziali', 'campoTesto', 'destinatari'].map((f) => readFileSync(join(RADICE, `src/shared/${f}.js`), 'utf8'));
  return [
    '// Nato da scripts/android-motore.mjs: si cambia il motore del PC e si rilancia quello.',
    ...regole,
    `const luhn = ${G.luhn};`,
    `const cartaValida = ${G.cartaValida};`,
    `const regoleVisibilita = ${richiedi('./src/main/services/pageRead.js').regoleVisibilita};`,
    `const creaSegreti = ${C.crea};`,
    `const ETICHETTE = ${JSON.stringify(C.etichette())};`,
    `const motoreNellaPagina = ${richiedi('./src/main/services/motorePagina.js').motoreNellaPagina};`,
    '',
  ].join('\n;').replace(/\r\n/g, '\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(join(RADICE, MOTORE), motorePerAndroid());
