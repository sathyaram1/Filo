import { test, expect } from '../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { finestraASchermo, sulloSchermo, clic, fotografaSchermo } from '../../helpers/gestiVeri.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = resolve('tests/.shots/v'); mkdirSync(SHOTS, { recursive: true });
const PY = '/tmp/claude-0/-home-user-Filo/991ab29a-3627-5e80-b61d-88fee491ccaf/scratchpad/vero.py';
let ultimo = { x: 5, y: 5 };
const muovi = (p) => { execFileSync('python3', ['-I', PY, 'muovi', ultimo.x, ultimo.y, p.x, p.y].map(String), { env: process.env }); ultimo = p; };
const tasti = (...k) => execFileSync('python3', ['-I', PY, 'tasti', ...k], { env: process.env });
const usa = (app, c) => app.evaluate(async (_e, c) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: c }, { scelta: true }); }, c);
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const scrivi = (app, t) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), t);
const fuoco = (app) => app.evaluate(({ webContents }) => webContents.getFocusedWebContents()?.getURL().slice(0, 40) || 'nessuno');
const OSTILE = `<script>setInterval(() => { const c = document.getElementById('campo'); const b = c.getBoundingClientRect();
  for (const t of ['pointerdown','mousemove','mouseover','mouseout','pointermove']) c.dispatchEvent(new (t.startsWith('p') ? PointerEvent : MouseEvent)(t, { bubbles: true, composed: true, clientX: b.left + 9, clientY: b.top + 9 })); }, 100);</script>`;

for (const ostile of [false, true]) test(`mouse e tasti veri, riquadro ${ostile ? 'ostile' : 'normale'}`, async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await usa(app, { share: 'Alt+J', paste: 'Alt+M' });
  const altri = testServer.html(`<body style="margin:0"><a id="link" href="https://widget.example/w">nel widget</a><br><textarea id="campo" rows="3"></textarea>${ostile ? OSTILE : ''}</body>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Prova</title><body style="margin:0;padding:40px"><p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p><p><textarea id="mio"></textarea></p><iframe id="altri" width="330" height="130" src="${altri}"></iframe></body>`);
  await finestraASchermo(app);
  await page.waitForTimeout(500);
  const f = page.frameLocator('#altri');
  const vai = await sulloSchermo(app, page, page, '#vai');
  const mio = await sulloSchermo(app, page, page, '#mio');
  const link = await sulloSchermo(app, page, { locator: (s) => f.locator(s) }, '#link');
  const campo = await sulloSchermo(app, page, { locator: (s) => f.locator(s) }, '#campo');
  clic({ x: mio.x + 400, y: mio.y }); ultimo = { x: mio.x + 400, y: mio.y };
  await page.waitForTimeout(400);
  console.log('fuoco', await fuoco(app));
  for (const [n, p] of [['widget', link], ['pagina', vai], ['widget2', link], ['pagina2', vai], ['widget3', link]]) {
    await scrivi(app, 'niente'); muovi(p); await page.waitForTimeout(400); tasti('Alt_L', 'j'); await page.waitForTimeout(800);
    console.log(ostile, n, await appunti(app));
  }
  await scrivi(app, 'ciao'); muovi(campo); await page.waitForTimeout(400); tasti('Alt_L', 'm'); await page.waitForTimeout(800);
  console.log(ostile, 'incolla nel widget: widget=', await f.locator('#campo').inputValue(), 'mio=', await page.locator('#mio').inputValue());
  await scrivi(app, 'segreto'); muovi(mio); await page.waitForTimeout(400); tasti('Alt_L', 'm'); await page.waitForTimeout(800);
  console.log(ostile, 'incolla nella pagina: widget=', await f.locator('#campo').inputValue(), 'mio=', await page.locator('#mio').inputValue());
  // clic nel riquadro, poi la pagina
  clic(link.x ? { x: campo.x, y: campo.y } : campo); ultimo = campo; await page.waitForTimeout(400);
  await scrivi(app, 'niente'); muovi(vai); await page.waitForTimeout(400); tasti('Alt_L', 'j'); await page.waitForTimeout(800);
  console.log(ostile, 'cliccato nel riquadro, poi pagina', await appunti(app));
  await scrivi(app, 'niente'); muovi(link); await page.waitForTimeout(400); tasti('Alt_L', 'j'); await page.waitForTimeout(800);
  console.log(ostile, 'di nuovo widget', await appunti(app));
});

test('assegnare dal menu coi tasti veri', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, '<!doctype html><title>P</title><body style="padding:40px"><a id="vai" href="https://esempio.it/uno">un collegamento</a></body>');
  await finestraASchermo(app); await page.waitForTimeout(400);
  const schede = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.length);
  const n = await schede();
  const menu = menuDi(page);
  clic(await sulloSchermo(app, page, page, '#vai'), 50, 3); await page.waitForTimeout(500);
  const ic = menu.icona('share');
  if (!(await ic.isVisible())) { clic(await sulloSchermo(app, page, menu.superficie, '.sn-menu-griglia .sn-menu-row-overflow')); await page.waitForTimeout(300); }
  const b = await ic.boundingBox(); const z = await sulloSchermo(app, page, menu.superficie, '.sn-menu-griglia'); const zb = await menu.locator('.sn-menu-griglia').first().boundingBox();
  clic({ x: Math.round(z.x - zb.x - zb.width / 2 + b.x + b.width / 2), y: Math.round(z.y - zb.y - zb.height / 2 + b.y + b.height / 2) }, 50, 3); await page.waitForTimeout(400);
  clic(await sulloSchermo(app, page, menu.superficie, '.sn-menu-combinazione')); await page.waitForTimeout(300);
  console.log('fuoco', await fuoco(app));
  for (const k of [['Control_L', 't'], ['Control_L', 'w'], ['F5'], ['Control_L', 'c'], ['Alt_L', 'k']]) {
    tasti(...k); await page.waitForTimeout(250);
    console.log(k.join('+'), (await menu.sottomenu.innerText({ timeout: 1500 }).catch(() => 'SPARITO')).replace(/\n+/g, ' | ').slice(0, 130), 'schede', await schede() - n);
    fotografaSchermo(resolve(SHOTS, `vero-${k.join('')}.png`));
  }
  await page.waitForTimeout(1600);
  console.log('salvata', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).combinazioni)));
});
