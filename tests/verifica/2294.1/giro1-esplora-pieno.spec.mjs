// Verifica #2294.1, giro 1: sola esplorazione (schermo pieno e puntatore), esce col commit della critica.
import { test } from '../../fixtures/electron.mjs';

const premi = (app, x = 200, y = 200) => app.evaluate(async ({ BrowserWindow }, p) => {
  const w = BrowserWindow.getAllWindows().find((k) => k._filoTabs);
  w.focus(); const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents; wc.focus();
  for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
}, { x, y });
const schermo = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  return { cf: !!w._filoTabs.contentFullscreen, full: w.isFullScreen() };
});
const GIOCO = (cosa) => `<!doctype html><title>g</title><body style="margin:0"><canvas id="c" width="800" height="600" style="width:100vw;height:100vh"></canvas><script>
  const c = document.getElementById('c'); const x = c.getContext('2d'); let n = 0;
  const giro = () => { x.fillStyle = 'rgb(' + (n++ % 255) + ',40,90)'; x.fillRect(0, 0, 800, 600); requestAnimationFrame(giro); }; giro();
  window.esiti = []; window.clic = 0;
  c.addEventListener('click', async () => { clic++; try { await ${cosa}; esiti.push('ok'); } catch (e) { esiti.push(String(e)); } parent.postMessage(JSON.stringify([clic, esiti, !!document.fullscreenElement]), '*'); });
</script>`;

test('e2 gioco a tutta tela: puntatore bloccato col primo clic', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, GIOCO('c.requestPointerLock()'));
  await premi(app); await page.waitForTimeout(1200);
  console.log('LOCK', JSON.stringify(await page.evaluate(() => [window.esiti, !!document.pointerLockElement])));
});

test('e3 filmato in un riquadro di un altro sito: schermo pieno', async ({ app, openTab, testServer }) => {
  for (const altro of [false, true]) {
    let dentro = testServer.html(GIOCO('c.requestFullscreen()'));
    if (altro) dentro = dentro.replace('127.0.0.1', 'sito-pubblico.test');
    const page = await testServer.openReady(openTab, `<body style="margin:0"><p>Articolo</p><iframe allow="fullscreen" allowfullscreen src="${dentro}" style="width:600px;height:400px"></iframe><script>window.detto=[];addEventListener('message', (e) => detto.push(e.data))</script>`);
    await page.waitForTimeout(800);
    await premi(app, 200, 250); await page.waitForTimeout(1500);
    console.log('PIENO3', altro, JSON.stringify(await schermo(app)), await page.evaluate(() => [!!document.fullscreenElement, window.detto, innerWidth]));
    await page.evaluate(() => document.exitFullscreen().catch(() => {}));
    await page.waitForTimeout(500);
  }
});
