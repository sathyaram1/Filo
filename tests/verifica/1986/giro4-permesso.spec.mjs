// #1986 giro 4: un permesso chiesto dalla pagina presa pronta arriva all'utente come da una pagina qualunque.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

const nella = (app, codice) => app.evaluate(({ BrowserWindow }, c) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((x) => x.id === tm.activeId).view.webContents.executeJavaScript(c).catch(() => null);
}, codice);

for (const modo of ['mai', 'sempre']) {
  for (const [cosa, codice, frase] of [
    ['notifiche', 'Notification.requestPermission().then((x) => { window.r = x; })', /notifiche/],
    ['posizione', 'navigator.geolocation.getCurrentPosition(() => { window.r = "si"; }, (e) => { window.r = "no " + e.code; })', /posizione/],
    ['microfono', 'navigator.mediaDevices.getUserMedia({ audio: true }).then(() => { window.r = "si"; }, (e) => { window.r = e.name; })', /microfono/],
  ]) {
    test(`pagina pronta «${modo}»: ${cosa}`, async ({ app, shell, openTab }) => {
      const buio = [];
      const server = createServer((req, res) => {
        if (/prerender/.test(req.headers['sec-purpose'] || '')) buio.push(req.url);
        if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(`<!doctype html><title>${req.url}</title><body style="margin:0">${req.url === '/inizio' ? '<a style="display:block;height:30px" href="/uno">uno</a>' : `<button style="display:block;height:30px" onclick='${codice}'>chiedi</button>`}</body>`);
      });
      await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
      try {
        await app.evaluate(async (_e, m) => {
          globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
          globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
          await globalThis.SN_STORAGE.updateSettings({ precarico: { paginaPronta: m } });
        }, modo);
        const page = await openTab(`http://127.0.0.1:${server.address().port}/inizio`);
        await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
        await page.mouse.move(20, 12);
        if (modo === 'sempre') await expect.poll(() => buio, { timeout: 15_000 }).toEqual(['/uno']);
        await page.waitForTimeout(700);
        await page.mouse.down(); await page.mouse.up();
        await expect.poll(() => nella(app, 'location.pathname')).toBe('/uno');
        await expect.poll(() => nella(app, 'document.documentElement.dataset.filoContentReady || ""'), { timeout: 10_000 }).toBe('1');
        await app.evaluate(async ({ BrowserWindow }) => {
          const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
          const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
          for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 20, y: 12, button: 'left', clickCount: 1 }); await new Promise((ok) => setTimeout(ok, 40)); }
        });
        const barra = shell.locator('#permesso-bar');
        await expect(barra).toContainText(frase, { timeout: 8000 });
        await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
        await expect.poll(() => nella(app, 'window.r || ""'), { timeout: 8000 }).toMatch(/denied|no 1|NotAllowedError/);
      } finally { server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
    });
  }
}
