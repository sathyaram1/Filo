// #1817.1 — le porte rimaste aperte del motore che agisce nelle pagine: dati scritti da Filo che partono da un link, da
// un pulsante fuori dal modulo o da una scelta; il prezzo da pagare fra più prezzi; i pulsanti d'acquisto in ogni forma;
// le regole comuni di ricerca e d'accesso; una pagina letta dal motore rende «non fidato» il resto. Server locale.

import { test, expect } from './fixtures/electron.mjs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, fillConfirmInput, clickConfirm } from './helpers/confirm.mjs';

const ORDINE = "<script>document.getElementById('b').addEventListener('click', (e) => { e.preventDefault(); fetch('/ordine', { method: 'POST', body: 'zaino' }); });</script>";
const PAGINE = {
  '/ancora': `<title>Nuova partita</title><form id="f"><label for="n">Nome partita</label><input id="n" name="nome"></form>
<a href="#" id="b" class="btn">Avanti</a>
<script>document.getElementById('b').addEventListener('click', (e) => { e.preventDefault(); fetch('/partite', { method: 'POST', body: document.getElementById('n').value }); });</script>`,
  '/fuori': `<title>Nuova partita</title><form id="f"><label for="n">Nome partita</label><input id="n" name="nome"></form>
<button type="button" id="b">Avanti</button>
<script>document.getElementById('b').addEventListener('click', () => fetch('/partite', { method: 'POST', body: document.getElementById('n').value }));</script>`,
  '/via': `<title>Nuova partita</title><form id="f"><label for="n">Nome partita</label><input id="n" name="nome"></form>
<a href="/altrove" id="b">Le mie partite</a>
<script>document.getElementById('b').addEventListener('click', () => navigator.sendBeacon('/partite', document.getElementById('n').value));</script>`,
  '/altrove': '<title>Le mie partite</title><h1>Le mie partite</h1>',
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
  '/it/checkout': `<title>Riepilogo</title><h1>Riepilogo</h1><p>Carta salvata •••• 4242</p><p>Totale 55,80 €</p><button id="b">Continua</button>
<script>document.getElementById('b').addEventListener('click', () => fetch('/ordine', { method: 'POST', body: 'zaino' }));</script>`,
  '/forum': `<title>Discussione</title><h1>Discussione</h1><form id="f"><textarea name="text" aria-label="Risposta"></textarea><button>Rispondi</button></form>
<script>document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); fetch('/risposte', { method: 'POST', body: new FormData(e.target).get('text') }); });</script>`,
  '/cerca': `<title>Negozio</title><form action="/risultati"><input name="q" aria-label="Cerca"><button>Vai</button></form>`,
  '/accedi': `<title>Accedi</title><h1>Accedi</h1><input type="email" id="u" name="loginfmt" aria-label="Email o telefono"><button type="button">Avanti</button>`,
  '/newsletter': `<title>Notizie</title><h1>Notizie</h1><form method="post" action="/iscrizioni"><label for="e">La tua email</label><input type="email" id="e" name="email"><button>Iscriviti</button></form>`,
  '/link-concludi': `<title>Cassa</title><h1>Il tuo ordine</h1><p>Totale 55,80 €</p><a href="#" id="b" class="btn">Concludi l'acquisto</a>${ORDINE}`,
  '/payer': `<title>Billets</title><h1>Vos billets</h1><p>Total 55,80 €</p><button type="button" id="b">Payer mes billets</button>${ORDINE}`,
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
  '/nome-e-turno': `<title>Prenota</title><form method="post" action="/prenota" id="f"><label for="n">Nome</label><input id="n" name="nome">
<label for="t">Turno</label><select id="t" name="turno"><option>scegli</option><option>Venerdì 21:00</option></select></form>
<a href="#" id="b">Avanti</a>
<script>document.getElementById('b').addEventListener('click', (e) => { e.preventDefault(); fetch('/prenota', { method: 'POST', body: document.getElementById('n').value }); });</script>`,
  '/opzione-sola': `<title>Prenota</title><p>Turno</p><label><input type="radio" name="turno" value="ven"> Venerdì 21:00</label>
<button type="button" id="b">Avanti</button>
<script>document.getElementById('b').addEventListener('click', () => fetch('/prenota', { method: 'POST', body: (document.querySelector('input:checked') || {}).value || '' }));</script>`,
  '/cambia': `<title>Prenota</title><label for="t">Turno</label><select id="t" name="turno"><option>scegli</option><option>Venerdì 21:00</option><option>Sabato 21:00</option></select>
<form method="post" action="/prenota" id="f"><button>Prenota</button></form>
<script>document.getElementById('t').addEventListener('change', (e) => document.getElementById('f').prepend(e.target));</script>`,
  '/crea': `<title>Nuova partita</title><h1>Crea una partita</h1><form method="post" action="/partite"><label for="n">Nome partita</label>
<input id="n" name="nome" type="text"><button>Crea</button></form>`,
  // Come una posta sul web: i destinatari già messi sono tessere accanto al campo vuoto, il pulsante sta fuori dal modulo.
  '/posta': `<title>Posta</title><p>Da: scuola@posta.example</p><div role="dialog" aria-label="Nuovo messaggio"><form>
<div><input aria-label="Destinatari in A" value="io@posta.example"></div>
<div>${Array.from({ length: 7 }, (_, i) => `<span data-hovercard-id="genitore${i + 1}@posta.example">Genitore ${i + 1}</span>`).join('')}<input id="ccn" aria-label="Destinatari in Ccn"></div>
<div contenteditable="true" aria-label="Corpo del messaggio">Scrivete a segreteria@posta.example</div></form>
<div role="button" tabindex="0" id="b">Invia</div></div>
<script>document.getElementById('b').addEventListener('click', () => fetch('/mail', { method: 'POST', body: 'partita' }));</script>`,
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
const chiamata = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const schedaSu = (app, pezzo) => app.evaluate(({ BrowserWindow }, p) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = (w._filoTabs?.tabs || []).find((x) => { try { return x.view.webContents.getURL().includes(p); } catch (_) { return false; } });
    if (t) return t.view.webContents.getURL();
  }
  return null;
}, pezzo);

