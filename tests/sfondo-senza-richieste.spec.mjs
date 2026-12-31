// #3423.1 — Filo guarda le pagine da sé (il colore della scheda, se si vede già qualcosa) dal suo mondo isolato, che non
// segue la CSP della pagina: uno sfondo che la pagina vieta non deve partire, uno permesso si chiede una volta sola.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-src http:; img-src http://blocked.test:*";

// `foto(nome)`: l'indirizzo di un'immagine su un altro server, che segna chi la chiede.
const PAGINE = {
  radice: (foto) => `<style>html:has(input[value^="se"]){background:url(${foto('radice')})}</style><body><input type="hidden" value="segreto"><p>testo</p><img src="${foto('img')}">`,
  corpo: (foto) => `<body style="background:url(${foto('corpo')})"><p>testo</p>`,
  'pagina senza testo': (foto) => `<body><div style="width:50px;height:50px;background:url(${foto('interno')})"></div>`,
  // Parti di cui Chromium non calcola lo stile: chiederlo farebbe partire lo sfondo.
  'parti nascoste': (foto) => `<body><div style="display:none;background:url(${foto('nascosto')})"><div style="background:url(${foto('figlio')})"></div></div>
    <details><div style="width:50px;height:50px;background:url(${foto('chiuso')})"></div></details><p>testo</p>`,
  'parte lontana': (foto) => `<style>*{visibility:hidden}footer{margin-top:4000px;content-visibility:auto}body:has(input[value^="se"]) footer p{background:url(${foto('lontano')})}</style>
    <body><h1>Il tuo conto</h1><input type="hidden" value="segreto"><footer><p>Contatti</p></footer>`,
  'sfondo messo dopo': (foto) => `<body><div style="width:50px;height:50px"></div><script>let n = 0; const i = setInterval(() => {
    document.querySelector('div').style.background = 'url(${foto('dopo')}-' + n + ')'; if (++n > 20) clearInterval(i); }, 37)</script>`,
  'riquadro scritto dalla pagina': (foto) => `<body><iframe></iframe><script>document.querySelector('iframe').contentDocument.body.innerHTML = '<div style="width:50px;height:50px;background:url(${foto('scritto')})"></div>'</script>`,
  // Filo cerca il «Rifiuta» nei banner, anche in quelli ancora nascosti, e chiude il buco di una pubblicità bloccata.
  'banner dei cookie': (foto) => `<body><h1>Notizie</h1><div style="display:none;position:fixed;background:url(${foto('banner-nascosto')})">Usiamo i cookie <button>Rifiuta tutto</button></div>
    <script>${SEMPRE_NUOVO(foto('banner'))}
    for (const ms of [150, 400, 900, 1300]) setTimeout(() => { const b = document.createElement('div'); b.style.cssText = 'position:fixed;bottom:0;width:90%;height:90px';
      b.innerHTML = 'Usiamo i cookie per le statistiche <button>Rifiuta tutto</button>'; b.querySelector('button').onclick = () => b.remove(); document.body.append(b); }, ms)</script>`,
  // Le funzioni di misura riscritte: chi conta le chiamate non deve vedere quelle di Filo, né fermarle.
  'sito che riscrive le misure': (foto) => `<body><h1>Notizie</h1><script>window.viste = 0;
    Element.prototype.getBoundingClientRect = function () { if (this === document.documentElement) window.viste++; return new DOMRect(); };
    Reflect.apply = () => { window.viste++; };
    Object.defineProperty(Document.prototype, 'documentElement', { configurable: true, get() { window.viste++; return document.lastElementChild; } });
    ${SEMPRE_NUOVO(foto('misure'))}</script>`,
  'pubblicità bloccata': (foto) => `<body><script>${SEMPRE_NUOVO(foto('pubblicita'))}
    for (let k = 0; k < 20; k++) setTimeout(() => { const i = new Image(600, 400); i.src = '${foto('annuncio').replace('127.0.0.1', 'blocked.test')}' + k; document.body.append(i); }, 80 + k * 50)</script>`,
};
// Uno sfondo diverso a ogni istante: lo stile è quasi sempre da rifare, quando Filo guarda.
const SEMPRE_NUOVO = (url) => `let n = 0; setInterval(() => { document.body.style.background = 'url(${url}-' + n++ + ')'; }, 5);`;

async function apri() {
  const chieste = [];
  const altro = createServer((req, res) => {
    if (req.url.startsWith('/foto')) chieste.push(req.url);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
    res.end(PNG_1PX);
  });
  const sito = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const pagina = PAGINE[u.searchParams.get('pagina')];
    if (!pagina) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(u.searchParams.has('csp') ? { 'Content-Security-Policy': CSP } : {}) });
    // Di un altro sito: lì Filo guarda anche se i cookie negati lo hanno rotto (content/riquadroRotto.js).
    const interno = u.searchParams.has('riquadro') && `<body><iframe src="http://127.0.0.1:${sito.address().port}${req.url.replace('riquadro', 'dentro')}"></iframe>`;
    res.end(`<!doctype html><meta charset="utf-8">${interno || pagina((n) => `http://127.0.0.1:${altro.address().port}/foto-${encodeURIComponent(n)}`)}`);
  });
  for (const s of [altro, sito]) await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return {
    chieste,
    url: (pagina, extra = '') => `http://sito-pubblico.test:${sito.address().port}/?pagina=${encodeURIComponent(pagina)}${extra}`,
    chiudi: async () => { for (const s of [altro, sito]) { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } },
  };
}

test('aprire una pagina in Filo non fa partire gli sfondi che la sua CSP vieta', async ({ app, openTab }) => {
  test.setTimeout(180000);
  await app.evaluate(() => {
    globalThis.__filoAdblock.setDomainsForTest(['blocked.test']);
    globalThis.__filoAdblock.configureFromSettings({ security: { adblock: { enabled: true } } });
  });
  const s = await apri();
  try {
    for (const dove of ['', '&riquadro']) {
      for (const nome of Object.keys(PAGINE)) {
        const page = await openTab(s.url(nome, `&csp${dove}`));
        await page.waitForTimeout(dove ? 3000 : 1800);
        const viste = await Promise.all(page.frames().map((f) => f.evaluate('window.viste || 0')));
        expect.soft(Math.max(...viste), `${nome}${dove}: le chiamate di Filo che la pagina vede`).toBe(0);
        expect.soft(s.chieste.splice(0), `${nome}${dove && ', in un riquadro'}: le richieste arrivate all'altro server`).toEqual([]);
      }
    }
  } finally { await s.chiudi(); }
});

test('uno sfondo che la pagina può caricare arriva, e Filo non lo chiede una seconda volta', async ({ openTab }) => {
  test.setTimeout(120000);
  const s = await apri();
  try {
    for (const [nome, attese] of [['radice', ['/foto-img', '/foto-radice']], ['corpo', ['/foto-corpo']], ['pagina senza testo', ['/foto-interno']]]) {
      const page = await openTab(s.url(nome));
      await page.waitForTimeout(1800);
      expect.soft(s.chieste.splice(0).sort(), nome).toEqual(attese);
    }
  } finally { await s.chiudi(); }
});
