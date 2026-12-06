// Verifica #1707, giro 1: «Menu di <sito>» con un gestore unico che smista per tipo, e la memoria per punto quando
// righe e testo del messaggio hanno la stessa forma.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const vociDelSito = (page) => menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });
const riservaAperta = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((x) => !x.isDestroyed() && x.isVisible() && x.webContents.getURL().startsWith('data:text/html')));

// Un oggetto che ascolta dieci eventi sul documento con un gestore solo, legato con bind, e smista per tipo: sul tasto
// destro annulla il menu del browser e mostra il suo.
const SMISTA = `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="App smista">
<style>#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee; border: 1px solid #999 }</style></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div id="area" style="width:420px;height:200px;background:#cde">la tela</div><div id="menu-suo" hidden>menu</div>
<script>
  window.aperture = 0;
  class Eventi {
    constructor() {
      this.h = this.handleEvent.bind(this);
      ['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'keydown', 'keyup', 'focusin', 'contextmenu'].forEach((t) => document.addEventListener(t, this.h));
    }
    handleEvent(e) { const f = this['on' + e.type]; if (f) f.call(this, e); }
    oncontextmenu(e) { e.preventDefault(); const m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false; window.aperture++; }
    onclick() { document.getElementById('menu-suo').hidden = true; }
  }
  new Eventi();
</script></body></html>`;

test('r1 un gestore unico legato con bind che smista per tipo e annulla il menu del browser ha la voce', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SMISTA);
  await page.locator('#area').click({ button: 'right', position: { x: 60, y: 50 } });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await expect(vociDelSito(page)).toHaveText(['Menu di App smista']);
  expect(await page.evaluate(() => window.aperture)).toBe(0);
  await vociDelSito(page).click();
  await expect(page.locator('#menu-suo')).toBeVisible();
});

// Una posta fatta a tabelle: l'elenco a righe senza classi, e una mail anche lei a tabella.
const POSTA_TABELLA = `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="Posta tabella">
<style>#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee; border: 1px solid #999 } td { padding: 6px }</style>
<script>
  document.addEventListener('contextmenu', function (e) {
    if (!(e.target.closest && e.target.closest('#lista tr'))) return;
    e.preventDefault();
    var m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false;
  });
  document.addEventListener('click', function () { document.getElementById('menu-suo').hidden = true; });
</script></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <table id="lista"><tr><td id="r1">Mario</td><td>Riunione di domani</td></tr><tr><td id="r2">Lucia</td><td>Le foto</td></tr></table>
  <div id="msg"><table><tr><td id="corpo">Ciao Mario, ecco il testo del messaggio in una mail fatta a tabella.</td></tr></table></div>
  <div id="menu-suo" hidden>menu della posta</div>
</body></html>`;

test('r2 posta a tabelle: dopo la voce scelta a vuoto sul messaggio, sulle righe la voce resta e apre il menu della posta', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, POSTA_TABELLA);
  await page.locator('#corpo').click({ button: 'right' });
  await expect(vociDelSito(page)).toHaveText(['Menu di Posta tabella']);
  await vociDelSito(page).click();
  await expect.poll(() => riservaAperta(app), { timeout: 5000 }).toBe(true);
  await page.keyboard.press('Escape');
  await page.locator('#r1').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await expect(vociDelSito(page)).toHaveText(['Menu di Posta tabella']);
  await vociDelSito(page).click();
  await expect(page.locator('#menu-suo')).toBeVisible();
});