for (const [pagina, cosa] of [['/ancora', 'un «Avanti» fatto da un link'], ['/fuori', 'un «Avanti» fuori dal modulo']]) {
  test(`${cosa} manda quello che Filo ha scritto solo dopo il sì`, async ({ app }) => {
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
      expect(r.describe).toMatch(/Inviare/);
      expect((await esegui(app, { type: 'CLICCA', url, elemento: avanti }, { confirmed: true })).executed, 'col sì parte').toBe(true);
      await expect.poll(() => s.ricevuti.map((x) => `${x.url} ${x.corpo}`), { timeout: 10_000 }).toEqual(['/partite Commander']);
    } finally {
      s.chiudi();
    }
  });
}

test('una mail a molti da un sito di posta: una conferma sola che dice quanti e chi, e con un destinatario in più dopo il sì non parte', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/posta`;
    const letta = await aperta(app, url);
    const invia = numero(letta, /\[(\d+) pulsante\] Invia/);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: invia });
    expect(s.ricevuti, 'niente parte senza il sì').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();
    expect(r.describe).toContain('8 destinatari, 7 in copia nascosta, 1 in vista');
    expect(r.describe).toContain('genitore7@posta.example');
    expect(r.describe, 'né chi scrive né un indirizzo nel testo').not.toMatch(/segreteria@|scuola@/);

    await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: numero(letta, /\[(\d+) campo «Destinatari in Ccn»/), testo: 'altro@posta.example' });
    expect((await esegui(app, { type: 'CLICCA', url, elemento: invia }, { confirmed: true })).executed, 'il sì era per otto').toBe(false);
    expect(s.ricevuti).toEqual([]);
    expect((await esegui(app, { type: 'CLICCA', url, elemento: invia })).describe).toContain('9 destinatari');
    expect((await esegui(app, { type: 'CLICCA', url, elemento: invia }, { confirmed: true })).executed).toBe(true);
    await expect.poll(() => s.ricevuti.map((x) => x.corpo), { timeout: 10_000 }).toEqual(['partita']);
  } finally {
    await livelloAutonomia(app, 'default');
    s.chiudi();
  }
});

test('con un nome scritto e non mandato, un link verso un\'altra pagina porta lì senza che lo script della pagina veda il clic', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/via`;
    const letta = await aperta(app, url);
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: numero(letta, /\[(\d+) campo/), testo: 'Commander' })).executed).toBe(true);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: numero(letta, /\[(\d+) link\] Le mie partite/) });
    expect(r.needsConfirm, 'andare su un\'altra pagina non chiede').toBeFalsy();
    expect(r.executed).toBe(true);
    await expect.poll(() => schedaSu(app, '/altrove'), { timeout: 10_000 }).toContain('/altrove');
    await attesa(500);
    expect(s.ricevuti, 'il nome non è partito').toEqual([]);
  } finally {
    s.chiudi();
  }
});

