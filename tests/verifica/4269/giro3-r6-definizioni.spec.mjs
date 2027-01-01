import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { windowsFinto, chiedi } from './windowsFinto.mjs';

test('r6 un computer a cui mancano solo le firme dell\'antivirus di Windows è in ordine', async ({ app }) => {
  await windowsFinto(app);
  await home(app);
  await app.evaluate(() => { const g = globalThis.__w; g.pezzi = []; g.installati = []; g.aggiornamenti = [g.agg('2267602', { bytes: 1e6 })]; });
  const r = await chiedi(app, {});
  expect(r.voci).toEqual([]);
  expect(r.testo).toMatch(/è in ordine/);
});
