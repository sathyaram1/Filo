// #3131 — i disegni decisi dall'owner arrivano dove l'utente li vede: il tasto destro di un testo selezionato, di
// un'immagine e di un filmato, la barra laterale col suo «Altro…» e il menu Impostazioni della finestra.
// Fotografie in tests/.shots/icone-ridisegnate-*.png.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, pannelloFermo } from './helpers/barra.mjs';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.self = globalThis.self || globalThis;
createRequire(import.meta.url)('../src/shared/icons.js');
const ICONS = globalThis.SN_ICONS;

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
const SITO = (img) => `<!doctype html><html><head><title>Icone</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <img id="foto" src="${img}" width="160" height="90" alt="foto">
  <p><video id="film" width="240" height="135" style="background:#222"></video></p>
  </body></html>`;

// Il tratto che distingue ogni disegno nuovo da quello di prima (src/shared/icons.js).
const SEGNO = {
  readAloud: 'M3.5 18L8 6l4.5 12', transcribe: 'M7.5 6v12', cut: 'M9.1 9.25L20.4 17.2', colorPicker: 'M13.8 7.8l3-3',
  incognito: 'M10.4 16.6q1.6-1 3.2 0',
};

const disegno = (loc) => loc.locator('svg').first().innerHTML();

test('il tasto destro di testo, immagine e filmato mostra i disegni nuovi', async ({ openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  const menu = menuDi(page);

  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('testo'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const t = await page.locator('#testo').boundingBox();
  await page.mouse.click(t.x + 30, t.y + t.height / 2, { button: 'right' });
  const leggi = menu.locator('.sn-menu-griglia [data-sn-verbo="readAloud"]');
  await expect(leggi).toBeVisible();
  expect(await disegno(leggi), 'Leggi è la A con le onde, non l\'altoparlante').toContain(SEGNO.readAloud);
  await menu.principale.screenshot({ path: resolve(SHOTS, 'icone-ridisegnate-testo.png') });
  await page.keyboard.press('Escape');

  await page.evaluate(() => getSelection().removeAllRanges());
  await page.locator('#foto').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await menu.locator('.sn-menu-row-overflow').click();
  const trascrivi = menu.locator('[data-sn-verbo="transcribe"]');
  await expect(trascrivi).toBeVisible();
  expect(await disegno(trascrivi), 'Trascrivi sono le barre del suono e le righe').toContain(SEGNO.transcribe);
  await menu.principale.screenshot({ path: resolve(SHOTS, 'icone-ridisegnate-immagine.png') });
  await page.keyboard.press('Escape');

  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  expect(await disegno(menu.locator('.sn-menu-griglia [data-sn-verbo="transcribe"]'))).toContain(SEGNO.transcribe);
  await menu.locator('.sn-menu-row-overflow').click();
  await expect(menu.locator('.sn-menu-altro')).toBeVisible();
  await menu.principale.screenshot({ path: resolve(SHOTS, 'icone-ridisegnate-filmato.png') });
  await page.keyboard.press('Escape');
});

test('nella barra il contagocce si chiama Contagocce e ha il disegno nuovo, come l\'incognito', async ({ app }) => {
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const incognito = barra.locator('#nav .ico[data-id="incognito"]');
  expect(await disegno(incognito)).toContain(SEGNO.incognito);
  await barra.locator('#nav [data-altro]').click();
  const contagocce = barra.locator('#nav .ico[data-id="colorPicker"]');
  await expect(contagocce).toBeVisible();
  expect(await disegno(contagocce)).toContain(SEGNO.colorPicker);
  const nome = await contagocce.evaluate((b) => `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.dataset.nome || ''} ${b.textContent}`);
  expect(nome).toContain('Contagocce');
  expect(nome).not.toContain('Color picker');
  await barra.screenshot({ path: resolve(SHOTS, 'icone-ridisegnate-barra.png') });
});

test('nel menu Impostazioni Preferenze ha l\'ingranaggio, Altro i cursori, e nessuna icona si ripete', async ({ app, shell }) => {
  await shell.evaluate(() => document.getElementById('nav-settings').click());
  let popup = null;
  await expect.poll(async () => {
    popup = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/menu.html'); } catch (_) { return false; } }) || null;
    return popup ? popup.locator('.menu').count().catch(() => 0) : 0;
  }, { timeout: 8000 }).toBeGreaterThan(0);
  const icone = await popup.evaluate(() => [...document.querySelectorAll('.item')]
    .map((b) => [b.textContent.trim(), (b.querySelector('svg') || {}).innerHTML || '']));
  const di = (nome) => (icone.find(([k]) => k.startsWith(nome)) || [])[1];
  // Il disegno della libreria, passato dallo stesso DOM perché il confronto sia sul testo.
  const cursori = await popup.evaluate((s) => {
    const t = document.createElement('div');
    t.innerHTML = s;
    return t.querySelector('svg').innerHTML;
  }, ICONS.sliders(16));
  // Il mozzo al centro: c'è in tutte e due le forme dell'ingranaggio, la copia del popup e la libreria.
  expect(di('Preferenze'), 'Preferenze e Regola sono la stessa idea: l\'ingranaggio').toContain('<circle cx="12" cy="12"');
  expect(di('Altro'), 'Altro ha i cursori, non lo stesso ingranaggio (#3131.1)').toBe(cursori);
  const disegni = icone.map(([, d]) => d);
  expect(disegni.every(Boolean), 'ogni voce ha la sua icona').toBe(true);
  expect(new Set(disegni).size, 'due voci dello stesso menu non hanno la stessa icona').toBe(disegni.length);
  await popup.screenshot({ path: resolve(SHOTS, 'icone-ridisegnate-impostazioni.png') });
});
