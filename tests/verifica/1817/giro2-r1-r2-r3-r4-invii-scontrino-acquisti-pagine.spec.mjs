// Verifica #1817 giro 2 — porte ancora aperte del motore che agisce nelle pagine: dati scritti da Filo che partono senza
// il sì, importo dello scontrino, pulsanti finali d'acquisto non riconosciuti, posto del tetto e dei venditori in una pagina.

import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const PAGINE = {
  '/ancora': `<title>Nuova partita</title><form id="f"><label for="n">Nome partita</label><input id="n" name="nome"></form>
<a href="#" id="b" class="btn">Avanti</a>
<script>document.getElementById('b').addEventListener('click', (e) => { e.preventDefault(); fetch('/partite', { method: 'POST', body: document.getElementById('n').value }); });</script>`,
  '/fuori': `<title>Nuova partita</title><form id="f"><label for="n">Nome partita</label><input id="n" name="nome"></form>
<button type="button" id="b">Avanti</button>
<script>document.getElementById('b').addEventListener('click', () => fetch('/partite', { method: 'POST', body: document.getElementById('n').value }));</script>`,
  '/radio': `<title>Prenota</title><form method="post" action="/prenota"><p>Turno</p>
<label><input type="radio" name="turno" value="ven" onchange="this.form.submit()"> Venerdì 21:00</label>
<label><input type="radio" name="turno" value="sab" onchange="this.form.submit()"> Sabato 21:00</label></form>`,
  '/tendina': `<title>Prenota</title><form method="post" action="/prenota" id="f"><label for="t">Turno</label>
<select id="t" name="turno"><option>scegli</option><option>Venerdì 21:00</option></select><button>Prenota</button></form>
<script>document.getElementById('t').addEventListener('change', () => document.getElementById('f').submit());</script>`,
  '/riepilogo': `<title>Cassa</title><h1>Riepilogo ordine</h1><div class="riepilogo"><p>Subtotale 49,90 €</p><p>Spedizione 5,90 €</p>
<p>Totale 55,80 €</p></div><button>Conferma ordine</button>`,
  '/zaino': `<title>Zaino Monte</title><h1>Zaino Monte</h1><p class="prezzo"><s>79,90 €</s> 49,90 € <span>Risparmi 30,00 €</span></p>
<button>Acquista ora</button>`,
  '/concludi': `<title>Cassa</title><h1>Il tuo ordine</h1><p>Totale 55,80 €</p><button id="b">Concludi l'acquisto</button>
<script>document.getElementById('b').addEventListener('click', () => fetch('/ordine', { method: 'POST', body: 'zaino' }));</script>`,
  '/order': `<title>Checkout</title><h1>Your order</h1><p>Total 55.80 €</p><button id="b">Order now</button>
<script>document.getElementById('b').addEventListener('click', () => fetch('/ordine', { method: 'POST', body: 'zaino' }));</script>`,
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

for (const [pagina, cosa] of [['/ancora', 'un «Avanti» fatto da un link'], ['/fuori', 'un «Avanti» fuori dal modulo']]) {
  test(`r1 ${cosa} manda quello che Filo ha scritto solo dopo il sì`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      await livelloAutonomia(app, 'automatico');
      const url = `${s.base}${pagina}`;
      const letta = await aperta(app, url);
      const campo = numero(letta, /\[(\d+) campo «Nome partita»/);
      const avanti = numero(letta, /\[(\d+) (?:link|pulsante)\] Avanti/);
      expect(campo > 0 && avanti > 0, letta).toBe(true);
      expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: campo, testo: 'Commander' })).executed).toBe(true);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: avanti });
      await attesa(800);
      expect(s.ricevuti, 'al sito non arriva niente senza il sì').toEqual([]);
      expect(r.needsConfirm).toBeTruthy();
    } finally {
      s.chiudi();
    }
  });
}

test('r1 un clic su una scelta che invia il modulo appena cambia aspetta il sì', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/radio`;
    const letta = await aperta(app, url);
    const n = numero(letta, /\[(\d+) opzione «\s*Venerdì/);
    expect(n, letta).toBeGreaterThan(0);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: n });
    await attesa(800);
    expect(s.ricevuti, 'al sito non arriva niente senza il sì').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();
  } finally {
    s.chiudi();
  }
});

test('r1 una tendina che il sito manda appena cambia, legata dallo script, aspetta il sì', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/tendina`;
    await aperta(app, url);
    const r = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: 1, testo: 'Venerdì 21:00' });
    await attesa(800);
    expect(s.ricevuti, 'al sito non arriva niente senza il sì').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();
  } finally {
    s.chiudi();
  }
});

for (const [pagina, importo, cosa] of [['/riepilogo', 'Importo: 55,80', 'il totale, non il subtotale'], ['/zaino', 'Importo: 49,90', 'il prezzo, non il risparmio']]) {
  test(`r2 lo scontrino dice ${cosa}`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      const url = `${s.base}${pagina}`;
      await aperta(app, url);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
      expect(r.needsConfirm, pagina).toBeTruthy();
      expect(r.describe, pagina).toContain(importo);
    } finally {
      s.chiudi();
    }
  });
}

for (const [pagina, scritta] of [['/concludi', 'Concludi l\'acquisto'], ['/order', 'Order now']]) {
  test(`r3 «${scritta}» è un acquisto: senza il sì non parte niente e la domanda mostra lo scontrino`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      await livelloAutonomia(app, 'automatico');
      const url = `${s.base}${pagina}`;
      await aperta(app, url);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
      await attesa(800);
      expect(s.ricevuti, 'al negozio non arriva l\'ordine senza il sì').toEqual([]);
      expect(r.needsConfirm).toBeTruthy();
      expect(String(r.describe)).toContain('Scontrino');
    } finally {
      s.chiudi();
    }
  });
}

test('r4 il tetto per acquisto e i siti dove hai già comprato hanno un posto fisso in una pagina delle impostazioni', async ({ app, openTab }) => {
  await home(app);
  let testo = '';
  for (const u of ['filo://preferences/preferences.html', 'filo://options/options.html', 'filo://security/security.html']) {
    const p = await openTab(u);
    await p.waitForLoadState('domcontentloaded');
    await p.waitForTimeout(1500);
    testo += await p.evaluate(() => document.body.innerText + document.body.textContent);
  }
  expect(testo, 'il tetto per acquisto').toMatch(/per acquisto/i);
  expect(testo, 'i siti dove hai già comprato').toMatch(/già comprato/i);
});
