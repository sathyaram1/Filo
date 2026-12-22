// #3069.1: Condividi ha una regola sola (services/condividi.js) per le pagine e per l'avviso del sito pericoloso: il
// riquadro del sistema dove Electron lo ha (Mac), se no l'indirizzo negli appunti, detto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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
  assert.deepEqual(r, { esito: 'fallito', avviso: 'appunti_non_scritti' });
});

const sorgenti = () => readdirSync(join(ROOT, 'src'), { recursive: true })
  .map((f) => String(f).replace(/\\/g, '/')).filter((f) => f.endsWith('.js'))
  .map((f) => ({ f, testo: readFileSync(join(ROOT, 'src', f), 'utf8') }));

test('una regola sola: il riquadro del sistema lo decide condividi.js, e ci arriva solo Condividi delle pagine', () => {
  const con = (re) => sorgenti().filter((s) => re.test(s.testo)).map((s) => s.f).sort();
  assert.deepEqual(con(/\bShareMenu\b/), ['main/services/condividi.js']);
  assert.deepEqual(con(/\.condividi\(/), ['main/services/handlers/storage.js']);
  assert.deepEqual(con(/MSG\.SHARE_ADDRESS\b/).filter((f) => f !== 'main/services/handlers/storage.js' && f !== 'main/services/condividi.js'),
    ['content/actions.js']);
  assert.doesNotMatch(readFileSync(join(ROOT, 'src/content/actions.js'), 'utf8'), /navigator\.share/);
});

// #3069.2: il nome promette la copia, quindi l'azione scritta accanto non è Condividi.
test('una voce che dice «Copia» non passa da Condividi', () => {
  const CONDIVIDE = /condividi\w*\s*\(|\bshare(Link|Media|CurrentPage)\b/i;
  let viste = 0;
  for (const { f, testo } of sorgenti()) {
    testo.split('\n').forEach((riga, i) => {
      if (/^\s*\/\//.test(riga) || !/['"`]Copia\s/.test(riga)) return;
      viste += 1;
      assert.ok(!CONDIVIDE.test(riga), `src/${f}:${i + 1} dice «Copia» ma condivide: ${riga.trim()}`);
    });
  }
  assert.ok(viste > 10, 'la sentinella non trova più le voci');
});
