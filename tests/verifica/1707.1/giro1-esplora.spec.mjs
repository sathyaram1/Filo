// #1707.1 giro 1 — esplorazione: gestori unici che smistano per tipo in altre forme, tipo del punto con id che cambiano.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const TIPI = "['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'keydown', 'keyup', 'focusin', 'contextmenu']";
const vociDelSito = (page) => menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });
const riservaAperta = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((x) => !x.isDestroyed() && x.isVisible() && x.webContents.getURL().startsWith('data:text/html')));

const PAGINA = (script) => `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="App smista">
<style>#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee; border: 1px solid #999 }</style></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div id="area" style="width:420px;height:200px;background:#cde">la tela</div><div id="menu-suo" hidden>menu</div>
<script>
  window.aperture = 0;
  function mostra(e) { e.preventDefault(); const m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false; window.aperture++; }
  ${script}
</script></body></html>`;

const FORME = {
  'oggetto con switch che chiama un suo metodo': `
  class Eventi {
    constructor() { const h = this.handleEvent.bind(this); ${TIPI}.forEach((t) => document.addEventListener(t, h)); }
    handleEvent(e) { switch (e.type) { case 'contextmenu': this.apriMenu(e); break; case 'click': this.chiudi(); break; } }
    apriMenu(e) { mostra(e); e.preventDefault(); }
    chiudi() { document.getElementById('menu-suo').hidden = true; }
  }
  new Eventi();`,
  'campo freccia della classe che smista per nome': `
  class Eventi {
    gestisci = (e) => { const f = this['on' + e.type]; if (f) f.call(this, e); };
    constructor() { ${TIPI}.forEach((t) => document.addEventListener(t, this.gestisci)); }
    oncontextmenu(e) { e.preventDefault(); mostra(e); }
    onclick() { document.getElementById('menu-suo').hidden = true; }
  }
  new Eventi();`,
  'funzione con switch che chiama una funzione': `
  function apriMenu(e) { e.preventDefault(); mostra(e); }
  function tutto(e) { switch (e.type) { case 'contextmenu': apriMenu(e); break; case 'click': document.getElementById('menu-suo').hidden = true; } }
  ${TIPI}.forEach((t) => document.addEventListener(t, tutto));`,
};

for (const [nome, script] of Object.entries(FORME)) {
  test(`smista: ${nome}`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA(script));
    await page.locator('#area').click({ button: 'right', position: { x: 60, y: 50 } });
    await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
    await expect(vociDelSito(page)).toHaveText(['Menu di App smista']);
    expect(await page.evaluate(() => window.aperture)).toBe(0);
  });
}

// Una posta che apre un messaggio alla volta, col contenitore che porta l'id del messaggio (come fanno le poste vere).
const POSTA = `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="Posta id">
<style>#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee; border: 1px solid #999 } .riga { width: 420px; padding: 8px }</style>
<script>
  document.addEventListener('contextmenu', function (e) {
    if (!(e.target.closest && e.target.closest('.riga'))) return;
    e.preventDefault();
    var m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false;
  });
  document.addEventListener('click', function () { document.getElementById('menu-suo').hidden = true; });
  window.apri = function (n) {
    document.getElementById('lettura').innerHTML = '<div id="msg-' + n + '" class="messaggio"><div class="corpo"><p class="testo">Testo del messaggio numero ' + n + ', da leggere con calma.</p></div></div>';
  };
</script></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div class="riga" onclick="apri(1)">Mario · Riunione</div><div class="riga" onclick="apri(2)">Lucia · Foto</div>
  <div id="lettura"></div>
  <div id="menu-suo" hidden>menu della posta</div>
  <script>apri(1)</script>
</body></html>`;

test('posta: scelta a vuoto sul testo di un messaggio, sul testo del messaggio dopo la voce non torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, POSTA);
  await page.locator('.testo').click({ button: 'right' });
  await expect(vociDelSito(page)).toHaveText(['Menu di Posta id']);
  await vociDelSito(page).click();
  await expect.poll(() => riservaAperta(app), { timeout: 5000 }).toBe(true);
  await page.keyboard.press('Escape');

  await page.evaluate(() => window.apri(2));
  await page.locator('.testo').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await expect(vociDelSito(page)).toHaveCount(0);
});
