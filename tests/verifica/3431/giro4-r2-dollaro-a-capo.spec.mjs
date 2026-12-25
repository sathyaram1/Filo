import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const SLOT = ['judge1', 'judge2', 'judge3', 'judgeDynamic', 'judgeDesign', 'judgeRedTeam', 'summary', 'sanitizer'];
const MODELLI = {
  ...Object.fromEntries(SLOT.map((s) => [s, 'a'])), manageSearch: '', manageSearchClassifier: '',
  judgeRegistry: { a: { provider: 'openrouter', model: 'acme/aperto-1' } }, openrouterKeyPresent: true, judgeTimeoutMs: 60000,
};
const cella = (spesa) => ({ chiamate: 3, spesa, senzaCosto: 0 });
const RIGHE = SLOT.map((slot) => ({ slot, nome: slot, ieri: cella(0.02), settimana: cella(1.08), prima: cella(4.8), modelli: ['acme/aperto-1'] }));

test('r2 nella spesa per slot il simbolo del dollaro resta accanto al suo numero', async ({ app, openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ modelli, righe }) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'support_models_get') return { ok: true, models: JSON.parse(JSON.stringify(modelli)) };
      if (msg && msg.type === 'costi_modelli_get') return { ok: true, righe };
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
  }, { modelli: MODELLI, righe: RIGHE });
  await apriScheda(page, 'automation');
  await expect(page.locator('.mg-sm-slot-spesa').first()).toContainText('4,80');
  const staccati = [];
  await expect(page.locator('.mg-sm-slot-spesa').first()).toBeVisible();
  for (const w of [1300, 1366, 1440, 1520, 1528, 1536, 1544, 1552, 1600, 1680]) {
    await app.evaluate(({ BrowserWindow }, x) => { BrowserWindow.getAllWindows().find((b) => b._filoTabs).setSize(x, 864); }, w);
    await page.waitForFunction((x) => Math.abs(window.innerWidth - x) < 40, w);
    staccati.push(...await page.evaluate((x) => {
      const fuori = [];
      for (const el of document.querySelectorAll('.mg-sm-slot-spesa')) {
        const nodo = el.firstChild;
        const alto = (i) => { const r = document.createRange(); r.setStart(nodo, i); r.setEnd(nodo, i + 1); return r.getBoundingClientRect().top; };
        const t = nodo.data;
        for (let i = 2; i < t.length; i++) if (t[i] === '$' && Math.abs(alto(i) - alto(i - 2)) > 4) fuori.push(`${x}: ${t}`);
      }
      return fuori;
    }, w));
  }
  expect([...new Set(staccati)]).toEqual([]);
});
