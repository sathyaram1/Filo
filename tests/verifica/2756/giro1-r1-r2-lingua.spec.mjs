// #2756 verifica giro 1 — r1: su un sistema italiano un messaggio inglese corto (meno di due parole grammaticali) è
// ancora controllato in italiano; r2: su un sistema inglese le parole inglesi di uso comune in un testo italiano, che
// prima erano giuste, diventano errori.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const pagina = (ids) => `<!doctype html><html lang="en"><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  ${ids.map((id) => `<textarea id="${id}" style="display:block;width:900px;height:50px;font:20px monospace;margin-bottom:8px"></textarea>`).join('\n')}
</body></html>`;

async function apri(app, testServer, openTab, ids, serie) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: false },
    });
  });
  await expect.poll(() => app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase), { timeout: 20_000 }).toBe('pronto');
  expect(await app.evaluate(({ app: a }) => globalThis.__filoDizionarioDiFilo.scegli(a.getLocale()))).toEqual(serie);
  const page = await testServer.openReady(openTab, pagina(ids), { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

test.describe('sistema italiano', () => {
  test.use({ argomentiInPiu: ['--lang=it-IT'], envInPiu: { LANG: 'it_IT.UTF-8', LANGUAGE: 'it_IT' } });

  test('r1 una risposta inglese corta, su una pagina inglese, è controllata in inglese', async ({ app, openTab, testServer }) => {
    const page = await apri(app, testServer, openTab, ['a', 'b', 'c'], ['it-IT']);
    const errori = segniDi(page, '.sn-spell-overlay .sn-errore');
    const segnate = () => errori.evaluateAll((els) => els.map((e) => e.textContent.trim()));
    // Solo il refuso è un errore: le parole inglesi giuste no. Il segno si guarda col campo a fuoco.
    for (const [id, testo] of [['b', 'great video! loved the ending '], ['c', 'exactly my thoughts ']]) {
      await page.locator(`#${id}`).click();
      await batti(page, testo);
      await page.waitForTimeout(2000);
      expect(await segnate(), testo).toEqual([]);
    }
    await page.locator('#a').click();
    await batti(page, 'agreed. seeng you tomorrow ');
    await expect(errori.filter({ hasText: 'seeng' })).toHaveCount(1, { timeout: 5000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'tests/.shots/verifica-2756-r1.png', clip: { x: 0, y: 0, width: 960, height: 220 } });
    expect(await segnate()).toEqual(['seeng']);
    const b = await riquadroDelSegno(errori.filter({ hasText: 'seeng' }));
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    const menu = menuDi(page);
    await expect(menu.primaVoce).toHaveClass(/sn-menu-correction/, { timeout: 5000 });
    await expect(menu.primaVoce).not.toHaveText(/ginseng/i);
  });
});

test.describe('sistema inglese', () => {
  test.use({ argomentiInPiu: ['--lang=en-US'], envInPiu: { LANG: 'en_US.UTF-8', LANGUAGE: 'en_US' } });

  test('r2 le parole inglesi di uso comune in un testo italiano restano giuste come prima', async ({ app, openTab, testServer }) => {
    const page = await apri(app, testServer, openTab, ['it'], ['it-IT', 'en-US']);
    await page.locator('#it').click();
    await batti(page, 'ho fatto lo screenshot della nuova feature e poi ho mandato il fix al team, scrivo dal laptop ');
    const errori = segniDi(page, '.sn-spell-overlay .sn-errore');
    await page.waitForTimeout(2500);
    await page.screenshot({ path: 'tests/.shots/verifica-2756-r2.png', clip: { x: 0, y: 0, width: 960, height: 120 } });
    expect(await errori.evaluateAll((els) => els.map((e) => e.textContent.trim()))).toEqual([]);
  });
});
