// #2890.2 giro 1, r1 — un gioco toglie la pedina mentre la trascini e la lasci fuori dalla finestra: nessun movimento del
// mouse sulla scheda spegne il segno «partito qui», e l'immagine che arriva dopo da un altro programma viene ignorata.
// Il dragend arriva comunque alla pedina staccata: la prova lo controlla, perché è la strada per curarlo.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { neiRiquadri } from '../../helpers/riquadri.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const statoAiuto = (app, page) => neiRiquadri(app, page, () => ({
  aperto: !!globalThis.SN_SIDEBAR?.isOpen?.(),
  allegati: globalThis.__filoSidebarTest?.allegati?.() || [],
}));

test('r1 pedina che sparisce lasciata fuori dalla finestra: dopo, un’immagine da un altro programma va all’Aiuto', async ({ app, openTab, testServer }) => {
  const url = testServer.asset(PNG, 'image/png');
  const dentro = testServer.html(`<!doctype html><html><body style="margin:0;height:100vh">
    <img id="pedina" src="${url}" style="position:absolute;left:20px;top:20px;width:48px;height:48px">
    <script>const p = document.getElementById('pedina');
      p.addEventListener('dragstart', () => setTimeout(() => p.remove(), 0));
      p.addEventListener('dragend', () => { window.finito = true; });</script></body></html>`);
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Gioco</title></head>
    <body style="margin:0;height:100vh"><iframe src="${dentro}" style="position:fixed;left:300px;top:0;width:400px;height:400px;border:0"></iframe></body></html>`);
  await expect.poll(() => page.frames().some((f) => f.url() === dentro)).toBe(true);
  const fr = page.frames().find((f) => f.url() === dentro);
  await fr.waitForLoadState('domcontentloaded');
  const p = join(cartellaInCasa('filo-test-2890-'), 'foto 1.png');
  writeFileSync(p, PNG);

  // Presa vera nel riquadro, poi il gesto esce dalla finestra: nessun bersaglio, nessun movimento sulla scheda.
  const s = await page.context().newCDPSession(page);
  await s.send('Input.setInterceptDrags', { enabled: true });
  const r = await page.frameLocator('iframe').locator('#pedina').boundingBox();
  const preso = new Promise((ok) => s.once('Input.dragIntercepted', (e) => ok(e.data)));
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x + 24, y: r.y + 24, button: 'left', buttons: 1, clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + 54, y: r.y + 54, button: 'left', buttons: 1 });
  const data = { ...(await preso), files: [p] };
  for (const type of ['dragEnter', 'dragOver', 'dragCancel']) await s.send('Input.dispatchDragEvent', { type, x: 150, y: 250, data });
  await s.send('Input.setInterceptDrags', { enabled: false }).catch(() => {});
  await s.detach().catch(() => {});
  await expect.poll(() => fr.evaluate(() => !document.getElementById('pedina') && window.finito === true)).toBe(true);

  // Un'immagine presa da un altro browser, lasciata sulla pagina.
  const items = [{ mimeType: 'text/uri-list', data: url }, { mimeType: 'text/html', data: `<img src="${url}">` }];
  const s2 = await page.context().newCDPSession(page);
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s2.send('Input.dispatchDragEvent', { type, x: 150, y: 250, data: { items, files: [p], dragOperationsMask: 1 } });
  await s2.detach().catch(() => {});
  await expect.poll(() => statoAiuto(app, page), { timeout: 8_000 }).toMatchObject({ aperto: true, allegati: [{ nome: 'foto 1.png' }] });
});
