// Giro 10 di #1762: il CSV di Chrome può avere lo stesso sito e nome utente due volte. Nessuna password del file si perde
// senza dirlo, e un Filo vuoto non dice «le mie».
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate } from '../../helpers/cassaforte.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

test('r5 due righe del file per lo stesso accesso: su un Filo vuoto non si parla di password già salvate e nessuna si perde', async ({ app, openTab }) => {
  await riempi(app, {});
  const file = join(cartellaTemporanea('csv-doppioni-'), 'Password di Chrome.csv');
  writeFileSync(file, 'name,url,username,password,note\nsito,https://sito.example/register,anna,Prima-1,\nsito,https://sito.example/login,anna,Seconda-2,\n');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, file);
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.evaluate(() => {
    window.__detti = [];
    window.SN_CONFIRM_UI.confirm = (o) => { window.__detti.push(`${o.title}\n${o.text}\n${o.okLabel}|${o.altroLabel || ''}`); return Promise.resolve(window.__detti.length === 1); };
  });
  await page.getByRole('button', { name: 'Importa da Chrome' }).click();
  await expect.poll(async () => (await salvate(app)).accessi.length, { timeout: 8000 }).toBeGreaterThan(0);
  const [detto] = await page.evaluate(() => window.__detti);
  expect.soft(detto).not.toContain('c’è già');
  expect.soft(detto).not.toContain('tieni le mie');
  const d = await salvate(app);
  expect([...d.accessi, ...d.cestino.map((c) => c.voce)].map((x) => x.password).sort()).toEqual(['Prima-1', 'Seconda-2']);
});
