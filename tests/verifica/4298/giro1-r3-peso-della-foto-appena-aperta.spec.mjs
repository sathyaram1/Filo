// #4298, verifica giro 1: di una foto non ancora modificata non si sa il peso, e «Condividi leggera» non compare.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
const aperta = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
const pronta = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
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

// 12 megapixel con la grana di una foto vera: oltre 5 MB.
async function pesante(openTab) {
  const banco = await openTab('filo://newtab/');
  const src = readFileSync(join(process.cwd(), 'tests', 'fixtures', 'marchi', 'foto-gatto.jpg')).toString('base64');
  const b64 = await banco.evaluate(async (b) => {
    const bm = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b}`)).blob());
    const c = document.createElement('canvas'); c.width = 4000; c.height = 3000;
    const x = c.getContext('2d'); x.drawImage(bm, 0, 0, 4000, 3000);
    const d = x.getImageData(0, 0, 4000, 3000);
    for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * 30; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
    x.putImageData(d, 0, 0);
    return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  }, src);
  const d = join(cartellaTemporanea('foto-'), 'cantiere');
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'telefono.jpg'), Buffer.from(b64, 'base64'));
  return join(d, 'telefono.jpg');
}

test('r3 una foto appena aperta: «Peso e formato» dice quanto pesa, e una pesante si può condividere leggera', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const p = await apri(app, await pesante(openTab));
  await barra(p);
  await nella(p, 'peso').hover();
  await expect.soft(p.locator('.gp-nome')).toHaveText(/Peso e formato · [\d,]+ MB/, { timeout: 10_000 });
  await nella(p, 'peso').click();
  await expect.soft(p.locator('.fc-conto')).toHaveText(/^[\d,]+ MB, 4000 × 3000/, { timeout: 5000 });
  await p.locator('.gp-torna').click();
  await nella(p, 'condividi').click({ button: 'right' });
  await expect(p.locator('.fc-box button', { hasText: 'Condividi leggera' })).toBeVisible();
});

test('r3 coperta una zona, riaperta la barra: «Condividi leggera» c\'è già al primo tasto destro', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const p = await apri(app, await pesante(openTab));
  await barra(p);
  await nella(p, 'copri').click();
  const b = await p.locator('#foto').boundingBox();
  await p.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5, { steps: 8 });
  await p.mouse.up();
  await expect.poll(() => aperta(p)).toBe(false);
  await p.keyboard.press('Escape');
  await expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO.attiva().peso()), { timeout: 20_000 }).toBe(true);
  await barra(p);
  await p.waitForTimeout(6000);
  await nella(p, 'condividi').click({ button: 'right' });
  await expect(p.locator('.fc-box button', { hasText: 'Condividi leggera' })).toBeVisible();
});
