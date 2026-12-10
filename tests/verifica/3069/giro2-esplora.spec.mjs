// Verifica #3069, giro 2: esplorazione (testi della pagina nella riga a riposo, «solo al passaggio» da tastiera e nei
// menu della finestra, Copia immagine negli appunti, aspetto nei vari contesti).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from '../../helpers/barra.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');

const SITO = (img) => `<!doctype html><html><head><title>Ricette</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1600px">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <p><a id="js" href="javascript:void(0)">un collegamento finto</a></p>
  <p><a id="mail" href="mailto:mario@esempio.it">scrivimi</a></p>
  <img id="foto" src="${img}" width="160" height="90" alt="Un gatto">
  <label for="cerca">Cerca nel sito</label> <input id="cerca">
  <div id="vuoto" style="height:300px"></div>
  </body></html>`;

const riga = (menu) => menu.valuta(() => {
  const r = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
  if (!r) return null;
  return { testo: r.textContent, html: r.innerHTML, titolo: r.title, visibile: r.getClientRects().length > 0 && getComputedStyle(r).visibility !== 'hidden' };
});

test('esplora: titoli con markup ed emoji, collegamenti senza sito', async ({ openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  const menu = menuDi(page);
  const strano = '<b>Ciao</b> <img src=x onerror="window.__x=1"> 😀 fine';
  await page.evaluate((t) => { document.title = t; }, strano);
  const dimmi = async (sel, nome) => {
    await page.locator(sel).click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    await page.waitForTimeout(200);
    const r = await riga(menu);
    await menu.principale.screenshot({ path: `${SHOTS}/v3069g2-${nome}.png` });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    return r;
  };
  const pag = await dimmi('#vuoto', 'markup');
  console.log('PAGINA', JSON.stringify(pag));
  const js = await dimmi('#js', 'js');
  console.log('JS', JSON.stringify(js));
  const mail = await dimmi('#mail', 'mail');
  console.log('MAIL', JSON.stringify(mail));
  const campo = await dimmi('#cerca', 'campo');
  console.log('CAMPO', JSON.stringify(campo));
  await page.locator('#testo').selectText();
  const sel = await dimmi('#testo', 'selezione');
  console.log('SEL', JSON.stringify(sel));
  console.log('XSS', await page.evaluate(() => window.__x));
});

test('esplora: «solo al passaggio» da tastiera', async ({ app, openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  const menu = menuDi(page);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  await page.waitForTimeout(500);
  await page.locator('#vuoto').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  const prima = await riga(menu);
  await menu.tastiera.press('ArrowRight');
  await page.waitForTimeout(200);
  const dopo = await riga(menu);
  const fuoco = await menu.valuta(() => (document.activeElement && document.activeElement.getAttribute('aria-label')) || String(document.activeElement && document.activeElement.className));
  await menu.principale.screenshot({ path: `${SHOTS}/v3069g2-tastiera.png` });
  console.log('TASTIERA', JSON.stringify({ prima, dopo, fuoco }));
  await page.keyboard.press('Escape');
});

test('esplora: tema scuro, riga a riposo e al passaggio', async ({ app, shell, openTab, testServer }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }));
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  await page.waitForFunction(() => document.getElementById('foto').complete);
  const menu = menuDi(page);
  await page.waitForTimeout(500);
  await page.locator('#foto').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069g2-scuro-foto.png` });
  await page.keyboard.press('Escape');
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  await page.waitForTimeout(500);
  await page.locator('#js').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069g2-scuro-link-riposo.png` });
  const b = await menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn').first().boundingBox();
  await menu.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(200);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069g2-scuro-link-passa.png` });
});

test('esplora: «solo al passaggio» nel menu della barra laterale, col puntatore vero', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Sito</title><body style="padding:40px"><h1>Un sito</h1></body>');
  for (const modo of ['sempre', 'passaggio']) {
    await app.evaluate((_, nome) => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome } }), modo);
    const barra = await barraPage(app);
    await comandaBarra(app, 'clic');
    await pannelloFermo(barra);
    await barra.locator('#ora').click({ button: 'right' });
    const m = await menuAperto(app);
    expect(m).toBeTruthy();
    await m.waitForTimeout(300);
    const stato = () => m.evaluate(() => {
      const n = document.querySelector('.nome'); const c = document.querySelector('.cella');
      const r = c.getBoundingClientRect();
      return { nome: n ? n.textContent : null, vis: n ? n.getBoundingClientRect().height : 0, cx: r.x + r.width / 2, cy: r.y + r.height / 2, top: r.top,
        celle: [...document.querySelectorAll('.cella')].map((x) => x.getAttribute('aria-label')), w: document.querySelector('.menu').getBoundingClientRect().width,
        segni: [...document.querySelectorAll('.cella')].filter((b) => !['none', 'normal', ''].includes(getComputedStyle(b, '::after').content)).length };
    });
    const prima = await stato();
    await m.screenshot({ path: `${SHOTS}/v3069g2-barra-${modo}-riposo.png` });
    await m.mouse.move(prima.cx, prima.cy);
    await m.waitForTimeout(200);
    const durante = await stato();
    await m.screenshot({ path: `${SHOTS}/v3069g2-barra-${modo}-passa.png` });
    await m.mouse.move(2, 2);
    await m.waitForTimeout(300);
    const dopo = await stato();
    console.log('BARRA', modo, JSON.stringify({ prima, durante, dopo }));
    await m.keyboard.press('Escape').catch(() => {});
    await m.waitForTimeout(300);
  }
});
