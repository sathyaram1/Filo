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
  for (const [cmd] of [['npm install https://codeload.github.com/caio/q/tar.gz/main'], ['npm install https://objects.githubusercontent.com/caio/q.tgz']]) {
    const dopo = C.costoDettaglio(cmd, ctx([...dati, ...C.costoDettaglio('npm install https://objects.githubusercontent.com/tizio/p.tgz', ctx()).fiducia.map((f) => f.autore)]));
    expect(dopo.costo, `${cmd}: un altro autore`).toBe(4);
  }
});
