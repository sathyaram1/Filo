// #1375 e #890 — chi imita un marchio lo decide un classificatore sul computer, lo stesso per il menu del link e per
// l'apertura della pagina; sui nomi che lascia in dubbio il menu chiede a Jev (qui finto) e aggiunge l'avviso quando
// arriva, senza aspettarlo.

import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi, superficieDelMenu } from './helpers/menuContestuale.mjs';

const ROOT = join(import.meta.dirname, '..');
const SB = join(ROOT, 'src', 'main', 'services', 'safebrowse');
// Le imitazioni d'Amazon del set di prova: quale cade nella fascia di dubbio lo dice il modello, nel main.
const AMAZON = readFileSync(join(ROOT, 'tests', 'unit', 'dati', 'imitazioni-prova.tsv'), 'utf8').split('\n')
  .filter((r) => r && !r.startsWith('#')).map((r) => r.split('\t')).filter(([, m]) => m === 'amazon').map(([h]) => h);
const dubbio = (app) => app.evaluate(({ }, [dir, nomi]) => {
  const Jev = process.mainModule.require(dir + '/jev.js');
  return nomi.find((h) => Jev.dubbio('https://' + h + '/')) || '';
}, [SB, AMAZON]);

const NOMI = [
  'https://paypa1.com/login', 'https://inps-rimborso.com/', 'https://amazon.shop/', 'https://poste.it.accesso-sicuro.net/',
  'https://microsoft-it.com/', 'https://team.com/', 'https://www.ilpost.it/', 'https://www.telegraph.co.uk/',
  'https://esempio-tranquillo.test/', 'https://www.amazon.it/',
];

const pagina = (href) => `<!doctype html><html><body style="padding:40px;font:16px sans-serif">
  <p><a id="lnk" href="${href}">Apri il collegamento</a></p></body></html>`;

test('il menu del link e l’apertura della pagina danno lo stesso verdetto sugli stessi nomi', async ({ app, openTab, testServer }) => {
  const apertura = await app.evaluate(({ }, [dir, nomi]) => {
    const E = process.mainModule.require(dir + '/engine.js');
    return nomi.map((u) => !!E.checkSync(u).imp);
  }, [SB, NOMI]);
  expect(apertura.filter(Boolean).length).toBeGreaterThanOrEqual(5);
  for (const [i, href] of NOMI.entries()) {
    const page = await testServer.openReady(openTab, pagina(href));
    await page.locator('#lnk').click({ button: 'right' });
    const menu = menuDi(page).locator('.sn-menu');
    await expect(menu.locator('.sn-menu-inline[data-subject="link"]')).toBeVisible();
    const avviso = menu.locator('.sn-menu-link-warn');
    if (apertura[i]) {
      await expect(avviso, href).toBeVisible({ timeout: 3000 });
      await expect(avviso, href).toContainText('imitazione');
    } else {
      await page.waitForTimeout(600);
      await expect(avviso.filter({ hasText: 'imitazione' }), href).toHaveCount(0);
    }
    await page.keyboard.press('Escape');
    await page.close();
  }
});

test('su un nome dubbio il menu si apre subito e l’avviso col marchio di Jev arriva dopo', async ({ app, openTab, testServer }) => {
  await app.evaluate(({ }, dir) => {
    const Jev = process.mainModule.require(dir + '/jev.js');
    Jev.dimentica();
    globalThis.__jevChiesto = [];
    Jev.configure({
      impostazioni: async () => ({ models: { safebrowse_link_brand: '~typesafe/jev-latest' }, excludedProviders: [] }),
      decide: async (opts) => {
        globalThis.__jevChiesto.push(opts.requests[0].state);
        await new Promise((r) => setTimeout(r, 1500));
        opts.onAnswer(0, { marchio: { choice: 'amazon', confidence: 0.9 } });
        return { servedBy: 'TypeSafe', model: 'typesafe/jev-1.13', violation: false };
      },
    });
  }, SB);
  const host = await dubbio(app);
  expect(host, 'nessuna imitazione di prova nella fascia di dubbio').toBeTruthy();
  const page = await testServer.openReady(openTab, pagina(`https://${host}/pz7q?u=mrx81`));
  const t0 = Date.now();
  await page.locator('#lnk').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu.locator('.sn-menu-inline[data-subject="link"]')).toBeVisible();
  const aperto = Date.now() - t0;
  // Il menu non aspetta Jev, che qui risponde dopo un secondo e mezzo.
  expect(aperto).toBeLessThan(1400);
  await expect(menu.locator('.sn-menu-link-warn')).toHaveCount(0);
  await expect.poll(() => app.evaluate(() => globalThis.__jevChiesto.length), { message: 'la domanda a Jev non è partita' }).toBe(1);
  const dalMain = await app.evaluate(async ({ }, [dir, u]) => {
    const Jev = process.mainModule.require(dir + '/jev.js');
    const r = await Jev.chiedi(u);
    return r && r.codice;
  }, [SB, `https://${host}/pz7q?u=mrx81`]);
  expect(dalMain).toBe('typosquatting:amazon.com');
  const avviso = menu.locator('.sn-menu-link-warn');
  await expect(avviso).toBeVisible({ timeout: 6000 });
  await expect(avviso).toContainText('amazon.com');
  console.log(`[misura] menu aperto in ${aperto} ms, avviso di Jev dopo ${Date.now() - t0} ms`);
  await superficieDelMenu(page).screenshot({ path: 'tests/.shots/890-avviso-jev.png' });
  const chiesto = await app.evaluate(() => globalThis.__jevChiesto);
  expect(chiesto).toEqual([{ host }]);

  // Riaperto sullo stesso nome, la risposta c'è già: Jev non si richiede.
  await page.keyboard.press('Escape');
  await page.locator('#lnk').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu .sn-menu-link-warn')).toContainText('amazon.com', { timeout: 6000 });
  expect(await app.evaluate(() => globalThis.__jevChiesto.length)).toBe(1);
});

test('senza Jev (posto vuoto) il nome dubbio resta col verdetto del computer, senza errori a schermo', async ({ app, openTab, testServer }) => {
  await app.evaluate(({ }, dir) => {
    const Jev = process.mainModule.require(dir + '/jev.js');
    Jev.dimentica();
    globalThis.__jevChiesto = [];
    Jev.configure({
      impostazioni: async () => ({ models: { safebrowse_link_brand: '' }, excludedProviders: [] }),
      decide: async (opts) => { globalThis.__jevChiesto.push(opts); throw new Error('non doveva partire'); },
    });
  }, SB);
  const host = await dubbio(app);
  expect(host).toBeTruthy();
  const page = await testServer.openReady(openTab, pagina(`https://${host}/`));
  await page.locator('#lnk').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu.locator('.sn-menu-inline[data-subject="link"]')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(menu.locator('.sn-menu-link-warn')).toHaveCount(0);
  expect(await app.evaluate(() => globalThis.__jevChiesto.length)).toBe(0);
});
