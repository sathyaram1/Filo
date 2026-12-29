// #2187, giro 1 — la conferma di un invio conta i destinatari di un messaggio, non i campi che parlano di un
// destinatario (indirizzo di spedizione, IBAN di un bonifico).

import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';

const campo = (id, nome, valore) => `<p><label for="${id}">${nome}</label> <input id="${id}" name="${id}" value="${valore}"></p>`;
const PAGINE = {
  '/pacco': `<title>Spedisci un pacco</title><h1>Prenota il ritiro</h1><form method="post" action="/ritiro">
${campo('nome', 'Nome e cognome destinatario', 'Anna Bianchi')}${campo('via', 'Indirizzo destinatario', 'Via Roma 1, scala B, interno 4')}
${campo('citta', 'Città destinatario', 'Milano')}${campo('cap', 'CAP destinatario', '20100')}<button>Prenota ritiro</button></form>`,
  '/modulo': `<title>Richiesta</title><h1>Richiesta di consegna</h1><form method="post" action="/richiesta">
${campo('nome', 'Destinatario', 'Rossi, Mario')}${campo('iban', 'IBAN destinatario', 'IT60X0542811101000000123456')}<button>Invia richiesta</button></form>`,
};

for (const [pagina, etichetta] of [['/pacco', 'Prenota ritiro'], ['/modulo', 'Invia richiesta']]) {
  test(`r1 il modulo ${pagina} ha una persona sola: la conferma non parla di più destinatari che si vedono fra loro`, async ({ app }) => {
    const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><meta charset="utf-8">${PAGINE[q.url] || ''}`); });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    try {
      const url = `http://127.0.0.1:${srv.address().port}${pagina}`;
      const esegui = (a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);
      await home(app);
      await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false }); }, url);
      const leggi = async () => (await esegui({ type: 'ELEMENTI_PAGINA', url })).output?.testo || '';
      await expect.poll(leggi, { timeout: 15_000 }).toContain(etichetta);
      const elemento = Number(new RegExp(`\\[(\\d+) pulsante\\] ${etichetta}`).exec(await leggi())[1]);
      const r = await esegui({ type: 'CLICCA', url, elemento });
      expect(r.needsConfirm, 'l’invio chiede').toBeTruthy();
      expect(r.describe).toContain(etichetta);
      expect(r.describe).not.toMatch(/\d+ destinatari|si vedono fra loro/);
    } finally { srv.close(); }
  });
}
