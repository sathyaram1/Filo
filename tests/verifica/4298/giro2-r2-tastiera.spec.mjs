// #4298, verifica giro 2: la barra della foto usata da tastiera.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
async function apri(app, openTab) {
  await openTab('filo://newtab/');
  const foto = join(cartellaTemporanea('foto-'), 'caffe.jpg');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'marchi', 'foto-caffe.jpg'), foto);
  await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, pathToFileURL(foto).href);
  let p = null;
  await expect.poll(() => !!(p = app.windows().find((w) => w.url().includes('foto.html?f='))), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
  await p.locator('.pd-striscia').click();
  await expect(nella(p, 'condividi')).toBeInViewport({ ratio: 1 });
  return p;
}

test('r2 «Confronta» nella barra, tenuto premuto con Invio, mostra l\'originale come col mouse', async ({ app, openTab }) => {
  const p = await apri(app, openTab);
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', app: 'foto', operazione: 'blocca' }));
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', app: 'foto', operazione: 'aggiungi', elemento: 'Confronta' }));
  await expect(nella(p, 'confronta')).toHaveCount(1);
  await p.locator('.gp-app[data-id="filtri"] button').first().click();
  await p.mouse.move(300, 20);
  await p.waitForTimeout(800);
  // La stessa fetta della foto: in bianco e nero, poi l'originale a colori.
  const vista = async () => { const b = await p.locator('#foto').boundingBox(); return (await p.screenshot({ clip: { x: b.x + 20, y: b.y + 20, width: b.width - 40, height: b.height - 40 } })).toString('base64'); };
  const modificata = await vista();
  const b = await nella(p, 'confronta').boundingBox();
  await p.mouse.move(b.x + 38, b.y + 38);
  await p.mouse.down();
  await p.waitForTimeout(500);
  expect(await vista(), 'col mouse').not.toBe(modificata);
  await p.mouse.up();
  await p.mouse.move(300, 20);
  await p.waitForTimeout(500);
  expect(await vista()).toBe(modificata);
  await nella(p, 'confronta').focus();
  await p.keyboard.down('Enter');
  await p.waitForTimeout(500);
  const premuto = await vista();
  await p.keyboard.up('Enter');
  expect(premuto, 'con Invio').not.toBe(modificata);
});

test('r3 dall\'ultima icona di una riga, freccia destra non salta al «+» in fondo alla barra', async ({ app, openTab }) => {
  const p = await apri(app, openTab);
  await nella(p, 'ritaglia').focus();
  await p.keyboard.press('ArrowRight');
  expect(await p.evaluate(() => document.activeElement.closest('.gp-app')?.dataset.id || document.activeElement.className)).toMatch(/^(ritaglia|ruota)$/);
});
