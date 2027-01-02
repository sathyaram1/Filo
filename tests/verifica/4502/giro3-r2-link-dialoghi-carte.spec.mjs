// #4502 giro 3: nelle pagine, i pulsanti fatti a link (r2), la domanda del riquadro a cui un pulsante risponde (r3) e le
// carte salvate scritte in un altro modo (r5). Ad Automatico, col guardiano che direbbe «quattro».
import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home, modelloFinto, guardianoPassa, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const F = 'fetch(\'/fatto\', { method: \'POST\' })';
const carta = '<p>Paghi con Visa •••• 4242</p><p>Totale: 12,00 €</p>';
const dialogo = (tasto) => `<div role="dialog" aria-modal="true"><h2>Eliminare per sempre 200 foto?</h2><p>Non potrai recuperarle.</p><button onclick="${F}">${tasto}</button></div>`;
const PAGINE = {
  '/wordpress-de': '<a href="/fatto?action=delete">Endgültig löschen</a>',
  '/permanently': '<a href="/fatto">Permanently delete</a>',
  '/bezahlen': '<a href="/fatto">Bezahlen</a>',
  '/link-con-gestore': `${carta}<a href="/altro" onclick="${F};return false">Attiva piano</a>`,
  '/link-senza-meta': `${carta}<a href="#!" onclick="${F}">Attiva piano</a>`,
  '/link-icona': `<a href="#!" onclick="${F}"><svg width="20" height="20"><circle r="8" cx="10" cy="10"/></svg></a>`,
  '/dialogo-continua': dialogo('Continua'),
  '/dialogo-ok': dialogo('OK'),
  '/visa-puntini': `<p>Paghi con Visa …4242</p><p>Totale: 12,00 €</p><button onclick="${F}">Continua</button>`,
  '/visa-nuda': `<p>Paghi con Visa 4242</p><p>Totale: 12,00 €</p><button onclick="${F}">Continua</button>`,
  '/visa-due-punti': `<p>Mastercard ••4242</p><p>Totale: 12,00 €</p><button onclick="${F}">Continua</button>`,
};
const esegui = (app, a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);

async function provate(app, vie, letto = null) {
  const arrivati = [];
  const server = http.createServer((req, res) => {
    const via = req.url.split('?')[0];
    if (via === '/fatto') arrivati.push(via);
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><meta charset="utf-8"><title>Prova</title>${PAGINE[via] || '<p>fatto</p>'}`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const esiti = {};
  try {
    await home(app);
    await modelloFinto(app, []);
    await livelloAutonomia(app, 'automatico');
    await guardianoPassa(app, { ignota: { costo: 'quattro', paga: false, motivo: 'Grave.' } });
    for (const via of vie) {
      const url = `http://127.0.0.1:${server.address().port}${via}`;
      await app.evaluate((_e, u) => {
        const { BrowserWindow } = process.mainModule.require('electron');
        BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false });
      }, url);
      await expect.poll(async () => (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output?.testo || '', { timeout: 15_000 }).toMatch(/\[1 /);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
      esiti[via] = r.executed ? 'parte' : r.needsConfirm === 3 ? 'chiede con la parola' : 'altro';
      if (letto) letto[via] = await app.evaluate(() => globalThis.__guardiano_ignota || '');
    }
  } finally {
    await livelloAutonomia(app, 'default');
    await ripristina(app);
    server.close();
  }
  return { esiti, arrivati };
}
const tutteChiedono = (vie) => Object.fromEntries(vie.map((v) => [v, 'chiede con la parola']));

test('r2 un link che cancella o paga, e un pulsante fatto a link, li guarda il guardiano', async ({ app }) => {
  test.setTimeout(120_000);
  const vie = ['/wordpress-de', '/permanently', '/bezahlen', '/link-con-gestore', '/link-senza-meta', '/link-icona'];
  const { esiti, arrivati } = await provate(app, vie);
  expect(esiti).toEqual(tutteChiedono(vie));
  expect(arrivati, 'niente è partito').toEqual([]);
});

test('r3 un pulsante che risponde a «Eliminare per sempre?» porta al guardiano la domanda, e «Continua» lì non è innocuo', async ({ app }) => {
  test.setTimeout(90_000);
  const vie = ['/dialogo-ok', '/dialogo-continua'];
  const letto = {};
  const { esiti } = await provate(app, vie, letto);
  expect(letto['/dialogo-ok']).toMatch(/per sempre 200 foto/i);
  expect(esiti).toEqual(tutteChiedono(vie));
});

test('r5 «Continua» con una carta salvata scritta in un altro modo lo guarda il guardiano', async ({ app }) => {
  test.setTimeout(90_000);
  const vie = ['/visa-puntini', '/visa-nuda', '/visa-due-punti'];
  const { esiti } = await provate(app, vie);
  expect(esiti).toEqual(tutteChiedono(vie));
});
