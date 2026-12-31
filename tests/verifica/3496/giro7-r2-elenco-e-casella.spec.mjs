// #3496, giro 7: scegliere tutto, la foto dentro un archivio, il file nominato nella risposta, la casella dopo un
// trascinamento.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { archivio } from '../../helpers/archivi.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';

const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
async function apri(app, file) {
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  return aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
}
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));

test('r2 Ctrl+A sceglie anche le cartelle: Estrai le porta fuori', async ({ app }) => {
  const d = cartellaInCasa('g7-');
  // Con pochi file le cartelle nascono aperte: il difetto si vede quando sono chiuse.
  const file = { 'primo.txt': '1', 'secondo.txt': '2' };
  for (let i = 0; i < 50; i++) file[`cartella/nota ${i}.txt`] = `n${i}`;
  const page = await apri(app, await archivio(join(d, 'tanti.zip'), file));
  await expect(riga(page, 'cartella')).toBeVisible();
  await expect(riga(page, 'cartella/nota 0.txt')).toHaveCount(0);
  await riga(page, 'primo.txt').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.locator('[data-elemento="estrai"]').click();
  const avviso = page.locator('.ct-avviso').filter({ hasText: /Estratt[io] / });
  await expect(avviso).toBeVisible({ timeout: 15_000 });
  expect(readdirSync(join(d, 'tanti')).sort(), await avviso.innerText()).toEqual(['cartella', 'primo.txt', 'secondo.txt']);
});

test('r3 una foto dentro un archivio si apre nel lettore delle foto', async ({ app }) => {
  const d = cartellaInCasa('g7-');
  const page = await apri(app, await archivio(join(d, 'foto.zip'), { 'mare.png': readFileSync('assets/icons/icon-128.png'), 'b.txt': 'x' }));
  await riga(page, 'mare.png').click();
  await expect.poll(async () => (await indirizzi(app)).filter((u) => /foto|mare/.test(u)).join(' '), { timeout: 15_000 }).toMatch(/^filo:\/\/foto\//);
});

test('r4 il file nominato nella risposta si clicca e si apre', async ({ app }) => {
  await modelloFinto(app, [{ text: JSON.stringify({ text: 'Sì, è «pratica/ALL_03_def_v2.pdf», datata 14 marzo 2026.', highlight: null, choices: null, collapse: false, status: 'done' }) }]);
  const d = cartellaInCasa('g7-');
  const page = await apri(app, await archivio(join(d, 'pratica.zip'), { 'pratica/ALL_03_def_v2.pdf': pdf([['Relazione geologica del 14 marzo 2026']]), 'pratica/x.txt': 'altro' }));
  await expect(riga(page, 'pratica/x.txt')).toBeVisible();
  await page.locator('#domanda').fill('c\'è la relazione geologica?');
  await page.locator('#domanda').press('Enter');
  const risposta = page.locator('html > .sn-sidebar');
  await expect(risposta).toContainText('14 marzo', { timeout: 20_000 });
  const nome = risposta.locator('a, button, [role="link"], [role="button"], [data-nome]').filter({ hasText: 'ALL_03_def_v2.pdf' }).first();
  await expect(nome, 'il nome del file è un collegamento').toBeVisible();
  await nome.click();
  await expect.poll(async () => (await indirizzi(app)).some((u) => u.includes('ALL_03')), { timeout: 15_000 }).toBe(true);
});

test('r5 dopo un file trascinato fuori, un testo lasciato nella casella resta quello', async ({ app }) => {
  const d = cartellaInCasa('g7-');
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'uno.txt': '1', 'due.txt': '2' }));
  await expect(riga(page, 'uno.txt')).toBeVisible();
  await app.evaluate(({ webContents }) => { for (const wc of webContents.getAllWebContents()) wc.startDrag = () => { globalThis.__trascinato = true; }; });
  const b = await riga(page, 'uno.txt').boundingBox();
  await page.mouse.move(b.x + 60, b.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 90, b.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => app.evaluate(() => !!globalThis.__trascinato)).toBe(true);
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'un testo scelto altrove');
    const t = document.getElementById('domanda');
    for (const k of ['dragenter', 'dragover', 'drop']) t.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  expect(await page.locator('#domanda').inputValue()).not.toContain('uno.txt');
});