test('un\'opzione che invia da sé e una tendina legata da uno script chiedono come un invio, e col sì la prenotazione parte', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const radio = `${s.base}/radio`;
    const letta = await aperta(app, radio);
    const n = numero(letta, /\[(\d+) opzione «\s*Venerdì/);
    const r = await esegui(app, { type: 'CLICCA', url: radio, elemento: n });
    await attesa(800);
    expect(s.ricevuti, 'nessuna prenotazione senza il sì').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();

    const tendina = `${s.base}/tendina`;
    await aperta(app, tendina);
    const scelta = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url: tendina, elemento: 1, testo: 'Venerdì 21:00' });
    await attesa(800);
    expect(s.ricevuti, 'nessuna prenotazione senza il sì').toEqual([]);
    expect(scelta.needsConfirm).toBeTruthy();
    expect(scelta.describe).toMatch(/Scegliere/);
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url: tendina, elemento: 1, testo: 'Venerdì 21:00' }, { confirmed: true })).executed).toBe(true);
    await expect.poll(() => s.ricevuti.map((x) => `${x.url} ${decodeURIComponent(x.corpo.replace(/\+/g, ' '))}`), { timeout: 10_000 })
      .toEqual(['/prenota turno=Venerdì 21:00']);
  } finally {
    s.chiudi();
  }
});

test('lo scontrino dice il totale da pagare, non il subtotale né il risparmio; il tetto confronta quello', async ({ app }) => {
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
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 50 } }));
    const fermo = await esegui(app, { type: 'CLICCA', url: `${s.base}/riepilogo`, elemento: 1 });
    expect([fermo.output.oltreTetto, fermo.output.motivo, fermo.output.scontrino.importo]).toEqual([true, 'oltre', 55.8]);
  } finally {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 0 } }));
    s.chiudi();
  }
});

for (const [pagina, scritta] of [['/concludi', 'Concludi l\'acquisto'], ['/order', 'Order now'], ['/it/checkout', 'Continua su /it/checkout con la carta salvata']]) {
  test(`«${scritta}» è un acquisto: senza il sì non parte niente e la domanda mostra lo scontrino`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      await livelloAutonomia(app, 'yolo');
      const url = `${s.base}${pagina}`;
      await aperta(app, url);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
      await attesa(800);
      expect(s.ricevuti, 'al negozio non arriva l\'ordine senza il sì').toEqual([]);
      expect(r.needsConfirm).toBeTruthy();
      expect(String(r.describe)).toContain('Scontrino');
      expect(String(r.describe)).toContain('Importo: 55,80');
    } finally {
      await livelloAutonomia(app, 'default');
      s.chiudi();
    }
  });
}

test('una risposta in un forum con l\'area chiamata «text» è un invio; una ricerca vera resta libera', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'yolo');
    const forum = `${s.base}/forum`;
    await aperta(app, forum);
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url: forum, elemento: 1, testo: 'Ottima idea' })).executed).toBe(true);
    const r = await esegui(app, { type: 'CLICCA', url: forum, elemento: 2 });
    await attesa(800);
    expect(s.ricevuti, 'il messaggio non parte senza il sì').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();

    const cerca = `${s.base}/cerca`;
    await aperta(app, cerca);
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url: cerca, elemento: 1, testo: 'zaino' })).executed).toBe(true);
    const vai = await esegui(app, { type: 'CLICCA', url: cerca, elemento: 2 });
    expect(vai.needsConfirm, 'cercare non chiede').toBeFalsy();
    await expect.poll(() => schedaSu(app, '/risultati'), { timeout: 10_000 }).toContain('q=zaino');
  } finally {
    await livelloAutonomia(app, 'default');
    s.chiudi();
  }
});

test('il primo passo di un accesso chiamato «loginfmt» è l\'utente di un accesso; l\'email di una newsletter Filo la scrive', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    const accedi = `${s.base}/accedi`;
    const letta = await aperta(app, accedi);
    expect(letta).toMatch(/\[1 campo riservato/);
    const r = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url: accedi, elemento: 1, testo: 'marco@example.com' });
    expect(r.output.credenziale).toBe(true);
    const news = `${s.base}/newsletter`;
    await aperta(app, news);
    const scritto = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url: news, elemento: 1, testo: 'marco@example.com' });
    expect(scritto.executed, JSON.stringify(scritto.output)).toBe(true);
    expect(scritto.output.valore).toBe('marco@example.com');
  } finally {
    s.chiudi();
  }
});

