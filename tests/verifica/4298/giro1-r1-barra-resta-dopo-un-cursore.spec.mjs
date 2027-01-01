// #4298, verifica giro 1: mosso un cursore della luce, la barra sbloccata non se ne va più da sola.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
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

async function muoviLuce(p) {
  const r = await p.locator('.fa-riga input').first().boundingBox();
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await p.mouse.down();
  await p.mouse.move(r.x + r.width * 0.7, r.y + r.height / 2, { steps: 6 });
  await p.mouse.up();
  await expect.poll(() => p.evaluate(() => window.SN_FOTO_RITOCCO.attiva().stato().luce)).toBeGreaterThan(20);
}

test('r1 mossa la luminosità e portato il mouse via dalla barra, la barra rientra', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const p = await apri(app, copia('foto-gatto.jpg'));
  await barra(p);
  await muoviLuce(p);
  await p.mouse.move(300, 300, { steps: 10 });
  await expect.poll(() => aperta(p), { timeout: 5000 }).toBe(false);
});

test('r1 mossa la luminosità e scelto Copri, la barra rientra appena il mouse va sulla foto', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const p = await apri(app, copia('foto-gatto.jpg'));
  await barra(p);
  await muoviLuce(p);
  await nella(p, 'copri').click();
  const b = await p.locator('#foto').boundingBox();
  await p.mouse.move(b.x + 100, b.y + 100, { steps: 10 });
  await expect.poll(() => aperta(p), { timeout: 5000 }).toBe(false);
});
