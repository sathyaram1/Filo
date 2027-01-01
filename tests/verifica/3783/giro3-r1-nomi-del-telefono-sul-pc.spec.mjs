// #3783 giro 3 — ciò che il telefono riconosce come «guarda o si sposta» parte senza domanda anche sul computer.
import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const SCRITTE = ['Solo andata', 'Andata e ritorno', 'One way', 'Continua senza accedere', 'Opzioni', 'Risultati', 'Più economiche', '2 adulti, 1 bambino', 'Go back'];

test('r1 scegliere solo andata o tornare indietro non chiede', async ({ app }) => {
  test.setTimeout(60_000);
  const s = http.createServer((_q, r) => {
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.end(`<!doctype html><meta charset="utf-8"><title>Treni</title><main>${SCRITTE.map((t) => `<button type="button">${t}</button>`).join('')}</main>`);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${s.address().port}/treni`;
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'conservativo');
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false }); }, url);
    const fai = (action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_run_action', action: a }), { url, ...action });
    await expect.poll(async () => (await fai({ type: 'ELEMENTI_PAGINA' }))?.output?.testo || '', { timeout: 15_000 }).toContain('Go back');
    const chiedono = [];
    for (const [i, t] of SCRITTE.entries()) if (!(await fai({ type: 'CLICCA', elemento: i + 1 })).executed) chiedono.push(t);
    expect(chiedono).toEqual([]);
  } finally {
    s.close();
    await ripristina(app);
  }
});
