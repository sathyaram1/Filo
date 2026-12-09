// Esplorazione della verifica di #3069, giro 1: misure, non asserisce.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const riga = (menu) => menu.valuta(() => {
  const r = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
  const root = document.querySelector('.sn-menu:not(.sn-menu-sub)');
  const rr = root.getBoundingClientRect();
  const b = [...root.querySelectorAll('.sn-menu-row:not(.sn-menu-altro) > .sn-menu-row-btn')].filter((x) => x.getClientRects().length)
    .map((x) => x.getBoundingClientRect());
  return { testo: r ? r.textContent : null, w: rr.width, sin: Math.min(...b.map((x) => x.left)) - rr.left, des: rr.right - Math.max(...b.map((x) => x.right)), n: b.length };
});

test('esplora: pagina senza titolo e larghezze', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:2400px"><p id="p">un paragrafo</p>
  <p><a id="vai" href="https://www.esempio.it/blog/articolo">un collegamento</a></p><input id="campo" aria-label="Cerca"></body></html>`);
  const menu = menuDi(page);
  const out = {};
  for (const [k, sel] of [['pagina', '#p'], ['link', '#vai'], ['campo', '#campo']]) {
    await page.locator(sel).click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    await page.waitForTimeout(250);
    out[k] = await riga(menu);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
  console.log('ESPLORA2', JSON.stringify(out));
});
