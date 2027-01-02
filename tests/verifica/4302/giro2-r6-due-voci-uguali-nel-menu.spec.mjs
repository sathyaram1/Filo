import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

test('r6 — nel tasto destro di un’app non ci sono due voci con lo stesso nome', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Conta', capito: 'Conta.', codice: CONTA }], async ({ page, chiedi, cella }) => {
    const id = await chiedi('conta', 'Conta');
    await cella(id).click({ button: 'right', position: { x: 20, y: 12 } });
    await expect(page.locator('[role=menuitem]').first()).toBeVisible();
    const voci = await page.evaluate(() => [...document.querySelectorAll('[role=menuitem]')].filter((e) => e.offsetParent).map((e) => e.ariaLabel || e.title || e.innerText));
    expect(voci.length).toBeGreaterThan(3);
    expect(voci.filter((v, i) => voci.indexOf(v) !== i)).toEqual([]);
  });
});
