// #3496, giro 6: esplorazione, terza parte.

import { readFileSync, readdirSync, writeFileSync, rmSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { _electron as electron } from '@playwright/test';
import { test, expect, aspettaFinestra, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaInCasa, cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { archivio, zipGrezzo } from '../../helpers/archivi.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';

const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const estrai = (page) => page.locator('[data-elemento="estrai"]').click();
const lancia = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const contenuto = (app) => aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
async function apri(app, file) { await lancia(app, file); return contenuto(app); }
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
const righe = (page) => page.locator('.ct-riga').evaluateAll((l) => l.map((x) => x.dataset.nome));
const avvisiDi = async (page) => JSON.stringify(await page.locator('.ct-avviso').allInnerTexts());
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const dove = () => cartellaInCasa('g6-');

test('z1 riapri scheda chiusa; il file cambia, sparisce', async ({ app, shell }) => {
  const d = dove();
  const z = await archivio(join(d, 'a.zip'), { 'uno.txt': '1', 'due.txt': '2' });
  const page = await apri(app, z);
  await expect(riga(page, 'uno.txt')).toBeVisible();
  await shell.evaluate(async () => { for (const t of (await window.filoShell.tabs.snapshot()).tabs) if (t.url.includes('filo://contenuto/')) await window.filoShell.tabs.close(t.id); });
  await pausa(800);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriChiusa({}));
  await pausa(2500);
  console.log('Z1 riaperta', await indirizzi(app));
  const p2 = await contenuto(app);
  console.log('Z1', await righe(p2));
  writeFileSync(z, readFileSync(await archivio(join(d, 'x', 'b.zip'), { 'nuovo.txt': 'n', 'altro.txt': 'a' })));
  await p2.reload(); await pausa(1500);
  console.log('Z1 cambiato', await righe(p2));
  renameSync(z, join(d, 'spostato.zip'));
  await riga(p2, (await righe(p2))[0]).click(); await pausa(1200);
  console.log('Z1 sparito clic', await avvisiDi(p2));
  await p2.reload(); await pausa(1500);
  console.log('Z1 sparito', JSON.stringify(await p2.locator('body').innerText()));
});

test('z2 quali nomi sono programmi, e quali chiedono', async ({ app }) => {
  const d = dove();
  const nomi = ['a.exe', 'b.desktop', 'c.lnk', 'd.url', 'e.hta', 'f.ps1', 'g.jar', 'h.AppImage', 'i.command', 'l.scr', 'm.vbs', 'n.sh', 'o.docm', 'p.iso', 'q.msi', 'r.js', 's.bat', 't.py', 'u.reg', 'v.html', 'z.exe ', 'w.exe.', 'fattura‮fdp.exe', 'x.pdf.exe', 'y.EXE', 'k.deb', 'j.dmg', 'nota.txt', 'es.settingcontent-ms', 'lib.dll', 'cpl.cpl', 'ap.application'];
  const page = await apri(app, zipGrezzo(join(d, 'n.zip'), nomi.map((nome) => ({ nome, dati: 'x' }))));
  await expect(page.locator('.ct-riga').first()).toBeVisible();
  console.log('Z2 senza la scritta', await page.locator('.ct-riga').evaluateAll((l) => l.filter((x) => !/Programma/.test(x.textContent)).map((x) => x.dataset.nome)));
  await page.screenshot({ path: 'tests/.shots/g6-programmi.png' });
  await estrai(page); await pausa(800);
  console.log('Z2', JSON.stringify(await confirmText(page)));
  await clickConfirm(page); await pausa(1500);
  console.log('Z2', await avvisiDi(page), readdirSync(join(d, 'n')));
});

test('z3 il riavvio di Filo ritrova la scheda dell\'archivio, il punto e l\'Annulla', async () => {
  const profilo = cartellaTemporanea('g6p-'); const d = dove();
  const avvia = () => electron.launch({ args: [...argomentiScala, '.'], cwd: resolve('.'), env: { ...process.env, FILO_USER_DATA: profilo, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' } });
  const z = await archivio(join(d, 'a.zip'), { 'c/uno.pdf': pdf([['x']]), 'c/due.txt': '2', 'tre.txt': '3' });
  let app = await avvia();
  try {
    await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'niente home');
    const page = await apri(app, z);
    await expect(riga(page, 'c/due.txt')).toBeVisible();
    await riga(page, 'c').click();
    await estrai(page); await pausa(1500);
    await riga(page, 'tre.txt').click(); await pausa(2500);
    console.log('Z3 prima', await indirizzi(app), readdirSync(d));
  } finally { await chiudiApp(app); }
  app = await avvia();
  try {
    await pausa(4000);
    console.log('Z3 dopo', await indirizzi(app));
    const page = app.windows().find((w) => w.url().startsWith('filo://contenuto/'));
    if (page) {
      console.log('Z3', await righe(page));
      await page.keyboard.press('ControlOrMeta+z'); await pausa(2000);
      console.log('Z3 annullato', readdirSync(d), await avvisiDi(page));
    }
  } finally { await chiudiApp(app); rmSync(profilo, { recursive: true, force: true }); }
});

test('z4 da solo: tempo di un archivio da 140 MB già nel lettore', async ({ app }) => {
  const d = dove(); const f = {};
  for (let i = 0; i < 60; i++) f[`p/d ${i}.txt`] = 'riga di prova '.repeat(5000);
  f['p/grosso.bin'] = Buffer.alloc(140e6, 3);
  const z = await archivio(join(d, 'g.zip'), f, ['-mx=0']);
  await apri(app, await archivio(join(d, 'q.zip'), { 'a.txt': '1', 'b.txt': '1' }));
  await pausa(1500);
  const t = Date.now();
  await lancia(app, z);
  let n;
  await expect.poll(async () => (n = app.windows().filter((w) => w.url().startsWith('filo://contenuto/'))).length, { intervals: [30] }).toBe(2);
  await expect.poll(async () => { for (const w of n) if (await riga(w, 'p/grosso.bin').count()) return true; return false; }, { intervals: [30], timeout: 15000 }).toBe(true);
  console.log('Z4 ms', Date.now() - t);
});

test('z5 un file dentro un archivio aperto due volte e l\'originale resta; solo un file: si apre da sé', async ({ app }) => {
  const d = dove();
  const z = await archivio(join(d, 'solo.zip'), { 'unico.pdf': pdf([['Unico']]) });
  await lancia(app, z); await pausa(3500);
  console.log('Z5', await indirizzi(app), readdirSync(d));
  await lancia(app, z); await pausa(2500);
  console.log('Z5 di nuovo', await indirizzi(app));
});
