// #4303 giro 2, rilievo 1: in un gioco la barra non si apre mai, qualunque sia la misura del suo riquadro di disegno.
import { test, expect } from '../../fixtures/electron.mjs';
import { tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const gioco = (w, h) => `<!doctype html><title>Gioco</title><body><canvas id="c" width="${w}" height="${h}" style="display:block;margin:20px auto;border:1px solid"></canvas><script>
  const giu = {}; window.x = 10; onkeydown = (e) => { giu[e.key] = 1; }; onkeyup = (e) => { giu[e.key] = 0; };
  (function f() { if (giu.d) x += 3; const g = c.getContext('2d'); g.clearRect(0, 0, ${w}, ${h}); g.fillRect(x % ${w}, 100, 20, 20); requestAnimationFrame(f); })();
</script></body>`;

const tasto = (app, type) => app.evaluate(({ webContents }, type) => {
  const wc = webContents.getFocusedWebContents();
  wc.sendInputEvent({ type, keyCode: 'd' });
  if (type === 'keyDown') wc.sendInputEvent({ type: 'char', keyCode: 'd' });
}, type);

for (const [w, h] of [[480, 360], [640, 480], [800, 600]]) {
  test(`r1 gioco ${w}x${h}: D muove e si ferma quando la lascio, la barra non compare`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, gioco(w, h));
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta)).toBe(true);
    await tastieraAllaPagina(app);
    await tasto(app, 'keyDown');
    await page.waitForTimeout(500);
    await tasto(app, 'keyUp');
    await page.waitForTimeout(300);
    const fermo = await page.evaluate(() => window.x);
    expect(fermo).toBeGreaterThan(10);
    await page.waitForTimeout(400);
    expect.soft(await page.evaluate(() => window.x), 'lasciato il tasto, il personaggio si ferma').toBe(fermo);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.barraVisibile())).toBe(false);
  });
}
