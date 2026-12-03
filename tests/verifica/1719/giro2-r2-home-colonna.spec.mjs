// Verifica #1719 giro 2, rilievo 2: sulla Home la pila spinta sopra la riga per scrivere copre le carte della colonna
// destra (a 1280 una carta intera col suo pulsante) e, a 960, la fine dell'ultima risposta di Filo.

import { test, expect } from '../../fixtures/electron.mjs';

const finestra = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const tm = win._filoTabs;
  const v = tm.avvisi.vista;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { vista: v ? v.getBounds() : null, visibile: !!v && v.getVisible(), scheda: t.view.getBounds(), zoom: t.view.webContents.getZoomFactor() };
});
async function carte(app, vista) {
  const g = await finestra(app);
  if (!g.visibile || !g.vista || !g.vista.height) return [];
  const rr = await vista.evaluate(() => [...document.querySelectorAll('.shell-notif.show')].map((c) => { const b = c.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; }));
  return rr.map((c) => ({ x: g.vista.x + Math.max(0, c.x), y: g.vista.y + Math.max(0, c.y), r: g.vista.x + Math.min(g.vista.width, c.r), b: g.vista.y + Math.min(g.vista.height, c.b) })).filter((c) => c.r > c.x && c.b > c.y);
}
const interseca = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;

// Quello che l'utente legge o clicca sulla Home fuori dalla riga per scrivere: le carte della colonna destra e il
// testo della conversazione.
function contenuti(page) {
  return page.evaluate(() => {
    const out = [];
    const vede = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight ? r : null; };
    for (const c of document.querySelectorAll('#tieni > *')) { const r = vede(c); if (r) out.push({ cosa: `carta «${(c.textContent || '').trim().slice(0, 20)}»`, x: r.left, y: r.top, r: r.right, b: r.bottom }); }
    const giro = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = giro.nextNode(); n; n = giro.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || !el || el.closest('#right, #inputForm, script, style, [hidden]')) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) if (r.width > 4 && r.height > 4 && r.top < innerHeight && r.bottom > 0) out.push({ cosa: `testo «${n.textContent.trim().slice(0, 30)}»`, x: r.left, y: r.top, r: r.right, b: r.bottom });
    }
    return out;
  });
}

for (const [W, H] of [[1280, 840], [960, 760]]) {
  test(`r2 Home a ${W}: l'avviso non copre le carte della colonna destra né il testo della conversazione`, async ({ app, shell, avvisi }) => {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(w, h), [W, H]);
    let page = null;
    await expect.poll(() => { page = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } }); return !!page; }, { timeout: 10_000 }).toBe(true);
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8000 });
    await shell.evaluate(() => window.filoNotify('Scaricato: Fattura_Energia_Elettrica_settembre_2026.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }, { label: 'Apri cartella', onClick: () => {} }] }));
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
    await page.waitForTimeout(1000);
    const g = await finestra(app);
    const cc = await carte(app, vista);
    expect(cc.length, 'l\'avviso non si vede').toBe(1);
    const coperti = (await contenuti(page))
      .map((q) => ({ ...q, x: g.scheda.x + q.x * g.zoom, y: g.scheda.y + q.y * g.zoom, r: g.scheda.x + q.r * g.zoom, b: g.scheda.y + q.b * g.zoom }))
      .filter((q) => interseca(cc[0], q)).map((q) => q.cosa);
    expect(coperti, 'l\'avviso copre').toEqual([]);
  });
}
