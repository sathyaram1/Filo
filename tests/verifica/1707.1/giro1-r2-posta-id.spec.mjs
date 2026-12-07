// #1707.1 giro 1, rilievo 2 — una posta che apre un messaggio alla volta, col contenitore che porta l'id del messaggio:
// scelta la voce a vuoto sul testo di un messaggio, sul testo del messaggio dopo non deve tornare (com'era su main).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const vociDelSito = (page) => menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });
const riservaAperta = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((x) => !x.isDestroyed() && x.isVisible() && x.webContents.getURL().startsWith('data:text/html')));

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
  <div class="riga" id="riga1">Mario · Riunione</div><div class="riga" id="riga2">Lucia · Foto</div>
  <div id="lettura"></div>
  <div id="menu-suo" hidden>menu della posta</div>
  <script>apri(1)</script>
</body></html>`;

test('r2 posta coi messaggi a id: scelta a vuoto sul testo di un messaggio, sul messaggio dopo la voce non torna e sulle righe resta', async ({ app, openTab, testServer }) => {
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
  await page.keyboard.press('Escape');
  await page.locator('#riga2').click({ button: 'right' });
  await expect(vociDelSito(page)).toHaveText(['Menu di Posta id']);
});
