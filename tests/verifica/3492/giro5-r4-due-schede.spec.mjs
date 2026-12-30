// Verifica #3492 giro 5, rilievo 4: i segni messi da due schede dello stesso audio restano tutti e due.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, lettori, vocale } from './lettore.mjs';

test('r4 un segno messo in una scheda non cancella quello messo nell\'altra', async ({ app, shell }) => {
  await apri(app, vocale());
  await shell.evaluate(() => window.filoShell.tabs.snapshot().then((s) => window.filoShell.tabs.duplicate(s.activeId)));
  await expect.poll(() => lettori(app).length, { timeout: 15_000 }).toBe(2);
  const [a, b] = lettori(app);
  await expect.poll(() => b.evaluate(() => window.SN_LETTORE_PAGINA?.tipo?.() || ''), { timeout: 20_000 }).not.toBe('');
  await a.evaluate(() => window.SN_LETTORE_PAGINA.fai.segno(10, 'uno'));
  await a.waitForTimeout(2000);
  await b.evaluate(() => window.SN_LETTORE_PAGINA.fai.segno(40, 'due'));
  await b.waitForTimeout(2000);
  await b.reload();
  await expect.poll(() => b.evaluate(() => window.SN_LETTORE_PAGINA?.tipo?.() || ''), { timeout: 20_000 }).not.toBe('');
  expect((await b.evaluate(() => window.SN_LETTORE_PAGINA.stato().segni.map((s) => s.nome))).sort()).toEqual(['due', 'uno']);
});
