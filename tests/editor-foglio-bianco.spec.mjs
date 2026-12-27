// #3436 — il foglio che l'Editor apre da sé (primo avvio, documenti tutti cancellati) non è un documento finché è intatto:
// non finisce nell'archivio, né nella home, né accanto ai documenti veri. Appena ci si scrive è un documento come gli altri.

import { test, expect } from './fixtures/electron.mjs';

const CHIAVE = 'filo.editor.collection';
const EDITOR = 'filo://editor/editor.html';
const archivio = (app) => app.evaluate(async (_e, k) => ((await globalThis.chrome.storage.local.get(k))[k]?.files || null)?.map((f) => f.meta?.title) ?? null, CHIAVE);
const semina = (app, files) => app.evaluate(async (_e, { k, files }) => {
  await globalThis.chrome.storage.local.set({ [k]: { version: 2, activeId: files[0]?.id || null, files } });
}, { k: CHIAVE, files });
const recenti = (page) => page.evaluate(async () => (await chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.EDITOR_RECENTI })).file.map((f) => f.titolo));
const appunto = (app, text) => app.evaluate(async (_e, text) => {
  const { join } = process.mainModule.require('path');
  const { app: a } = process.mainModule.require('electron');
  const r = await process.mainModule.require(join(a.getAppPath(), 'src', 'main', 'services', 'editorFiles.js')).writeNote({ text, topic: 'spesa' });
  return r.title;
}, text);
const SENZA_NOME = 'Documento senza titolo';

// L'apertura è finita quando la fusione con l'archivio ha scritto la sua ora (`apertoAlle`), dopo quella di prima.
async function pronto(page, prima = '') {
  await page.waitForSelector('#doc');
  await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').apertoAlle || '', CHIAVE)).not.toBe(prima);
}
async function apri(openTab) {
  const page = await openTab(EDITOR);
  await pronto(page);
  return page;
}
async function riapri(page) {
  const prima = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').apertoAlle || '', CHIAVE);
  await page.reload();
  await pronto(page, prima);
}
async function scrivi(page, testo) {
  await page.click('#doc');
  await page.keyboard.type(testo);
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
}
async function nomi(page) {
  if (await page.locator('#docPop').isHidden()) await page.click('#docSwitch');
  return page.locator('.ed-doc-item-name').allTextContents();
}

test('collezione vuota: aprire l\'Editor non crea documenti; quello che ci si scrive sì, e resta', async ({ app, openTab }) => {
  await semina(app, []);
  const page = await apri(openTab);
  expect(await archivio(app)).toEqual([]);
  expect(await recenti(page)).toEqual([]);

  await scrivi(page, 'la prima riga');
  await expect.poll(() => archivio(app)).toEqual([SENZA_NOME]);
  await riapri(page);
  await expect(page.locator('#doc')).toHaveText('la prima riga');
  expect(await nomi(page)).toEqual([SENZA_NOME]);
});

test('cancellati tutti i documenti: la home non ne elenca, nemmeno dopo aver riaperto l\'Editor, e il documento di una volta non torna', async ({ app, openTab }) => {
  const page = await apri(openTab);
  // Il documento singolo di prima della collezione, che la migrazione non butta: svuotata la collezione non deve tornare.
  await page.evaluate(() => localStorage.setItem('filo.editor.doc', JSON.stringify({
    meta: { title: 'Vecchio' }, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'testo antico' }] }] },
  })));
  await scrivi(page, 'da cancellare');
  await nomi(page);
  await page.locator('.ed-doc-item').first().locator('.ed-doc-del').click();
  await expect(page.locator('#doc')).toHaveText('');
  await expect.poll(() => archivio(app)).toEqual([]);

  await riapri(page);
  await expect(page.locator('#doc')).toHaveText('');
  expect(await recenti(page)).toEqual([]);
});

test('un appunto di Filo prima di aprire l\'Editor: si apre su di lui, ed è l\'unico', async ({ app, openTab }) => {
  await semina(app, []);
  const titolo = await appunto(app, 'comprare il pane');
  const page = await apri(openTab);
  await expect(page.locator('#doc')).toContainText('comprare il pane');
  expect(await nomi(page)).toEqual([titolo]);
  expect(await archivio(app)).toEqual([titolo]);
});

test('un appunto di Filo mentre il foglio bianco è aperto: il foglio resta davanti, l\'archivio ha solo l\'appunto, e lasciato intatto se ne va', async ({ app, openTab }) => {
  await semina(app, []);
  const page = await apri(openTab);
  const titolo = await appunto(app, 'comprare il latte');
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) t.view.webContents.send('filo:broadcast', { type: 'filo_live_updated' });
  });
  await expect.poll(() => nomi(page)).toContain(titolo);
  await expect(page.locator('#doc')).toHaveText('');
  expect(await archivio(app)).toEqual([titolo]);

  await page.locator('.ed-doc-item', { hasText: titolo }).click();
  await expect(page.locator('#doc')).toContainText('comprare il latte');
  expect(await nomi(page)).toEqual([titolo]);
});

test('«Nuovo documento» e un foglio rinominato sono documenti: li ha voluti l\'utente', async ({ app, openTab }) => {
  await semina(app, []);
  const page = await apri(openTab);
  await nomi(page);
  await page.locator('.ed-doc-item').first().locator('.ed-doc-rename').click();
  await page.locator('.ed-doc-item-input').fill('Ricette');
  await page.locator('.ed-doc-item-input').press('Enter');
  await expect.poll(() => archivio(app)).toEqual(['Ricette']);

  await nomi(page);
  await page.click('#docNew');
  await expect.poll(() => archivio(app)).toEqual(['Ricette', SENZA_NOME]);
  await riapri(page);
  expect(await nomi(page)).toEqual(['Ricette', SENZA_NOME]);
});
