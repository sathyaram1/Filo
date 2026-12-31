// Verifica #2294.1, giro 2, rilievo 3: Filo non fa partire gli sfondi vietati dal sito nemmeno quando guarda da solo i link
// a schermo, per prepararli prima del clic.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'";
const LINK = Array.from({ length: 30 }, (_, i) => `<a style="display:block;height:18px" href="/p/${i}">Articolo ${i}</a>`).join('');

for (const [nome, corpo] of [['senza link', ''], ['con dei link a schermo', LINK]]) {
  test(`r3 una pagina ${nome}: gli sfondi vietati non partono`, async ({ app, openTab }) => {
    await app.evaluate(() => {
      globalThis.__giudizi = 0;
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async (messaggi) => {
        globalThis.__giudizi++;
        const n = (messaggi[1].content.match(/^\s*\d+[.)]?\s/gm) || []).length || 30;
        return JSON.stringify({ giudizi: Array(n).fill('pagina') });
      });
    });
    const chieste = [];
    const altro = createServer((req, res) => { if (req.url.startsWith('/foto')) chieste.push(req.url); res.writeHead(204); res.end(); });
    const sito = createServer((req, res) => {
      if (req.url !== '/indice') { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP });
      res.end(`<!doctype html><meta charset="utf-8"><body><h1>Notizie</h1>${corpo}<script>let n = 0; const b = document.body;
        // Lo sfondo c'è solo fra un disegno e l'altro: la pagina da sé non lo chiede mai, chi la guarda nel mezzo sì.
        const giro = () => { b.style.background = ''; setTimeout(() => { b.style.background = 'url(http://127.0.0.1:${altro.address().port}/foto-' + n++ + ')'; }, 0); requestAnimationFrame(giro); };
        requestAnimationFrame(giro);</script>`);
    });
    for (const s of [altro, sito]) await new Promise((r) => s.listen(0, '127.0.0.1', r));
    try {
      const page = await openTab(`http://127.0.0.1:${sito.address().port}/indice`);
      for (let i = 0; i < 5; i++) {
        await page.waitForTimeout(4000);
        console.log(nome, i, await page.evaluate(() => [n, performance.now() | 0, document.visibilityState, performance.getEntriesByType('resource').map((r) => r.responseEnd | 0).join(' ')].join(' | ')));
      }
      console.log(nome, 'giudizi', await app.evaluate(() => globalThis.__giudizi), 'chieste', chieste.length, 'risorse', await page.evaluate(() => performance.getEntriesByType('resource').length));
      expect(chieste).toEqual([]);
    } finally { for (const s of [altro, sito]) { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } }
  });
}
