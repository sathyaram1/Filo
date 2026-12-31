// Verifica #2294.1, giro 1: sola esplorazione (tempi del rifiuto dei cookie), esce col commit della critica.
import { test } from '../../fixtures/electron.mjs';

const BANNER = (extra = '') => `<!doctype html><title>g</title><body><h1>Notizie</h1><p>testo</p><div id="b" style="position:fixed;bottom:0;width:90%;height:90px;background:#eee">Usiamo i cookie per le statistiche e la pubblicità, coi nostri partner. <button id="ok">Accetta tutto</button> <button id="no">Rifiuta tutto</button></div>
<script>document.getElementById('no').onclick = () => { window.__rif = performance.now(); document.getElementById('b').remove(); };${extra}</script>`;

test('e4 quanto ci mette il rifiuto, davanti e in una scheda dietro', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const t = [];
  for (let i = 0; i < 25; i++) {
    const page = await openTab(testServer.html(BANNER()));
    await page.waitForFunction(() => window.__rif, null, { timeout: 15000 }).catch(() => {});
    t.push(await page.evaluate(() => Math.round(window.__rif || -1)));
  }
  console.log('RIFIUTO davanti', JSON.stringify(t));
  const url = testServer.html(BANNER());
  await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((k) => k._filoTabs);
    w._filoTabs.openTab ? w._filoTabs.openTab(u, { active: false, background: true }) : w._filoTabs.create(u, { active: false });
  }, url).catch((e) => console.log('APRI', String(e).slice(0, 200)));
  await new Promise((r) => setTimeout(r, 5000));
  const r = await app.evaluate(async ({ webContents }, u) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === u);
    return wc ? wc.executeJavaScript('[Math.round(window.__rif || -1), document.visibilityState]') : null;
  }, url);
  console.log('RIFIUTO dietro', JSON.stringify(r));
});
