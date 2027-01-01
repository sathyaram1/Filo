// #2401, giro 13 — un jolly attaccato a un'opzione (`--exclude=.*`) non è la cartella sopra.

import { test, expect } from '../../fixtures/electron.mjs';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { dirname, join } from 'node:path';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';

const manda = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);
const conferma = (page, comando, _cwd = '~') => manda(page, { type: 'ESEGUI_COMANDO', comando, _cwd });

test('r2 escludere i file nascosti senza virgolette parte con l\'OK', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  const page = await openTab('filo://newtab/');
  await manda(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const lavoro = mkdtempSync(join(dirname(dati), 'filo-2401-lavoro-'));
  try {
    mkdirSync(join(lavoro, 'src'));
    writeFileSync(join(lavoro, 'src', 'a.js'), 'TODO');
    expect((await conferma(page, `cd "${lavoro}"`)).executed).toBe(true);
    for (const comando of ["tar czf a.tgz --exclude='.*' src", 'tar czf b.tgz --exclude=.* src', 'grep -r --exclude-dir=.* TODO src']) {
      expect.soft((await conferma(page, comando, lavoro)).executed, comando).toBe(true);
    }
  } finally { togliCartella(lavoro); }
});
