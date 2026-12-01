import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

test('esplora', async ({ app }) => {
  await homeIntera(app);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(1600, 950); });
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SHOTS}/v2781-home.png` });
  const dump = await page.evaluate(() => {
    const a = document.querySelector('#altro') || document.body;
    const out = [];
    const walk = (n, d) => {
      if (d > 6) return;
      for (const c of n.children) {
        const r = c.getBoundingClientRect();
        out.push(`${'  '.repeat(d)}${c.tagName.toLowerCase()}#${c.id}.${[...c.classList].join('.')} ${JSON.stringify(Object.assign({}, c.dataset))} [${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}] draggable=${c.draggable} "${(c.getAttribute('aria-label') || c.title || (c.children.length ? '' : c.textContent)).slice(0, 40)}"`);
        walk(c, d + 1);
      }
    };
    const col = a.closest('aside, section, div[id]') || a;
    walk(a.parentElement || a, 0);
    return out.join('\n');
  });
  writeFileSync(`${SHOTS}/v2781-dom.txt`, dump);
});
