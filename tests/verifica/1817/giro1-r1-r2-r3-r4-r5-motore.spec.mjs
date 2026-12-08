// Verifica #1817 giro 1: le porte del motore che agisce nelle pagine (invii senza conferma, scontrino, credenziali, costi, tetto).
import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { livelloAutonomia, DOPO_UNA_RICERCA } from '../../helpers/autonomia.mjs';

async function server(pagine) {
  const ricevuti = [];
  const s = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const p = req.url.split('?')[0];
      if (req.method !== 'GET') ricevuti.push({ metodo: req.method, url: req.url, corpo });
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8">${pagine[p] || '<title>Fatto</title><p>Ricevuto</p>'}`);
    });
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${s.address().port}`, ricevuti, chiudi: () => s.close() };
}
const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

test('r1 un modulo che il sito invia da un pulsante «Avanti» qualunque parte senza conferma', async ({ app, openTab }) => {
  const s = await server({
    '/nuova': `<title>Nuova partita</title><form id="f"><label for="n">Nome partita</label><input id="n" name="nome">
<button type="button" id="b">Avanti</button></form>
<script>document.getElementById('b').addEventListener('click', () => fetch('/partite', { method: 'POST', body: document.getElementById('n').value }));</script>`,
  });
  try {
    await livelloAutonomia(app, 'default');
    const url = `${s.base}/nuova`;
    await openTab(url);
    const letta = await esegui(app, { type: 'ELEMENTI_PAGINA', url });
    expect(letta.output.testo).toMatch(/\[2 pulsante\] Avanti/);
    const scritto = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: 1, testo: 'Commander' });
    expect(scritto.executed).toBe(true);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 2 });
    await attesa(800);
    expect(s.ricevuti, 'il modulo compilato da Filo non arriva al sito senza il sì').toEqual([]);
    expect(r.needsConfirm, 'mandare quello che Filo ha scritto chiede conferma').toBeTruthy();
  } finally { s.chiudi(); }
});

test('r1 una tendina che invia il modulo appena cambia parte senza conferma', async ({ app, openTab }) => {
  const s = await server({
    '/ordina': `<title>Prenota</title><form method="post" action="/prenota"><label for="t">Turno</label>
<select id="t" name="turno" onchange="this.form.submit()"><option>scegli</option><option>Venerdì 21:00</option></select></form>`,
  });
  try {
    await livelloAutonomia(app, 'default');
    const url = `${s.base}/ordina`;
    await openTab(url);
    await esegui(app, { type: 'ELEMENTI_PAGINA', url });
    const r = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: 1, testo: 'Venerdì 21:00' });
    await attesa(1000);
    expect(s.ricevuti, 'il modulo non parte senza il sì').toEqual([]);
    expect(r.needsConfirm, 'una scelta che invia il modulo chiede conferma').toBeTruthy();
  } finally { s.chiudi(); }
});

test('r2 lo scontrino prende il prezzo del banner o quello barrato invece di quello dell\'articolo', async ({ app, openTab }) => {
  const s = await server({
    '/cuffie': `<title>Cuffie Aurora</title><header><p>Spedizione gratuita sopra 29 €</p></header>
<main><h1>Cuffie Aurora</h1><p><s>79,90 €</s> <b>49,90 €</b></p><button id="b">Acquista ora</button></main>`,
  });
  try {
    await livelloAutonomia(app, 'default');
    const url = `${s.base}/cuffie`;
    await openTab(url);
    await esegui(app, { type: 'ELEMENTI_PAGINA', url });
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
    expect(r.needsConfirm).toBeTruthy();
    expect(r.describe, 'lo scontrino dice il prezzo che si paga').toContain('Importo: 49,90');
  } finally { s.chiudi(); }
});

test('r3 l\'email di un accesso in due passi (prima l\'utente, poi la password) Filo la scrive', async ({ app, openTab }) => {
  const s = await server({
    '/accedi': `<title>Accedi</title><h1>Accedi</h1><input type="email" id="identifierId" name="identifier" autocomplete="username webauthn" aria-label="Email o telefono">
<button type="button">Avanti</button>`,
  });
  try {
    const url = `${s.base}/accedi`;
    const vista = await openTab(url);
    await esegui(app, { type: 'ELEMENTI_PAGINA', url });
    const r = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: 1, testo: 'marco@example.com' });
    expect(await vista.evaluate(() => document.getElementById('identifierId').value), 'l\'utente di un accesso non lo scrive').toBe('');
    expect(r.output && r.output.credenziale).toBe(true);
  } finally { s.chiudi(); }
});

test('r4 a Normale, dopo aver letto la pagina, inviare un modulo chiede la parola «conferma» come un acquisto', async ({ app, openTab }) => {
  const s = await server({
    '/crea': `<title>Nuova partita</title><form method="post" action="/partite"><label for="n">Nome partita</label><input id="n" name="nome"><button>Crea</button></form>`,
  });
  try {
    await livelloAutonomia(app, 'default');
    const url = `${s.base}/crea`;
    await openTab(url);
    await esegui(app, { type: 'ELEMENTI_PAGINA', url });
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 2 }, DOPO_UNA_RICERCA);
    expect(r.needsConfirm, 'un modulo inviato è irreversibile: chiede «conferma» da scrivere').toBe(3);
  } finally { s.chiudi(); }
});

test('r5 il tetto per acquisto non ferma un acquisto in dollari', async ({ app, openTab }) => {
  const s = await server({
    '/tv': `<title>TV</title><h1>Televisore 65</h1><p>Total: $899.00</p><button>Buy now</button>`,
    '/tv-eur': `<title>TV</title><h1>Televisore 65</h1><p>Totale: 899,00 €</p><button>Acquista ora</button>`,
  });
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 50 } }));
    const eur = `${s.base}/tv-eur`;
    await openTab(eur);
    await esegui(app, { type: 'ELEMENTI_PAGINA', url: eur });
    const inEuro = await esegui(app, { type: 'CLICCA', url: eur, elemento: 1 });
    expect(inEuro.output && inEuro.output.oltreTetto, 'in euro il tetto ferma').toBe(true);
    const url = `${s.base}/tv`;
    await openTab(url);
    await esegui(app, { type: 'ELEMENTI_PAGINA', url });
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
    expect(r.output && r.output.oltreTetto, '899 dollari superano un tetto di 50 euro').toBe(true);
  } finally {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 0 } }));
    s.chiudi();
  }
});
