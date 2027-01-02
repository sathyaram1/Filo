// #4508, giro 2: con meno di dieci giorni d'uso il primo numero è una frase («16 in 8 giorni»), e non deve coprire il secondo.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriContatori } from './_contatoriFinti.mjs';

test('r2 i quattro numeri non si coprono quando i giorni d’uso sono pochi', async ({ app, openTab }) => {
  const page = await apriContatori(app, openTab);
  await expect(page.locator('.mg-ct-num b').first()).toHaveText('16 in 8 giorni');
  await page.screenshot({ path: 'tests/.shots/4508-giro2-numeri.png' });
  const scritte = await page.locator('.mg-ct-num b').evaluateAll((l) => l.map((b) => {
    const g = document.createRange(); g.selectNodeContents(b);
    const r = g.getBoundingClientRect();
    return { da: Math.round(r.left), a: Math.round(r.right), sopra: Math.round(r.top) };
  }));
  console.log('### numeri', JSON.stringify(scritte));
  for (let i = 1; i < scritte.length; i += 1) {
    if (Math.abs(scritte[i].sopra - scritte[i - 1].sopra) > 40) continue;
    expect(scritte[i - 1].a, `il numero ${i} finisce prima del ${i + 1}`).toBeLessThan(scritte[i].da);
  }
});
