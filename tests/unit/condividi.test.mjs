// #3069.1: Condividi ha una regola sola (services/condividi.js) per le pagine e per l'avviso del sito pericoloso: il
// riquadro del sistema dove Electron lo ha (Mac), se no l'indirizzo negli appunti, detto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { condividi } = require(join(ROOT, 'src/main/services/condividi.js'));

function finto() {
  const aperti = [];
  class ShareMenu { constructor(item) { this.item = item; } popup(o) { aperti.push({ ...this.item, win: o.browserWindow }); } }
  return { ShareMenu, aperti };
}
const win = { isDestroyed: () => false };

test('su Mac apre il riquadro del sistema e non scrive gli appunti', async () => {
  const { ShareMenu, aperti } = finto();
  const scritti = [];
  const r = await condividi('https://esempio.it/a', { win, piattaforma: 'darwin', ShareMenu, scrivi: (u) => scritti.push(u) });
  assert.deepEqual(r, { esito: 'riquadro', avviso: '' });
  assert.deepEqual(aperti, [{ urls: ['https://esempio.it/a'], win }]);
  assert.deepEqual(scritti, []);
});

test('su Windows e Linux l\'indirizzo va negli appunti, con l\'avviso della copia', async () => {
  for (const piattaforma of ['win32', 'linux']) {
    const { ShareMenu, aperti } = finto();
    const scritti = [];
    const r = await condividi('https://esempio.it/b', { win, piattaforma, ShareMenu, scrivi: (u) => { scritti.push(u); return true; } });
    assert.deepEqual(r, { esito: 'appunti', avviso: 'toast_copied' }, piattaforma);
    assert.deepEqual(scritti, ['https://esempio.it/b'], piattaforma);
    assert.deepEqual(aperti, [], piattaforma);
  }
});

test('su Mac senza finestra, o se il riquadro non parte, si copia', async () => {
  class Rotto { popup() { throw new Error('no'); } }
  const scritti = [];
  const scrivi = (u) => { scritti.push(u); return true; };
  assert.equal((await condividi('https://a.it', { win: null, piattaforma: 'darwin', ShareMenu: finto().ShareMenu, scrivi })).esito, 'appunti');
  assert.equal((await condividi('https://b.it', { win, piattaforma: 'darwin', ShareMenu: Rotto, scrivi })).esito, 'appunti');
  assert.deepEqual(scritti, ['https://a.it', 'https://b.it']);
});

test('appunti che dicono no: l\'avviso lo dice', async () => {
  const r = await condividi('https://c.it', { win, piattaforma: 'linux', scrivi: () => { throw new Error('occupati'); } });
  assert.deepEqual(r, { esito: 'non_copiato', avviso: 'appunti_non_scritti' });
});

test('una regola sola: pagine e avviso del sito passano da condividi.js, nessuno decide il riquadro per conto suo', () => {
  const actions = readFileSync(join(ROOT, 'src/content/actions.js'), 'utf8');
  assert.match(actions, /MSG\.SHARE_ADDRESS/);
  assert.doesNotMatch(actions, /navigator\.share/);
  const avviso = readFileSync(join(ROOT, 'src/main/tabs/tabSafebrowse.js'), 'utf8');
  assert.match(avviso, /require\('\.\.\/services\/condividi'\)\.condividi\(/);
  assert.doesNotMatch(avviso, /ShareMenu/);
});
