import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { windowsFinto, chiedi } from './windowsFinto.mjs';

test('r3 su Mac e Linux «togli Opera» non risponde che Opera non c\'è: lì i programmi non li ha guardati', async ({ app }) => {
  await windowsFinto(app);
  await home(app);
  await app.evaluate(() => { globalThis.__w.windows = false; });
  expect.soft((await chiedi(app, { nome: 'Opera' })).testo).not.toMatch(/non trovo quello che dici/);
  expect.soft((await chiedi(app, { gruppo: 'programma' })).testo).not.toMatch(/aggiornamenti e driver/);
});
