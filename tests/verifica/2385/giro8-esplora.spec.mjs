// Verifica #2385 giro 8, esplorazione: processi separati e pagina lasciata dietro un'altra scheda per qualche minuto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const W = (app, fn, arg) => app.evaluate(fn, arg);
const aperte = (app) => W(app, ({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle.aperte());
const pids = (app) => W(app, ({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return [...w._filoTabs.pagineBolle.vive.values()].filter((v) => v.wc && !v.wc.isDestroyed()).map((v) => v.wc.getOSProcessId());
});
const CONTATORE = (n) => `<body style="margin:12px;font:15px system-ui"><p>Contatore ${n}</p><button id="b">+1</button><span id="n">0</span>`
  + '<script>let n=0;document.getElementById("b").onclick=()=>{document.getElementById("n").textContent=++n;};</script></body>';

test('processi separati e pagina dietro un\'altra scheda per sei minuti', async ({ app, testServer }) => {
  test.setTimeout(600000);
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', CONTATORE(1), 'Uno'), pagina('p2', CONTATORE(2), 'Due')));
    await chiedi(page, 'fammi due contatori');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(2);
    await page.waitForTimeout(1500);
    const p = await pids(app);
    console.log('PIDS', JSON.stringify(p));
    const url = testServer.html('<title>Altro</title><p>altro sito</p>');
    const homeId = await W(app, ({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs; return tm.activeId; });
    await W(app, ({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.openTab(u, { activate: true }), url);
    await page.waitForTimeout(6 * 60 * 1000);
    console.log('APERTE DOPO', JSON.stringify(await aperte(app)));
    await W(app, ({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activate(id), homeId);
    await page.waitForTimeout(2000);
    console.log('FERME', await page.locator('.dash-pagina-ferma').count());
    expect(await page.locator('.dash-pagina-ferma').count()).toBe(0);
  } finally {
    await ripristina(app);
  }
});
