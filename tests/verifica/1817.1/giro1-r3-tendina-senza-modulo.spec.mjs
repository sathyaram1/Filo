// Verifica #1817.1 giro 1, rilievo 3: la tendina legata da uno script fuori da ogni modulo. Il caso nel modulo è chiuso
// (tests/agire-nelle-pagine-porte.spec.mjs); questo aspetta la scelta dell'owner, per ora libero come la consigliata.

import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const PAGINA = `<title>Prenota</title><label for="t">Turno</label>
<select id="t" name="turno"><option>scegli</option><option>Venerdì 21:00</option></select>
<script>document.getElementById('t').addEventListener('change', (e) => fetch('/prenota', { method: 'POST', body: e.target.value }));</script>`;

async function server() {
  const ricevuti = [];
  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      if (req.method !== 'GET') ricevuti.push({ url: req.url, corpo });
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8">${req.url === '/turno-solo' ? PAGINA : '<title>Fatto</title><p>Fatto</p>'}`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${srv.address().port}`, ricevuti, chiudi: () => srv.close() };
}

const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

test('r3 una tendina «Turno» legata da uno script senza modulo chiede come un invio: senza il sì la prenotazione non parte', async ({ app }) => {
  test.fail(true, '#1817.1: una scelta fuori da ogni modulo, legata da uno script, parte senza conferma (scelta dell\'owner aperta)');
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/turno-solo`;
    await app.evaluate((_e, u) => {
      const { BrowserWindow } = process.mainModule.require('electron');
      BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false });
    }, url);
    await expect.poll(async () => (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output?.testo || '', { timeout: 15_000 }).toMatch(/tendina/);
    const letta = (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output.testo;
    const t = Number((/\[(\d+) tendina/.exec(letta) || [])[1]);
    const r = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: t, testo: 'Venerdì 21:00' });
    await attesa(800);
    expect(s.ricevuti, 'nessuna prenotazione senza il sì').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();
  } finally {
    await livelloAutonomia(app, 'default');
    s.chiudi();
  }
});
