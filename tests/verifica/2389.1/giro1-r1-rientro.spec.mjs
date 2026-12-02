// Verifica #2389.1 giro 1, rilievo 1: una bozza con le righe rientrate. Il velo la disegna coi rientri, l'editor
// toglie gli spazi in testa: all'ultimo fotogramma il testo del velo non sta dove l'editor lo disegna.

import { test, expect } from '../../fixtures/electron.mjs';

async function finestraCon(app, prova) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return prova(x.url()); } catch (_) { return false; } });
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}

const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const t = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId);
  return t ? t.url : '';
});

test('r1 una bozza rientrata arriva nell\'editor senza salto: il testo del velo finisce dove l\'editor lo disegna', async ({ app }) => {
  test.setTimeout(60_000);
  const h = await finestraCon(app, (u) => u.startsWith('filo://newtab') && !u.includes('incognito'));
  await expect(h.locator('#tieni .dash-carta[data-tipo="editor"]')).toBeVisible({ timeout: 15_000 });
  // La posizione della prima lettera vera del velo, a ogni fotogramma dell'apertura.
  await h.evaluate(() => {
    window.__lettera = [];
    const guarda = () => {
      const v = document.querySelector('.dash-velo-editor');
      const p = v && v.querySelector('.dash-velo-testo p');
      const n = p && p.firstChild;
      if (n && n.nodeType === 3) {
        const i = n.textContent.search(/\S/);
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        window.__lettera.push(r.getBoundingClientRect().toJSON());
      }
      requestAnimationFrame(guarda);
    };
    requestAnimationFrame(guarda);
  });
  // Un testo incollato da una mail, col rientro.
  await h.fill('#input', '    Caro condominio,\n    vi scrivo per la riunione.');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toMatch(/^filo:\/\/editor\//);
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await expect(ed.locator('#doc p').first()).toContainText('Caro condominio,');
  const fotogrammi = await h.evaluate(() => window.__lettera);
  expect(fotogrammi.length).toBeGreaterThan(3);
  const ultimo = fotogrammi[fotogrammi.length - 1];
  const vero = await ed.evaluate(() => {
    const n = document.querySelector('#doc p').firstChild;
    const i = n.textContent.search(/\S/);
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + 1);
    return r.getBoundingClientRect().toJSON();
  });
  expect(Math.abs(ultimo.left - vero.left), `velo ${ultimo.left}, editor ${vero.left}`).toBeLessThan(2);
});
