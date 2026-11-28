// #2756 giro 2, rilievo 1 — una frase italiana sulla stessa riga di frasi inglesi riceve proposte inglesi per il suo
// refuso («andatto» → «mandatory»): la lingua si decide per riga intera, non per frase.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

test.use({ argomentiInPiu: ['--lang=it-IT'], envInPiu: { LANG: 'it_IT.UTF-8', LANGUAGE: 'it_IT' } });

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="ta" style="display:block;width:900px;height:120px;font:20px monospace"></textarea>
</body>`;

test('r1 il refuso di una frase italiana in una riga con frasi inglesi riceve proposte italiane', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: false },
    });
  });
  await expect.poll(() => app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase), { timeout: 20_000 }).toBe('pronto');
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ta').click();
  await batti(page, 'ieri sono andatto al cinema. The ending was great but the middle was really slow and I think they could have cut it ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'andatto' });
  await expect(segno).toHaveCount(1, { timeout: 8000 });
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.primaVoce).toHaveClass(/sn-menu-correction/, { timeout: 5000 });
  // «mandatory» contiene «andato»: si guarda la parola intera.
  await expect(menu.primaVoce).toHaveText(/(^|\s)andato(\s|▸|$)/);
});
