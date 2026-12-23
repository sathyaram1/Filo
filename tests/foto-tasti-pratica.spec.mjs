import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';

const B = { text: 'Testo.', name: 'Prova', seq: 12, subSeq: 0, createdAt: '2026-06-22T10:00:00Z', images: [] };
const CASI = [
  ['sospetto', 'inbox', { ...B, _id: 'a', status: 'suspicious_file', clientId: 'owner:abc' }],
  ['normale', 'inbox', { ...B, _id: 'b', status: 'new', clientId: 'tester@example.com' }],
  ['coda', 'queue', { ...B, _id: 'c', status: 'todo', reviewDecision: 'accepted', clientId: 'tester@example.com' }],
];
for (const largo of [1280, 1000, 800]) for (const tema of ['light', 'dark']) {
  test(`foto ${largo} ${tema}`, async ({ openTab, app }) => {
    mkdirSync('tests/.shots', { recursive: true });
    const page = await openTab('filo://manage/manage.html');
    await page.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK && window.filo);
    await app.evaluate(({ BrowserWindow }, w) => { const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs); win.setSize(w, 800); }, largo);
    await page.waitForFunction((w) => Math.abs(window.outerWidth - w) < 40, largo);
    await page.emulateMedia({ colorScheme: tema });
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), tema);
    for (const [nome, tab, fb] of CASI) {
      await page.evaluate(([f, t]) => {
        window.__mgTest.setAdmin(true); window.__mgTest.setData([f]); window.__mgTest.setTab(t); window.__mgTest.openDetail(f._id);
      }, [fb, tab]);
      await expect(page.locator('#mgFiduciaBtn')).toBeVisible();
      await page.screenshot({ path: `tests/.shots/tasti-${nome}-${largo}-${tema}.png` });
    }
  });
}
