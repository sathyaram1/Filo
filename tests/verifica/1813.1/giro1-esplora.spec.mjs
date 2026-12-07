// Verifica #1813.1 giro 1: sonde.

import { test, expect, apri, idAttiva, schedaSu } from '../../helpers/reteFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { tastoDestro, aspettaMenu, scegli } from '../../helpers/menuLinguetta.mjs';

const impostazioni = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security);
const pronta = (tab) => tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
const cardVisibili = (tab) => tab.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => c.offsetParent !== null).map((c) => c.textContent));
async function paginaSu(app, url) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => w.url() === url)), { timeout: 8000 }).toBe(true);
  return p;
}
const card = (t, extra = '') => `<div class="card" style="width:360px;height:80px;margin:8px;${extra}">${t}</div>`;

test('A annuncio per testo tolto da Sicurezza ricompare nella pagina aperta', async ({ app, shell, rete, openTab }) => {
  const ad = card('Offerta del giorno, sponsorizzato', 'background:#fc0');
  const url = rete.pagina('sito.test', '/feed', `<section class="feed">${card('Notizia uno') + ad + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Offerta del giorno' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  const sec = await openTab('filo://security/');
  const voce = sec.locator('#sec-riquadri-nascosti-list li', { hasText: 'Offerta del giorno' });
  await voce.locator('button', { hasText: 'Togli' }).click();
  await expect.poll(async () => (await impostazioni(app)).riquadriNascosti, { timeout: 5000 }).toEqual([]);
  await expect.poll(() => cardVisibili(tab), { timeout: 5000 }).toEqual(['Notizia uno', 'Offerta del giorno, sponsorizzato', 'Notizia due']);
});

test('B annuncio che cambia testo alla visita dopo', async ({ app, shell, rete }) => {
  const url = rete.pagina('sito.test', '/feed2', (n) => `<section class="feed">${n === 1
    ? card('Notizia uno') + card('Offerta del giorno · Sponsorizzato', 'background:#fc0') + card('Notizia due')
    : card('Notizia tre') + card('Notizia uno') + card('Scarpe in saldo · Sponsorizzato', 'background:#fc0') + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Offerta del giorno' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  console.log('VOCI', JSON.stringify((await impostazioni(app)).riquadriNascosti));
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Notizia tre' })).toBeVisible();
  await tab.waitForTimeout(1500);
  console.log('VISIBILI B', JSON.stringify(await cardVisibili(tab)));
});

test('C riquadro incorporato con lo zoom al 150%', async ({ app, shell, rete }) => {
  rete.pagina('sito.test', '/banner', '<body style="margin:0;background:#fc0"><h2 id="ad">Offerta del giorno</h2></body>');
  const url = rete.pagina('sito.test', '/gz', `<h1>TITOLO</h1><p style="height:300px">x</p><iframe id="f" src="/banner" width="400" height="150"></iframe><p id="resto">resto</p>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => x.view.webContents.getURL() === u);
    t.view.webContents.setZoomFactor(1.5);
  }, url);
  await tab.waitForTimeout(500);
  let f = null;
  await expect.poll(() => Boolean(f = tab.frames().find((x) => x.url().endsWith('sito.test/banner'))), { timeout: 8000 }).toBe(true);
  await f.locator('#ad').waitFor();
  await f.locator('#ad').click({ button: 'right' });
  await menuDi(f).scegli('Nascondi questo riquadro');
  await tab.waitForTimeout(1500);
  console.log('VOCI C', JSON.stringify((await impostazioni(app)).riquadriNascosti));
  await expect(tab.locator('#f')).toBeHidden({ timeout: 5000 });
});

test('E sito già in lista col blocco spento: il menu della scheda', async ({ app, shell, rete }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: false, blacklist: ['sito.test'] } } } }));
  const pagina = rete.pagina('sito.test', '/e', '<h1>SITO</h1>');
  await apri(app, shell, pagina);
  const id = await idAttiva(app);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  let voci = [];
  await aspettaMenu(app, (v) => { voci = v; return v.some((x) => /pubblicit/.test(x.testo || '')); });
  console.log('MENU E', JSON.stringify(voci.map((x) => x.testo)));
  console.log('SCHEDA E', JSON.stringify(await schedaSu(app, 'sito.test')));
});

test('F riquadro incorporato: la pagina scorre fra tasto destro e scelta', async ({ app, shell, rete }) => {
  rete.pagina('sito.test', '/b1', '<body style="margin:0;background:#fc0"><h2 id="ad">Primo annuncio</h2></body>');
  rete.pagina('sito.test', '/b2', '<body style="margin:0;background:#9cf"><h2 id="ad">Video del giorno</h2></body>');
  const url = rete.pagina('sito.test', '/gs', `<h1>TITOLO</h1><iframe id="f1" src="/b1" width="400" height="150"></iframe>
    <p style="height:20px">x</p><iframe id="f2" src="/b2" width="400" height="150"></iframe><p style="height:2000px">fine</p>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  let f = null;
  await expect.poll(() => Boolean(f = tab.frames().find((x) => x.url().endsWith('sito.test/b1'))), { timeout: 8000 }).toBe(true);
  await f.locator('#ad').waitFor();
  await f.locator('#ad').click({ button: 'right' });
  const menu = menuDi(f);
  await menu.locator('.sn-menu-griglia .sn-menu-row-overflow').first().click();
  await tab.mouse.wheel(0, 170);
  await tab.waitForTimeout(600);
  console.log('SCROLL F', await tab.evaluate(() => scrollY));
  try { await menu.scegli('Nascondi questo riquadro'); } catch (e) { console.log('MENU F chiuso', String(e).slice(0, 200)); }
  await tab.waitForTimeout(1500);
  console.log('VOCI F', JSON.stringify((await impostazioni(app)).riquadriNascosti));
  console.log('NASCOSTI F', JSON.stringify(await tab.evaluate(() => ['f1', 'f2'].map((i) => getComputedStyle(document.getElementById(i)).display))));
});

test('D Blocca questo sito su un indirizzo numerico', async ({ app, shell, rete, avvisi }) => {
  rete.pagina('127.0.0.1', '/ip', '<h1>LOCALE</h1>');
  const url = `http://127.0.0.1:${rete.port}/ip`;
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: true, blacklist: [] } } } }));
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(async () => !!(await schedaSu(app, '127.0.0.1')), { timeout: 8000 }).toBe(true);
  const id = await idAttiva(app);
  for (let i = 0; i < 2; i++) {
    await tastoDestro(shell, `.tab[data-id="${id}"]`);
    let voci = [];
    try {
      await aspettaMenu(app, (v) => { voci = v; return v.some((x) => x.testo === 'Blocca questo sito'); });
    } catch (e) { console.log('MENU D', JSON.stringify(voci.map((x) => x.testo))); break; }
    await scegli(app, 'Blocca questo sito');
    await shell.waitForTimeout(1500);
    console.log('LISTA D', i, JSON.stringify((await impostazioni(app)).siteBlock.blacklist));
    console.log('SCHEDA D', JSON.stringify(await schedaSu(app, '127.0.0.1')));
    try { console.log('AVVISO D', await (await avvisi()).locator('.shell-notif').last().textContent()); } catch (_) {}
    await shell.keyboard.press('Escape');
  }
});
