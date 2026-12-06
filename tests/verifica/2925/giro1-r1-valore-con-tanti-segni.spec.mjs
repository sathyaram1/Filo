// Verifica #2925 giro 1, rilievo 1 — con molti segni visibili nel campo, il valore di un segnaposto passato sotto
// un'intestazione fissa resta disegnato sopra di lei e prende il clic diretto alla barra.

import { test, expect } from '../../fixtures/electron.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const SFONDO = '#3c3c3c';
const TA = '<textarea id="f" spellcheck="true" lang="it" style="display:block;width:700px;height:260px;font:22px sans-serif;padding:28px 8px 8px"></textarea>';
const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;font:16px sans-serif;background:#fff">
<header id="barra" style="position:fixed;top:0;left:0;right:0;height:90px;background:${SFONDO};z-index:5"></header>
<main style="padding:120px 20px 2000px">${TA}</main>
</body>`;
const BARRA = { x: 0, y: 0, width: 800, height: 90 };
// Il 2 ottobre 2024 era mercoledì: ogni «martedì N ottobre 2024» qui sotto è un segno largo, senza modello.
const TESTO = `l'America l'hanno scoperta nel 14xx.\n${[2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 16, 17].map((n) => `martedì ${n} ottobre 2024`).join(', ')}`;

function caldi(app, page, rect) {
  return app.evaluate(async ({ BrowserWindow }, { u, rect }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const tab = (win._filoTabs?.tabs || []).find((t) => { try { return t.view?.webContents?.getURL() === u; } catch (_) { return false; } });
      if (!tab) continue;
      const b = (await tab.view.webContents.capturePage(rect)).toBitmap();
      let n = 0;
      for (let i = 0; i + 2 < b.length; i += 4) if (b[i + 2] - b[i] > 50) n++;
      return n;
    }
    return null;
  }, { u: page.url(), rect });
}

test('r1 con tanti errori visibili nel campo il valore sotto l\'intestazione sparisce e il clic resta alla barra', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
      correttore: { automatica: false, segnaposti: true, pausaRagionatoMs: 1000 },
    });
    const finto = async ({ messages }) => {
      const t = String(messages[messages.length - 1].content);
      const text = String(messages[0].content).includes('proponi SUGGERIMENTI') && t.includes('14xx')
        ? '[nel 14xx][nel 1492][Cristoforo Colombo sbarcò in America il 12 ottobre 1492][segnaposto]' : '[][][][nessuno]';
      return { text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.evaluate(() => {
    window.__clicBarra = 0;
    document.getElementById('barra').addEventListener('click', () => { window.__clicBarra++; });
  });
  await page.locator('#f').click();
  await batti(page, `${TESTO}. `);
  await page.screenshot({ path: 'tests/.shots/2925-g1-r1-prima.png' }).catch(() => {});
  await expect.poll(() => segniDi(page, '.sn-spell-overlay .sn-suggerimento').count(), { timeout: 10_000 }).toBeGreaterThan(12);
  const v = segniDi(page, '.sn-spell-valori .sn-spell-valore', { hasText: '1492' });
  await expect(v).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(400);

  await page.evaluate(() => window.scrollBy(0, document.getElementById('f').getBoundingClientRect().top - 30));
  await expect.poll(async () => { const b = await v.boundingBox(); return b ? b.y + b.height : 999; }, { timeout: 3000 }).toBeLessThan(85);
  const b = await v.boundingBox();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/2925-g1-r1-valore-con-tanti-segni.png' }).catch(() => {});
  expect(await caldi(app, page, BARRA), 'nessun valore sopra l\'intestazione').toBe(0);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect.poll(() => page.evaluate(() => window.__clicBarra), { timeout: 3000 }).toBe(1);
  expect(await page.locator('#f').inputValue(), 'il clic sulla barra non mette il valore').toContain('14xx');
});
