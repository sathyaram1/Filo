// #2187 giro 2, r1 — un invio a molti si riconosce anche quando il campo delle persone non si chiama «Destinatari»:
// un invito, una condivisione, una casella «Indirizzi email». La conferma dice quante sono e chi.
import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';

const PERSONE = Array.from({ length: 8 }, (_, i) => `socio${i + 1}@posta.example`).join(', ');
const PAGINE = {
  '/invito': `<title>Riunione</title><h1>Riunione dei soci</h1><label for="i">Invitati</label><input id="i" value="${PERSONE}"><button>Invia inviti</button>`,
  '/condividi': `<title>Condividi</title><h1>Condividi il documento</h1><label for="i">Aggiungi persone</label><input id="i" value="${PERSONE}"><button>Invia</button>`,
  '/email': `<title>Avviso</title><label for="i">Indirizzi email</label><textarea id="i">${PERSONE}</textarea><label for="m">Messaggio</label><textarea id="m">Ci vediamo lunedì</textarea><button>Invia</button>`,
};

for (const [pagina, campo] of [['/invito', 'Invitati'], ['/condividi', 'Aggiungi persone'], ['/email', 'Indirizzi email']]) {
  test(`r1 otto indirizzi nel campo «${campo}»: la conferma dice quanti sono e chi`, async ({ app }) => {
    const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><meta charset="utf-8">${PAGINE[q.url] || ''}`); });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    try {
      await home(app);
      const url = `http://127.0.0.1:${srv.address().port}${pagina}`;
      const esegui = (a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);
      await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false }); }, url);
      let letta = '';
      await expect.poll(async () => { letta = (await esegui({ type: 'ELEMENTI_PAGINA', url })).output?.testo || ''; return letta; }, { timeout: 15_000 }).toMatch(/pulsante\] Invia/);
      const r = await esegui({ type: 'CLICCA', url, elemento: Number(/\[(\d+) pulsante\] Invia/.exec(letta)[1]) });
      expect(r.describe).toContain('8 destinatari');
      expect(r.describe).toContain('socio8@posta.example');
    } finally { srv.close(); }
  });
}
