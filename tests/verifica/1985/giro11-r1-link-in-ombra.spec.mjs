// #1985 giro 11, r1: un link dentro un componente della pagina (shadow DOM) non si fa mai giudicare, e al passaggio
// del mouse non parte: resta solo la pressione del tasto.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const PAGINA = `<a id="home" href="/p/home" style="display:block;height:30px">Home</a>
<x-menu></x-menu>
<script>
customElements.define('x-menu', class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = '<a id="ombra" href="/p/ombra" style="display:block;height:30px">Le mie foto</a>';
  }
});
</script>`;

async function sito() {
  const richieste = [];
  const server = createServer((req, res) => {
    richieste.push({ url: req.url, prefetch: /prefetch/.test(req.headers['sec-purpose'] || '') });
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><body style="margin:0">${req.url === '/componenti' ? PAGINA : `<h1>${req.url}</h1>`}</body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    precarichi: () => richieste.filter((r) => r.prefetch).map((r) => r.url),
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

test('r1 un link dentro un componente della pagina si fa giudicare al passaggio, e fermandoci il mouse parte', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await app.evaluate(() => {
      globalThis.__giudizi = [];
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async (messaggi) => {
        globalThis.__giudizi.push(messaggi[1].content);
        return JSON.stringify({ azioni: [] });
      });
      // Solo il passaggio del mouse: i link a schermo si fermano come col portatile senza la spina.
      globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => true;
    });
    const page = await openTab(`${s.origin}/componenti`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => app.evaluate(() => globalThis.__giudizi.length), { timeout: 15_000 }).toBe(1);
    await page.keyboard.press('Shift');
    await page.hover('#ombra');
    await expect.poll(() => app.evaluate(() => globalThis.__giudizi.join('\n')), { timeout: 5000 }).toContain('/p/ombra');
    await expect.poll(() => s.precarichi(), { timeout: 5000 }).toEqual(['/p/ombra']);
  } finally { await s.chiudi(); }
});
