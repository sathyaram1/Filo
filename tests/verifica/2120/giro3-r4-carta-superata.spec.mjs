// #2120, giro 3, rilievo 4: arrivata la correzione, la carta della ritirata dice ancora che deve arrivare.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

test('r4 con la correzione pronta nessuna carta dice che deve ancora arrivare', async ({ app }) => {
  const page = await home(app);
  const cartella = cartellaTemporanea('filo-carta-superata-');
  const file = join(cartella, 'Filo-Setup.exe');
  writeFileSync(file, 'MZ');
  writeFileSync(join(cartella, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: 'x' }));
  await app.evaluate(async (_e, o) => {
    const U = globalThis.__filoUpdater;
    const { finto } = U.perProva({ piattaforma: 'win32', versione: '0.3.12', cartella: o.cartella, ritirate: ['0.3.12'], avvisoVero: false });
    await U.aggiornaRitirate();
    const info = { version: '0.3.13', tag: 'v0.3.13', files: [{ url: 'Filo-Setup.exe', sha512: 'x' }], sha512: 'x' };
    finto.emit('update-available', info);
    finto.emit('update-downloaded', { ...info, downloadedFile: o.file });
  }, { cartella, file });
  const carte = page.locator('#accade .dash-carta');
  await expect(carte.filter({ hasText: '0.3.13' })).toBeVisible({ timeout: 10_000 });
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/g3-home-due-carte.png' });
  await expect(carte.filter({ hasText: 'appena c\'è' })).toHaveCount(0);
});
