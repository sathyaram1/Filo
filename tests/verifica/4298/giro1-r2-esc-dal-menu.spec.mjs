// #4298, verifica giro 1: Esc col menu del tasto destro aperto chiude anche ciò che c'è sotto.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { fotoInRisposta } from '../../helpers/chatImmagini.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
const aperta = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
const pronta = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
function copia(nome) {
  const d = join(cartellaTemporanea('foto-'), 'cantiere');
  mkdirSync(d, { recursive: true });
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'marchi', nome), join(d, nome));
  return join(d, nome);
}
async function apri(app, file) {
  await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, pathToFileURL(file).href);
  let p = null;
  await expect.poll(() => !!(p = app.windows().find((w) => w.url().includes('foto.html?f='))), { timeout: 20_000 }).toBe(true);
  await pronta(p);
  return p;
}
async function barra(p) {
  if (!await aperta(p)) await p.locator('.pd-striscia').click();
  await expect(nella(p, 'copri')).toBeInViewport({ ratio: 1 });
}

test('r2 Esc chiude il menu di uno strumento, la barra resta', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const p = await apri(app, copia('foto-gatto.jpg'));
  await barra(p);
  await nella(p, 'segna').click({ button: 'right' });
  await expect(p.locator('.fc-box')).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('.fc-box')).toHaveCount(0);
  expect(await aperta(p)).toBe(true);
});

test('r2 Esc chiude il menu di una voce dell\'elenco, l\'elenco resta', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const p = await apri(app, copia('foto-gatto.jpg'));
  await barra(p);
  await p.locator('.gp-piu').click();
  await p.locator('.gp-voce[data-id="specchia"]').click({ button: 'right' });
  await expect(p.locator('.fc-box')).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('.fc-box')).toHaveCount(0);
  await expect(p.locator('.gp-elenco')).toBeVisible();
});

test('r2 nella home, col lucchetto chiuso, Esc chiude il menu e la foto resta aperta', async ({ app, openTab }) => {
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await imgs.first().click();
  await pronta(page);
  await barra(page);
  await page.locator('.gp-lucchetto').click();
  await nella(page, 'segna').click({ button: 'right' });
  await expect(page.locator('.fc-box')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.fc-box')).toHaveCount(0);
  await expect(page.locator('#lightbox.open')).toHaveCount(1);
});
