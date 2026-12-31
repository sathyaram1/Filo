// Verifica #2294.1, giro 2, rilievo 3: Filo non fa partire gli sfondi vietati dal sito nemmeno quando guarda da solo i link
// a schermo, per prepararli prima del clic, o i campi di un modulo di accesso.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'";
const PAGINE = {
  'senza niente da guardare': '',
  'con dei link a schermo': Array.from({ length: 30 }, (_, i) => `<a style="display:block;height:18px" href="/p/${i}">Articolo ${i}</a>`).join(''),
  'con un modulo di accesso': '<form action="/entra" method="post"><input name="utente" autocomplete="username"><input type="password" name="parola"><input name="carta" autocomplete="cc-number"><button>Entra</button></form>',
};

for (const [nome, corpo] of Object.entries(PAGINE)) {
  test(`r3 una pagina ${nome}: gli sfondi vietati non partono`, async ({ app, openTab }) => {
    test.setTimeout(90000);
    // Il modello che giudica i link prima di prepararli, finto: per lui sono tutte pagine.
    await app.evaluate(() => { globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => { globalThis.__giudicati = true; return JSON.stringify({ azioni: [] }); }); });
    const chieste = [];
    const altro = createServer((req, res) => { if (req.url.startsWith('/foto')) chieste.push(req.url); res.writeHead(204); res.end(); });
    const sito = createServer((req, res) => {
      if (req.url !== '/indice') { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP });
      // Lo sfondo c'è solo fra un disegno e l'altro: la pagina da sé non lo chiede mai, chi la guarda nel mezzo sì.
      res.end(`<!doctype html><meta charset="utf-8"><body><h1>Notizie</h1>${corpo}<script>let n = 0; const b = document.body;
        const giro = () => { b.style.background = ''; setTimeout(() => { b.style.background = 'url(http://127.0.0.1:${altro.address().port}/foto-' + n++ + ')'; }, 0); requestAnimationFrame(giro); };
        requestAnimationFrame(giro);</script>`);
    });
    for (const s of [altro, sito]) await new Promise((r) => s.listen(0, '127.0.0.1', r));
    try {
      const page = await openTab(`http://127.0.0.1:${sito.address().port}/indice`);
      if (nome.includes('link')) await expect.poll(() => app.evaluate(() => globalThis.__giudicati === true), { timeout: 40000 }).toBe(true);
      else await page.waitForTimeout(16000);
      await page.waitForTimeout(1500);
      expect(chieste).toEqual([]);
    } finally { for (const s of [altro, sito]) { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } }
  });
}
