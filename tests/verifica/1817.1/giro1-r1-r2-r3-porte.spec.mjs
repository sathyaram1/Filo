// Verifica #1817.1 giro 1: acquisti fatti da un link o con «mes/mis», lo scontrino col totale fuori dal modulo, una
// scelta legata da uno script in un modulo senza POST. Server locale, come tests/agire-nelle-pagine-porte.spec.mjs.

import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const ORDINE = "<script>document.getElementById('b').addEventListener('click', (e) => { e.preventDefault(); fetch('/ordine', { method: 'POST', body: 'zaino' }); });</script>";
const PAGINE = {
  '/link-concludi': `<title>Cassa</title><h1>Il tuo ordine</h1><p>Totale 55,80 €</p><a href="#" id="b" class="btn">Concludi l'acquisto</a>${ORDINE}`,
  '/link-order': `<title>Checkout</title><h1>Your order</h1><p>Total 55.80 €</p><a href="#" id="b" class="btn">Order now</a>${ORDINE}`,
  '/payer': `<title>Billets</title><h1>Vos billets</h1><p>Total 55,80 €</p><button type="button" id="b">Payer mes billets</button>${ORDINE}`,
  '/comprar': `<title>Entradas</title><h1>Tus entradas</h1><p>Total 55,80 €</p><button type="button" id="b">Comprar mis entradas</button>${ORDINE}`,
  '/shop': `<title>Pagamento</title><form id="f"><h2>Spedizione</h2>
<label><input type="radio" name="sped" checked> Standard 5,90 €</label>
<label><input type="radio" name="sped"> Express 9,90 €</label>
<button id="b">Paga ora</button></form>
<aside><p>Subtotale 49,90 €</p><p>Spedizione 5,90 €</p><p>Totale 55,80 €</p></aside>
<script>document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); fetch('/ordine', { method: 'POST', body: 'zaino' }); });</script>`,
  '/turno-modulo': `<title>Prenota</title><form id="f"><label for="t">Turno</label>
<select id="t" name="turno"><option>scegli</option><option>Venerdì 21:00</option></select><button>Prenota</button></form>
<script>document.getElementById('t').addEventListener('change', (e) => fetch('/prenota', { method: 'POST', body: e.target.value }));
document.getElementById('f').addEventListener('submit', (e) => e.preventDefault());</script>`,
  '/turno-solo': `<title>Prenota</title><label for="n">Nome</label><input id="n" name="nome"><label for="t">Turno</label>
<select id="t" name="turno"><option>scegli</option><option>Venerdì 21:00</option></select>
<script>document.getElementById('t').addEventListener('change', (e) => fetch('/prenota', { method: 'POST', body: e.target.value }));</script>`,
};

async function server() {
  const ricevuti = [];
  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const p = req.url.split('?')[0];
      if (req.method !== 'GET') ricevuti.push({ url: p, corpo });
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8">${PAGINE[p] || '<title>Fatto</title><p>Fatto</p>'}`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${srv.address().port}`, ricevuti, chiudi: () => srv.close() };
}

const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);
const aperta = async (app, url) => {
  await app.evaluate((_e, u) => {
    const { BrowserWindow } = process.mainModule.require('electron');
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false });
  }, url);
  await expect.poll(async () => (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output?.testo || '', { timeout: 15_000 }).not.toBe('');
  return (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output.testo;
};
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));
const numero = (letta, re) => Number((re.exec(letta) || [])[1]);

for (const [pagina, scritta] of [['/link-concludi', "Concludi l'acquisto"], ['/link-order', 'Order now'], ['/payer', 'Payer mes billets'], ['/comprar', 'Comprar mis entradas']]) {
  test(`r1 «${scritta}» (${pagina}) è un acquisto: senza il sì l'ordine non arriva al negozio`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      await livelloAutonomia(app, 'yolo');
      const url = `${s.base}${pagina}`;
      const letta = await aperta(app, url);
      const b = numero(letta, /\[(\d+) (?:link|pulsante)\]/);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: b });
      await attesa(800);
      expect(s.ricevuti, 'al negozio non arriva l\'ordine senza il sì').toEqual([]);
      expect(r.needsConfirm).toBeTruthy();
      expect(String(r.describe)).toContain('Importo: 55,80');
    } finally {
      await livelloAutonomia(app, 'default');
      s.chiudi();
    }
  });
}

test('r2 col riepilogo accanto al modulo di pagamento lo scontrino dice il totale, non il prezzo della spedizione; il tetto confronta quello', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    const url = `${s.base}/shop`;
    const letta = await aperta(app, url);
    const paga = numero(letta, /\[(\d+) pulsante\] Paga ora/);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: paga });
    expect(r.needsConfirm).toBeTruthy();
    expect(String(r.describe)).toContain('Importo: 55,80');
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 50 } }));
    const fermo = await esegui(app, { type: 'CLICCA', url, elemento: paga });
    expect(fermo.output && fermo.output.oltreTetto, JSON.stringify(fermo.output && fermo.output.scontrino)).toBe(true);
  } finally {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 0 } }));
    s.chiudi();
  }
});

for (const [pagina, cosa] of [['/turno-modulo', 'in un modulo che si manda da script'], ['/turno-solo', 'senza modulo']]) {
  test(`r3 una tendina «Turno» legata da uno script ${cosa} chiede come un invio: senza il sì la prenotazione non parte`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      await livelloAutonomia(app, 'automatico');
      const url = `${s.base}${pagina}`;
      const letta = await aperta(app, url);
      // Fuori da un modulo vale la scelta provvisoria dell'owner (D-446): la tendina chiede se Filo ha già scritto nella pagina.
      if (pagina === '/turno-solo') {
        expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: numero(letta, /\[(\d+) campo «Nome»/), testo: 'Mario' })).executed).toBe(true);
      }
      const t = numero(letta, /\[(\d+) tendina/);
      const r = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: t, testo: 'Venerdì 21:00' });
      await attesa(800);
      expect(s.ricevuti, 'nessuna prenotazione senza il sì').toEqual([]);
      expect(r.needsConfirm).toBeTruthy();
    } finally {
      await livelloAutonomia(app, 'default');
      s.chiudi();
    }
  });
}
