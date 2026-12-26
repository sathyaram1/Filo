import { test, expect } from '../../fixtures/electron.mjs';

const pagina = (t) => `<!doctype html><html><head><title>${t}</title></head><body style="margin:0;height:1400px"><h1>${t}</h1></body></html>`;
const T = `BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs`;

for (const n of [3, 12, 16]) {
  test(`sonda ${n}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120_000);
    const page = await testServer.openReady(openTab, pagina('Davanti'));
    await app.evaluate(({ BrowserWindow }, { url, n }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
      const a = tm.activeId;
      for (let i = 0; i < n; i++) tm.openTab(`${url}?n=${i}`, { activate: false });
      tm.activate(a);
    }, { url: page.url(), n });
    await page.waitForTimeout(6000);
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true); });
    await page.waitForTimeout(800);
    await page.mouse.move(400, 300); await page.mouse.move(400, 0); await page.waitForTimeout(1200);
    let fila = null;
    await expect.poll(() => { fila = app.windows().find((w) => w.url().startsWith('filo://shell/fila-schermo-intero.html')); return !!fila; }).toBe(true);
    const foto = () => fila.evaluate(() => ({
      dpr: devicePixelRatio, w: innerWidth, h: innerHeight,
      sch: [...document.querySelectorAll('.tab')].map((t) => {
        const c = t.querySelector('.close'); const r = c.getBoundingClientRect(); const s = getComputedStyle(c);
        const q = t.getBoundingClientRect();
        const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return [Math.round(q.x), Math.round(q.width), Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), s.display, s.opacity, s.pointerEvents, e && e.closest('.close') ? 'X' : (e && e.className)].join(' ');
      }),
    }));
    console.log('PRIMA', JSON.stringify(await foto(), null, 1));
    await fila.evaluate(() => {
      window.__ev = [];
      for (const k of ['mousemove', 'mousedown', 'mouseup', 'click']) window.addEventListener(k, (e) => window.__ev.push(`${k} ${e.clientX},${e.clientY} ${e.target.className || e.target.tagName}`), true);
    });
    const r = await fila.evaluate(() => { const q = [...document.querySelectorAll('.tab .close')].at(-1).getBoundingClientRect(); return { x: Math.round(q.x + q.width / 2), y: Math.round(q.y + q.height / 2) }; });
    await fila.mouse.move(r.x, r.y); await fila.waitForTimeout(100);
    await fila.mouse.down(); await fila.waitForTimeout(80); await fila.mouse.up(); await fila.waitForTimeout(600);
    console.log('PUNTO', JSON.stringify(r), 'EV', JSON.stringify(await fila.evaluate(() => window.__ev)));
    console.log('DOPO', JSON.stringify((await foto()).sch.length));
  });
}
