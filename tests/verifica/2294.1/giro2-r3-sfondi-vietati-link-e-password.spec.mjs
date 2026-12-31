// Verifica #2294.1, giro 2, rilievo 3: Filo non fa partire gli sfondi vietati dal sito nemmeno quando guarda i link a schermo
// o i campi di un modulo di accesso.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'";
const nuovo = (url) => `let n = 0; setInterval(() => { document.body.style.background = 'url(${url}-' + n++ + ')'; }, 5);`;
const PAGINE = {
  sola: () => '<h1>Notizie</h1>',
  link: () => `<h1>Notizie</h1>${Array.from({ length: 30 }, (_, i) => `<p><a href="/articolo-${i}">Articolo numero ${i}</a></p>`).join('')}`,
  accesso: () => '<h1>Entra</h1><form action="/entra" method="post"><input name="utente" autocomplete="username"><input type="password" name="parola"><input name="carta" autocomplete="cc-number"><button>Entra</button></form>',
};

for (const nome of Object.keys(PAGINE)) {
  test(`r3 una pagina con ${nome}: gli sfondi vietati non partono`, async ({ openTab }) => {
    const chieste = [];
    const altro = createServer((req, res) => { if (req.url.startsWith('/foto')) chieste.push(req.url); res.writeHead(204); res.end(); });
    const sito = createServer((req, res) => {
      if (req.url !== '/p') { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP });
      res.end(`<!doctype html><meta charset="utf-8"><body>${PAGINE[nome]()}<script>${nuovo(`http://127.0.0.1:${altro.address().port}/foto`)}</script>`);
    });
    for (const s of [altro, sito]) await new Promise((r) => s.listen(0, '127.0.0.1', r));
    try {
      const page = await openTab(`http://sito-pubblico.test:${sito.address().port}/p`);
      await page.waitForTimeout(9000);
      expect(chieste).toEqual([]);
    } finally { for (const s of [altro, sito]) { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } }
  });
}