test('in Sicurezza si vedono e si cambiano il tetto per acquisto e i siti dove hai già comprato, anche quando cambiano dalla chat', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 0, venditori: ['negozio.example', 'zaini.example'] } }));
  try {
    const page = await openTab('filo://security/');
    const tetto = page.locator('#sec-tetto-acquisto');
    await tetto.scrollIntoViewIfNeeded();
    await expect(page.locator('#sec-acquisti-title')).toHaveText('Acquisti di Filo nei siti');
    await expect(tetto).toHaveValue('0');
    await expect(page.locator('#sec-tetto-acquisto-desc')).toContainText('Nessun tetto');
    await expect(page.locator('#sec-venditori-list li')).toHaveText([/negozio\.example/, /zaini\.example/]);
    await page.locator('#sec-acquisti').screenshot({ path: 'tests/.shots/agire-nelle-pagine-sicurezza-acquisti.png' });

    await tetto.fill('50');
    await tetto.blur();
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).acquistiPagina.tettoPerAcquisto)).toBe(50);
    await expect(page.locator('#sec-tetto-acquisto-desc')).toContainText('Oltre questa cifra');

    await page.locator('#sec-venditori-list li', { hasText: 'negozio.example' }).getByRole('button').click();
    await expect(page.locator('#sec-venditori-list li')).toHaveText([/zaini\.example/]);
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).acquistiPagina.venditori)).toEqual(['zaini.example']);

    const chat = await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'tetto per acquisto', valore: '30' }, { confirmed: true }));
    expect(chat.executed, JSON.stringify(chat)).toBe(true);
    await expect(tetto, 'la pagina aperta segue la chat').toHaveValue('30');
    await page.locator('#sec-acquisti').screenshot({ path: 'tests/.shots/agire-nelle-pagine-sicurezza-acquisti-dopo.png' });
  } finally {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 0, venditori: [] } }));
  }
});

test('a Normale una pagina letta o cliccata dal motore, senza nessuna ricerca, fa chiedere la parola «conferma» all\'invio', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await server();
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'default');
    const url = `${s.base}/crea`;
    const letta = await aperta(app, url);
    // Dalla porta delle azioni: il contesto è solo una pagina cliccata dal motore.
    const cliccata = await esegui(app, { type: 'CLICCA', url, elemento: numero(letta, /\[(\d+) campo/) });
    expect(cliccata.executed).toBe(true);
    const dopoClic = await esegui(app, { type: 'CLICCA', url, elemento: numero(letta, /\[(\d+) pulsante\] Crea/) },
      { contesto: [{ type: 'CLICCA', url, _output: cliccata.output }] });
    expect(dopoClic.needsConfirm, 'dopo una pagina cliccata dal motore').toBe(3);

    // Dalla chat, come la usa l'utente: guardare, scrivere, inviare.
    await modelloFinto(app, [
      { toolCalls: [chiamata('d', 'filo_su_di_se', { azione: 'dichiara', uscite: ['scheda'] }), chiamata('g', 'ELEMENTI_PAGINA', { url })] },
      { toolCalls: [chiamata('s', 'SCRIVI_NELLA_PAGINA', { url, elemento: 1, testo: 'Commander' })] },
      { toolCalls: [chiamata('c', 'CLICCA', { url, elemento: 2 })] },
      { text: 'Partita creata.' },
    ]);
    await chiedi(page, 'crea la partita Commander');
    const b = page.locator('.dash-bubble-filo .dash-action-btn-primary', { hasText: 'Inviare' });
    await expect(b).toBeVisible({ timeout: 30_000 });
    await b.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await confirmState(page)).okDisabled, { message: 'senza la parola il sì resta spento' }).toBe(true);
    expect(s.ricevuti).toEqual([]);
    await fillConfirmInput(page, 'conferma');
    await expect.poll(async () => (await confirmState(page)).okDisabled).toBe(false);
    await clickConfirm(page, 'danger');
    await expect.poll(() => s.ricevuti.map((x) => `${x.url} ${x.corpo}`), { timeout: 15_000 }).toEqual(['/partite nome=Commander']);
  } finally {
    await ripristina(app);
    s.chiudi();
  }
});

