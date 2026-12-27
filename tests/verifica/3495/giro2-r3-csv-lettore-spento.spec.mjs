// #3495 giro 2, r3 — con «Apri i fogli di calcolo in Filo» spento, un CSV dato con «Apri con» si apre come testo.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('r3 col lettore spento un CSV dato con «Apri con» si apre nell\'Editor come testo', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'spese.csv');
  writeFileSync(file, 'Voce;Euro\nPane;10\nLatte;20\n');
  await home(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ fogli: { inFilo: false } }));
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  await expect.poll(async () => {
    for (const w of app.windows()) {
      if (/^filo:\/\/editor\//.test(w.url()) && /Latte;20/.test(await w.locator('body').innerText().catch(() => ''))) return true;
    }
    return false;
  }, { timeout: 15000, message: 'il CSV non si è aperto come testo' }).toBe(true);
});
