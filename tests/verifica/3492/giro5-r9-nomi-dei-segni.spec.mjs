// Verifica #3492 giro 5, rilievo 9: i nomi di due segni vicini si leggono tutti e due.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, vocale } from './lettore.mjs';

test('r9 i nomi di due segni vicini non si coprono', async ({ app }) => {
  const p = await apri(app, vocale(120));
  await p.evaluate(() => { window.SN_LETTORE_PAGINA.fai.segno(40, 'misura del muro'); window.SN_LETTORE_PAGINA.fai.segno(43, 'piastrelle del bagno'); });
  await expect(p.locator('.au-segno span')).toHaveCount(2);
  const [a, b] = await p.locator('.au-segno span').evaluateAll((e) => e.map((x) => { const r = x.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
  const coperti = Math.min(a.r, b.r) > Math.max(a.l, b.l) + 1 && Math.min(a.b, b.b) > Math.max(a.t, b.t) + 1;
  expect(coperti, 'un nome sta sopra l\'altro').toBe(false);
});
