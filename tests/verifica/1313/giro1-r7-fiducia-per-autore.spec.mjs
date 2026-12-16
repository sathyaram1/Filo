// #1313 giro 1 — la fiducia si dà a un autore, non a un sito che ospita il codice di tutti: dopo un sì a un progetto
// preso da codeload.github.com, il progetto di un altro autore dallo stesso sito chiede ancora la fiducia.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const casa = '/home/anna';
const ctx = (fidati = []) => ({ cwd: `${casa}/progetto`, home: casa, win: false, shell: 'bash', esiste: () => null, arrivati: [], fidati });

test('r7 un sì a un autore non vale per gli altri autori dello stesso sito', () => {
  const primo = C.costoDettaglio('npm install https://codeload.github.com/tizio/p/tar.gz/main', ctx());
  expect(primo.costo).toBe(4);
  const dati = primo.fiducia.map((f) => f.autore);
  const altro = C.costoDettaglio('npm install https://codeload.github.com/caio/q/tar.gz/main', ctx(dati));
  expect(altro.costo, `fiducia data a ${dati.join(', ')}: un altro autore deve chiederla di nuovo`).toBe(4);
});
