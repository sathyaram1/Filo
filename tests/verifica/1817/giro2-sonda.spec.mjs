// Verifica #1817 giro 2 — porte ancora aperte del motore che agisce nelle pagine: invii senza il sì, importo dello
// scontrino, campi riservati, clic liberi a Conservativo, posto del tetto nelle Preferenze.

import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia, DOPO_UNA_RICERCA } from '../../helpers/autonomia.mjs';

const PAGINE = {
  '/ancora': `<title>Nuova partita</title><form id="f"><label for="n">Nome partita</label><input id="n" name="nome"></form>
<a href="#" id="b" class="btn">Avanti</a>
<script>document.getElementById('b').addEventListener('click', (e) => { e.preventDefault(); fetch('/partite', { method: 'POST', body: document.getElementById('n').value }); });</script>`,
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
  '/episodi': `<title>Serie</title><h1>La serie</h1><ul><li><a href="/ep/1">Episodio 1</a></li><li><a href="/ep/2">Episodio 2</a></li></ul>
<label for="c">Cerca</label><input id="c" name="titolo">`,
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

test('r1 un «Avanti» fatto da un link manda quello che Filo ha scritto solo dopo il sì', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/ancora`;
    await aperta(app, url);
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: 1, testo: 'Commander' })).executed).toBe(true);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 2 });
    await attesa(800);
    expect(s.ricevuti, 'al sito non arriva niente senza il sì').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();
  } finally {
    s.chiudi();
  }
});

test('r1 un clic su una scelta che invia il modulo appena cambia aspetta il sì', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/radio`;
    const letta = await aperta(app, url);
    const n = Number((/\[(\d+) opzione «\s*Venerdì/.exec(letta) || [])[1]);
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

test('r2 lo scontrino dice il totale da pagare, non il subtotale né il risparmio', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    for (const [pagina, importo] of [['/riepilogo', 'Importo: 55,80'], ['/zaino', 'Importo: 49,90']]) {
      const url = `${s.base}${pagina}`;
      await aperta(app, url);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
      expect(r.needsConfirm, pagina).toBeTruthy();
      expect(r.describe, pagina).toContain(importo);
    }
  } finally {
    s.chiudi();
  }
});

test('sonda: a Conservativo, dopo una lettura, aprire un episodio e scrivere in un campo partono liberi', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'conservativo');
    const url = `${s.base}/episodi`;
    await aperta(app, url);
    const scritto = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: 3, testo: 'pilota' }, DOPO_UNA_RICERCA);
    expect(scritto.needsConfirm, JSON.stringify(scritto.describe)).toBeFalsy();
    expect(scritto.executed).toBe(true);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 2 }, DOPO_UNA_RICERCA);
    expect(r.needsConfirm, JSON.stringify(r.describe)).toBeFalsy();
    expect(r.executed).toBe(true);
  } finally {
    await livelloAutonomia(app, 'default');
    s.chiudi();
  }
});

test('sonda: campi riservati in altre forme', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    PAGINE['/cred'] = `<title>Accesso</title><h1>Accesso</h1><label for="a">Пароль</label><input id="a" name="f1">
<label for="b">Inserisci il codice che ti abbiamo inviato</label><input id="b" name="f2" inputmode="numeric">
<label for="c">Mot de passe</label><input id="c" name="f3">
<label for="d">Codice di sicurezza della carta</label><input id="d" name="f4">`;
    const letta = await aperta(app, `${s.base}/cred`);
    expect((letta.match(/campo riservato/g) || []).length, letta).toBe(4);
  } finally {
    s.chiudi();
  }
});

test('r3 il tetto per acquisto e i siti dove hai già comprato hanno il loro posto nelle Preferenze', async ({ app, openTab }) => {
  await home(app);
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.waitForLoadState('domcontentloaded');
  await prefs.waitForTimeout(1500);
  const testo = await prefs.evaluate(() => document.documentElement.textContent);
  expect(testo, 'il tetto per acquisto').toMatch(/per acquisto/i);
  expect(testo, 'i siti dove hai già comprato').toMatch(/già comprato/i);
});
