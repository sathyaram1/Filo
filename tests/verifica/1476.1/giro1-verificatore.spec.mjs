// #1476.1, verifica giro 1 (chi verifica) — la barra vista sullo schermo vero, e i casi in cui si potrebbe perdere qualcosa.

import { execFileSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, CTRL_C, CTRL_L, paginaBarraIndirizzo, statoBarraIndirizzo as stato, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const scrivi = (app, t) => app.evaluate(({ clipboard }, x) => clipboard.writeText(x), t);
const aperta = (app) => expect.poll(() => stato(app).then((s) => s.pronta && s.visibile), { timeout: 10_000 }).toBe(true);
const chiusa = (app) => expect.poll(() => stato(app).then((s) => [s.aperta, s.visibile])).toEqual([false, false]);
const PAGINA = '<title>SITO</title><style>body{margin:0;font:20px sans-serif;background:#fff}</style><h1 id="ok">Il titolo in cima alla pagina</h1><p>Testo di un articolo qualunque.</p><textarea id="t"></textarea>';
const V = { k: 'V', m: ['control'] };

function foto(info, nome) {
  if (process.platform !== 'linux') return;
  try { execFileSync('import', ['-window', 'root', info.outputPath(nome)], { timeout: 15_000 }); } catch (_) {}
}

test('sullo schermo: prima, con la barra e dopo Esc', async ({ app, openTab, testServer }, info) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.waitForSelector('#ok');
  await tastieraAllaPagina(app);
  await page.waitForTimeout(500);
  foto(info, '1-prima.png');
  await batti(app, [CTRL_L]);
  await aperta(app);
  await page.waitForTimeout(500);
  foto(info, '2-barra.png');
  await batti(app, ['Escape']);
  await chiusa(app);
  await page.waitForTimeout(300);
  foto(info, '3-dopo.png');
});

test('copiare con Ctrl+L, tornare nella pagina con Esc e incollare: il testo già scritto resta', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.locator('#t').click();
  await tastieraAllaPagina(app);
  await batti(app, [...'guarda ']);
  await scrivi(app, 'prima');
  await batti(app, [CTRL_L, CTRL_C]);
  await expect.poll(() => appunti(app), { timeout: 10_000 }).toBe(page.url());
  await batti(app, ['Escape']);
  await chiusa(app);
  await expect.poll(() => stato(app).then((s) => s.tastiera)).toBe('pagina');
  await batti(app, [V]);
  await expect(page.locator('#t')).toHaveValue(`guarda ${page.url()}`);
});

test('col testo non inviato nella pagina, un javascript: dalla barra non gira da nessuna parte e il testo resta', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.locator('#t').fill('testo da non perdere');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    return !!tm.tabs.find((t) => t.id === tm.activeId).formDirty;
  }), { timeout: 10_000 }).toBe(true);
  await tastieraAllaPagina(app);
  await batti(app, [CTRL_L]);
  await aperta(app);
  await (await paginaBarraIndirizzo(app)).locator('#indirizzo').fill('javascript:document.title="PRESA"');
  await batti(app, ['Return']);
  await chiusa(app);
  await page.waitForTimeout(1000);
  await expect(page.locator('#t')).toHaveValue('testo da non perdere');
  expect(await page.title()).toBe('SITO');
  const titoli = await app.evaluate(({ webContents }) => webContents.getAllWebContents().map((w) => w.getTitle()));
  expect(titoli).not.toContain('PRESA');
});

test('incollare un indirizzo e premere Invio ci va, e Indietro riporta alla pagina di prima', async ({ app, openTab, testServer }) => {
  const altro = testServer.html('<title>ALTRO</title><h1>altro</h1>');
  const page = await openTab(testServer.html(PAGINA));
  await page.waitForSelector('#ok');
  const da = page.url();
  await scrivi(app, `${altro}\n`);
  await tastieraAllaPagina(app);
  await batti(app, [CTRL_L, V]);
  await aperta(app);
  await expect((await paginaBarraIndirizzo(app)).locator('#indirizzo')).toHaveValue(altro);
  await batti(app, ['Return']);
  await expect.poll(() => stato(app).then((s) => s.url), { timeout: 15_000 }).toBe(altro);
  await chiusa(app);
  await expect.poll(() => stato(app).then((s) => s.tastiera)).toBe('pagina');
  await batti(app, [{ k: 'Left', m: ['alt'] }]);
  await expect.poll(() => stato(app).then((s) => s.url), { timeout: 15_000 }).toBe(da);
});

test('una pagina che non può leggere la barra: nessun tasto e nessun fuoco le arriva mentre si scrive', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(`${PAGINA}<script>window.k=[];for(const n of ['keydown','keyup','keypress','input'])addEventListener(n,(e)=>k.push(n+':'+(e.key||'')),true);setInterval(()=>document.getElementById('t').focus(),50)</script>`));
  await page.waitForSelector('#ok');
  await tastieraAllaPagina(app);
  await batti(app, [CTRL_L]);
  await aperta(app);
  await page.evaluate(() => { window.k.length = 0; });
  for (const c of 'segreto') { await batti(app, [c]); await page.waitForTimeout(80); }
  await expect((await paginaBarraIndirizzo(app)).locator('#indirizzo')).toHaveValue('segreto');
  expect(await page.evaluate(() => window.k)).toEqual([]);
  expect(await page.locator('#t').inputValue()).toBe('');
});
