// Verifica #2925 giro 1 — il valore di un segnaposto e il lampo del valore messo, sotto un'intestazione fissa:
// le porte che la correzione non provava (campo modificabile, lampo).

import { test, expect } from '../../fixtures/electron.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';

const SFONDO = '#3c3c3c';
const CE_ALTO = '<div id="f" contenteditable="true" lang="it" style="width:700px;min-height:120px;border:1px solid #999;font:22px sans-serif;padding:28px 8px 8px"></div>';
const TA_ALTA = '<textarea id="f" lang="it" style="display:block;width:700px;height:120px;font:22px sans-serif;padding:28px 8px 8px"></textarea>';
const PAGINA = (campo) => `<!doctype html><meta charset="utf-8">
<body style="margin:0;font:16px sans-serif;background:#fff">
<header id="barra" style="position:fixed;top:0;left:0;right:0;height:90px;background:${SFONDO};z-index:5"></header>
<main style="padding:120px 20px 2000px">${campo}</main>
</body>`;
const BARRA = { x: 0, y: 0, width: 800, height: 90 };

async function apri(app, openTab, testServer, html) {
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
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.evaluate(() => {
    window.__clicBarra = 0;
    document.getElementById('barra').addEventListener('click', () => { window.__clicBarra++; });
  });
  await page.locator('#f').click();
  await page.keyboard.type("l'America l'hanno scoperta nel 14xx. ");
  const v = segniDi(page, '.sn-spell-valori .sn-spell-valore', { hasText: '1492' });
  await expect(v).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(400);
  return { page, v };
}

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
const intorno = (b) => ({ x: Math.round(b.x) - 2, y: Math.round(b.y) - 2, width: Math.round(b.width) + 4, height: Math.round(b.height) + 4 });

test('campo modificabile: il valore sotto l\'intestazione fissa sparisce e non prende il clic della barra', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const { page, v } = await apri(app, openTab, testServer, PAGINA(CE_ALTO));
  expect(await caldi(app, page, intorno(await v.boundingBox())), 'il valore si vede sul campo').toBeGreaterThan(5);
  await page.evaluate(() => window.scrollBy(0, document.getElementById('f').getBoundingClientRect().top - 30));
  await expect.poll(async () => { const b = await v.boundingBox(); return b ? b.y + b.height : 999; }, { timeout: 3000 }).toBeLessThan(85);
  const b = await v.boundingBox();
  await page.waitForTimeout(300);
  expect(await caldi(app, page, BARRA), 'nessun valore sopra l\'intestazione').toBe(0);
  await page.screenshot({ path: 'tests/.shots/2925-g1-valore-modificabile.png' }).catch(() => {});
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect.poll(() => page.evaluate(() => window.__clicBarra)).toBe(1);
  expect(await page.locator('#f').textContent()).toContain('14xx');
});

for (const [nome, campo] of [['casella di testo', TA_ALTA], ['campo modificabile', CE_ALTO]]) {
  test(`${nome}: il lampo del valore appena messo non resta disegnato sopra l'intestazione`, async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    const { page, v } = await apri(app, openTab, testServer, PAGINA(campo));
    await v.click();
    await expect.poll(() => page.evaluate(() => (document.getElementById('f').value ?? document.getElementById('f').textContent))).toContain('1492');
    // Subito, mentre il lampo è acceso, la riga del valore passa sotto l'intestazione.
    await page.evaluate(() => window.scrollBy(0, document.getElementById('f').getBoundingClientRect().top - 40));
    const n = await caldi(app, page, BARRA);
    await page.screenshot({ path: `tests/.shots/2925-g1-lampo-${campo === TA_ALTA ? 'casella' : 'modificabile'}.png` }).catch(() => {});
    expect(n, 'nessun pixel del lampo sopra l\'intestazione').toBe(0);
  });
}
