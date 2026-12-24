// Esplorazione: in Privacy massima la scheda in giudizio che rimanda a un altro sito resta nascosta e muta.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
const NEGOZIO = 'negozio-finto.test';
test.use({ hostInPiu: [RETE, NEGOZIO] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

for (const risposta of ['pubblicità', 'voluta']) {
  test(`rimando in Privacy massima: ${risposta}`, async ({ app, openTab, testServer, avvisi }) => {
    await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: 'privacy' } } }));
    await expect.poll(() => app.evaluate(() => globalThis.__filoCookies.currentMode(false)), { timeout: 5000 }).toBe('privacy');
    await app.evaluate(({ BrowserWindow }, r) => {
      globalThis.__d = []; globalThis.__coperta = []; globalThis.__voce = [];
      globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (m) => { globalThis.__d.push(m[1].content); await new Promise((ok) => setTimeout(ok, 1300)); return r; });
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      setInterval(() => {
        for (const t of tm.inGiudizio) {
          const wc = t.view.webContents; const b = t.view.getBounds();
          if (t.view.getVisible() && b.width > 0 && b.height > 0) globalThis.__coperta.push(wc.getURL());
          globalThis.__voce.push(`${wc.getURL().slice(0, 40)} muta=${wc.isAudioMuted()}`);
        }
      }, 20);
    }, risposta);
    const meta = su(testServer.html('<title>ARRIVO</title><body style="background:red">arrivo'), NEGOZIO);
    const s = createServer((req, res) => { res.writeHead(302, { Location: meta }); res.end(); });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    try {
      const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px" onclick="window.open('http://${RETE}:${s.address().port}/x')">Play</button>`, { pubblico: true }));
      await page.click('#b');
      const schede = () => app.evaluate(({ BrowserWindow }) => {
        const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
        return { u: tm.tabs.map((t) => t.view.webContents.getURL()), n: tm.inGiudizio.length, muta: tm.tabs.map((t) => t.view.webContents.isAudioMuted()) };
      });
      if (risposta === 'voluta') await expect.poll(async () => (await schede()).u.includes(meta), { timeout: 8000 }).toBe(true);
      else await expect((await avvisi()).locator('.shell-notif.show', { hasText: 'Bloccato popup' })).toBeVisible({ timeout: 8000 });
      const f = await app.evaluate(() => ({ d: globalThis.__d, c: [...new Set(globalThis.__coperta)], v: [...new Set(globalThis.__voce)] }));
      console.log(risposta, JSON.stringify(await schede()).slice(0, 500), JSON.stringify(f).slice(0, 900));
      expect(f.c).toEqual([]);
      expect(f.v.every((x) => x.endsWith('true'))).toBe(true);
      expect((await schede()).n).toBe(0);
      if (risposta !== 'voluta') expect((await schede()).u).not.toContain(meta);
    } finally { s.closeAllConnections?.(); s.close(); }
  });
}