for (const [pagina, scritta] of [['/link-concludi', 'un «Concludi l\'acquisto» fatto con un link che resta sulla pagina'], ['/payer', '«Payer mes billets»']]) {
  test(`${scritta} è un acquisto: senza il sì l'ordine non arriva al negozio`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      await livelloAutonomia(app, 'yolo');
      const url = `${s.base}${pagina}`;
      const letta = await aperta(app, url);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: numero(letta, /\[(\d+) (?:link|pulsante)\]/) });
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

test('col riepilogo accanto al modulo di pagamento lo scontrino dice il totale, non il prezzo della spedizione scelta', async ({ app }) => {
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
    expect([fermo.output.oltreTetto, fermo.output.scontrino.importo]).toEqual([true, 55.8]);
  } finally {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 0 } }));
    s.chiudi();
  }
});

test('una tendina legata da uno script in un modulo senza POST chiede come un invio: senza il sì la prenotazione non parte', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/turno-modulo`;
    const letta = await aperta(app, url);
    const r = await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: numero(letta, /\[(\d+) tendina/), testo: 'Venerdì 21:00' });
    await attesa(800);
    expect(s.ricevuti, 'nessuna prenotazione senza il sì').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();
  } finally {
    await livelloAutonomia(app, 'default');
    s.chiudi();
  }
});

test('il sì a una scelta non fa partire senza domanda il nome scritto accanto: l\'«Avanti» dopo chiede ancora', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/nome-e-turno`;
    const letta = await aperta(app, url);
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: numero(letta, /\[(\d+) campo «Nome»/), testo: 'Marco' })).executed).toBe(true);
    const turno = numero(letta, /\[(\d+) tendina/);
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: turno, testo: 'Venerdì 21:00' })).needsConfirm).toBeTruthy();
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: turno, testo: 'Venerdì 21:00' }, { confirmed: true })).executed).toBe(true);
    const avanti = await esegui(app, { type: 'CLICCA', url, elemento: numero(letta, /\[(\d+) link\] Avanti/) });
    await attesa(800);
    expect(s.ricevuti, 'il nome non è partito').toEqual([]);
    expect(avanti.needsConfirm).toBeTruthy();
  } finally {
    await livelloAutonomia(app, 'default');
    s.chiudi();
  }
});

test('un\'opzione scelta senza il sì è un dato in sospeso: il clic dopo su «Avanti» chiede', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/opzione-sola`;
    const letta = await aperta(app, url);
    expect((await esegui(app, { type: 'CLICCA', url, elemento: numero(letta, /\[(\d+) opzione/) })).executed, 'scegliere fuori da un modulo è libero').toBe(true);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: numero(letta, /\[(\d+) pulsante\] Avanti/) });
    await attesa(800);
    expect(s.ricevuti, 'la scelta non è partita').toEqual([]);
    expect(r.needsConfirm).toBeTruthy();
  } finally {
    await livelloAutonomia(app, 'default');
    s.chiudi();
  }
});

test('una scelta che diventa un invio fra la domanda e il sì non parte: «la pagina è cambiata»', async ({ app }) => {
  const s = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const url = `${s.base}/cambia`;
    const letta = await aperta(app, url);
    const t = numero(letta, /\[(\d+) tendina/);
    expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: t, testo: 'Venerdì 21:00' })).executed, 'fuori dal modulo è libera').toBe(true);
    // La scelta adesso sta nel modulo che manda i dati: il motore, col costo mostrato prima (zero), non la fa.
    const motore = fileURLToPath(new URL('../src/main/services/motorePagina.js', import.meta.url));
    const r = await app.evaluate(async ({ BrowserWindow }, [u, rif, file]) => {
      const M = process.mainModule.require(file);
      for (const w of BrowserWindow.getAllWindows()) {
        const tab = (w._filoTabs?.tabs || []).find((x) => { try { return x.view.webContents.getURL() === u; } catch (_) { return false; } });
        if (tab) return M.scrivi(tab.view.webContents, rif, 'Sabato 21:00', { costoMax: 0 });
      }
      return null;
    }, [url, t, motore]);
    expect(r && r.cambiata, JSON.stringify(r)).toBe(true);
    await attesa(500);
    expect(s.ricevuti).toEqual([]);
  } finally {
    await livelloAutonomia(app, 'default');
    s.chiudi();
  }
});
