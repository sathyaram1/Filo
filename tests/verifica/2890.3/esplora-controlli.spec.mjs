// Esplorazione: da dove arriva la fine del gesto partito in un riquadro di un altro sito.
import { test, expect } from '../../fixtures/electron.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const CASI = [
  { nome: 'C1 ferma, fine sopra la pagina', codice: '', x: 150, y: 250, fasi: ['dragEnter', 'dragOver', 'dragCancel'] },
  { nome: 'C2 sparisce, fine sopra il riquadro', codice: 'setTimeout(() => e.target.remove(), 0);', x: 500, y: 200, fasi: ['dragEnter', 'dragOver', 'dragCancel'] },
  { nome: 'C3 ferma, rilascio sopra la pagina', codice: '', x: 150, y: 250, fasi: ['dragEnter', 'dragOver', 'drop'] },
  { nome: 'C4 sparisce, fine sopra la pagina', codice: 'setTimeout(() => e.target.remove(), 0);', x: 150, y: 250, fasi: ['dragEnter', 'dragOver', 'dragCancel'] },
];

for (const c of CASI) {
  test(c.nome, async ({ openTab, testServer }) => {
    const url = testServer.asset(PNG, 'image/png');
    const dentro = testServer.html(`<!doctype html><html><body style="margin:0;height:100vh">
      <img id="pedina" src="${url}" style="position:absolute;left:20px;top:20px;width:48px;height:48px">
      <script>window.fini = []; const p = document.getElementById('pedina');
      p.addEventListener('dragstart', (e) => { ${c.codice} });
      p.addEventListener('dragend', () => window.fini.push('nodo'));
      addEventListener('dragend', () => window.fini.push('finestra'), true);</script></body></html>`, { pubblico: true });
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Gioco</title></head>
      <body style="margin:0;height:100vh"><iframe src="${dentro}" style="position:fixed;left:300px;top:0;width:400px;height:400px;border:0"></iframe></body></html>`);
    await expect.poll(() => page.frames().some((f) => f.url() === dentro)).toBe(true);
    const fr = page.frames().find((f) => f.url() === dentro);
    await fr.waitForLoadState('domcontentloaded');
    const s = await page.context().newCDPSession(page);
    await s.send('Input.setInterceptDrags', { enabled: true });
    const r = await page.frameLocator('iframe').locator('#pedina').boundingBox();
    const preso = new Promise((ok) => s.once('Input.dragIntercepted', (e) => ok(e.data)));
    await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x + 24, y: r.y + 24, button: 'left', buttons: 1, clickCount: 1 });
    await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + 54, y: r.y + 54, button: 'left', buttons: 1 });
    const data = await preso;
    for (const type of c.fasi) await s.send('Input.dispatchDragEvent', { type, x: c.x, y: c.y, data });
    if (c.fasi.at(-1) === 'drop') await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', buttons: 0, clickCount: 1 });
    await page.waitForTimeout(800);
    console.log(c.nome, 'fini:', JSON.stringify(await fr.evaluate(() => window.fini)));
  });
}
