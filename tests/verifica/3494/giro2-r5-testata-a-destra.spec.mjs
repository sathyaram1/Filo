// La parte destra di una testata resta sulla sua riga anche quando la tabulazione sta oltre il margine, come in Word.
import { test, expect, docx, apri } from './comune.mjs';

test('r5 testata con la tabulazione a destra oltre il margine: resta su una riga', async ({ app }) => {
  const r = (x) => `<w:r>${x}</w:r>`;
  const testata = `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="10400"/></w:tabs></w:pPr>${r('<w:t>Studio Bianchi</w:t>')}${r('<w:tab/>')}${r('<w:t>Pisa</w:t>')}</w:p>`;
  const page = await apri(app, 'contratto.docx', docx(['Contratto'], { testata }));
  const y = async (t) => (await page.locator('.dc-testata').getByText(t).first().boundingBox()).y;
  await expect(page.locator('.dc-testata').first()).toContainText('Pisa');
  const riga = await page.evaluate(() => {
    const w = document.createTreeWalker(document.querySelector('.dc-testata'), NodeFilter.SHOW_TEXT);
    const top = {};
    while (w.nextNode()) for (const t of ['Studio', 'Pisa']) if (w.currentNode.data.includes(t)) { const g = document.createRange(); g.selectNodeContents(w.currentNode); top[t] = g.getBoundingClientRect().top; }
    return Math.abs(top.Studio - top.Pisa);
  });
  expect(riga).toBeLessThan(4);
  void y;
});
