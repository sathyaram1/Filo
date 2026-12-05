// Verifica #1724 giro 3: seconda esplorazione (pause umane, a capo con selezione, testo del sito, annulla dopo Invio).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const EDITORI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'editori');
const pagina = (nome, avvio) => `<!doctype html><meta charset="utf-8">
<body style="padding:20px;font:22px sans-serif" lang="it"><div style="width:700px"><div id="m"></div></div>
<script>${fs.readFileSync(path.join(EDITORI, `${nome}.js`), 'utf8')}</script><script>${avvio}(document.getElementById('m'));</script></body>`;

async function apri(app, openTab, testServer, html) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: true },
    });
  });
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}

const sp = (t) => String(t).replace(/ /g, ' ');
const righe = (t) => sp(t).replace(/\n+/g, '\n');
const CE = (dentro = '') => `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it"><div id="ce" contenteditable="true" style="width:700px;min-height:120px;border:1px solid #999">${dentro}</div></body>`;

test('Quill con pause da persona: il secondo annulla toglie solo «ok»', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('quill', 'avviaQL'));
  const modello = async () => sp(await page.evaluate(() => window.qlText()));
  await page.locator('#m .ql-editor').click();
  await batti(page, 'Ciao marco come va, non so perchè ');
  await expect.poll(modello).toContain('perché ');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+z');
  await expect.poll(modello).toContain('perchè ');
  await page.waitForTimeout(1500);
  await page.keyboard.type('ok');
  await expect.poll(modello).toContain('perchè ok');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+z');
  await expect.poll(modello).not.toContain('ok');
  await page.waitForTimeout(800);
  expect(await modello()).toBe('Ciao Marco come va, non so perchè ');
});

test('CKEditor senza correzione: Maiusc+Invio nella prova va a capo?', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('ckeditor', 'avviaCK'));
  await page.locator('.ck-editor__editable').click();
  await page.keyboard.type('Non so bene');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('ok');
  await page.waitForTimeout(500);
  const t = righe(await page.evaluate(() => window.ckText()));
  test.info().annotations.push({ type: 'ck', description: JSON.stringify(t) });
  expect(t).toBe('Non so bene\nok');
});

test('Lexical: la frase si corregge e il secondo annulla toglie solo «ok»', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('lexical', 'avviaLX'));
  const modello = async () => sp(await page.evaluate(() => window.lxText()));
  await page.locator('#m').click();
  await batti(page, 'Ciao marco come va, non so perchè ');
  await expect.poll(modello).toBe('Ciao Marco come va, non so perché ');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+z');
  await expect.poll(modello).toContain('perchè ');
  await page.waitForTimeout(1500);
  await page.keyboard.type('ok');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+z');
  await expect.poll(modello).not.toContain('ok');
  await page.waitForTimeout(800);
  expect(await modello()).toContain('perchè');
});

test('Lexical: Invio chiude l\'ultima parola', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('lexical', 'avviaLX'));
  await page.locator('#m').click();
  await batti(page, 'Ho visto marco.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ok');
  await expect.poll(async () => righe(await page.evaluate(() => window.lxText()))).toBe('Ho visto Marco.\nok');
});

test('campo modificabile: Invio corregge col lampo, e Ctrl+Z riporta la parola scritta', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, CE());
  const testo = async () => righe(await page.evaluate(() => document.getElementById('ce').innerText)).replace(/\n$/, '');
  await page.locator('#ce').click();
  await batti(page, 'Non so perchè');
  await page.keyboard.press('Enter');
  await expect.poll(testo).toBe('Non so perché');
  await expect(segniDi(page, '.sn-spell-lampo').first()).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect.poll(testo).toContain('perchè');
});

test('Slate: Invio corregge, e Ctrl+Z riporta la parola scritta', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('slate', 'avviaSL'));
  const testo = async () => righe(await page.evaluate(() => window.slText()));
  await page.locator('#m [contenteditable="true"]').click();
  await batti(page, 'Non so perchè');
  await page.keyboard.press('Enter');
  await expect.poll(testo).toContain('perché');
  await expect(segniDi(page, '.sn-spell-lampo').first()).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect.poll(testo).toContain('perchè');
});

test('campo modificabile: Invio con un pezzo di parola selezionato fa quello che fa senza Filo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, CE());
  const testo = async () => righe(await page.evaluate(() => document.getElementById('ce').innerText)).replace(/\n$/, '');
  await page.locator('#ce').click();
  await batti(page, 'Ciao perchè');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ok');
  await page.waitForTimeout(600);
  expect(await testo()).toBe('Ciao per\nok');
});

test('Slate: Invio con un pezzo di parola selezionato fa quello che fa senza Filo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, pagina('slate', 'avviaSL'));
  const testo = async () => righe(await page.evaluate(() => window.slText()));
  await page.locator('#m [contenteditable="true"]').click();
  await batti(page, 'Ciao perchè');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ok');
  await page.waitForTimeout(600);
  expect(await testo()).toBe('Ciao per\nok');
});

test('campo modificabile: Invio dopo un testo messo dal sito non lo corregge', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, CE('Saluti, marco'));
  const testo = async () => righe(await page.evaluate(() => document.getElementById('ce').innerText)).replace(/\n$/, '');
  await page.locator('#ce').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ok');
  await page.waitForTimeout(600);
  expect(await testo()).toBe('Saluti, marco\nok');
});

test('campo modificabile: Invio a metà riga corregge la parola prima del cursore e spezza lì', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, CE());
  const testo = async () => righe(await page.evaluate(() => document.getElementById('ce').innerText)).replace(/\n$/, '');
  await page.locator('#ce').click();
  await batti(page, 'Ciao come va');
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
  await batti(page, ' marco');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  expect(await testo()).toBe('Ciao Marco\n come va');
});
