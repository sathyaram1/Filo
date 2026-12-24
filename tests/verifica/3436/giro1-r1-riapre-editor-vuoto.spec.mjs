// #3436 — i passi della segnalazione: collezione vuota (o svuotata dall'utente), poi si apre l'Editor. Il foglio su cui
// scrivere può esserci, ma finché è intatto non è un documento: non finisce nell'archivio, né nella home, né accanto ai veri.

import { test, expect } from '../../fixtures/electron.mjs';

const CHIAVE = 'filo.editor.collection';
const EDITOR = 'filo://editor/editor.html';
const titoli = (app) => app.evaluate(async (_e, k) => ((await globalThis.chrome.storage.local.get(k))[k]?.files || []).map((f) => f.meta?.title), CHIAVE);
const vuota = (app) => app.evaluate(async (_e, k) => { await globalThis.chrome.storage.local.set({ [k]: { version: 2, activeId: null, files: [] } }); }, CHIAVE);
const recenti = (page) => page.evaluate(async () => (await chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.EDITOR_RECENTI })).file.map((f) => f.titolo));

async function apriEditor(openTab) {
  const page = await openTab(EDITOR);
  await page.waitForSelector('#doc');
  // Il tempo della fusione con l'archivio, che parte da sola all'apertura.
  await page.waitForTimeout(1500);
  return page;
}

test('r1 collezione vuota nell\'archivio, si apre l\'Editor: nessun documento nasce da solo', async ({ app, openTab }) => {
  await vuota(app);
  const page = await apriEditor(openTab);
  expect(await titoli(app)).toEqual([]);
  expect(await recenti(page)).toEqual([]);
});

test('r1 cancellati tutti i documenti dall\'Editor: la home dice «nessun documento», anche dopo averlo riaperto', async ({ app, openTab }) => {
  const page = await apriEditor(openTab);
  await page.click('#doc');
  await page.keyboard.type('da cancellare');
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.click('#docSwitch');
  await page.locator('.ed-doc-item').first().locator('.ed-doc-del').click();
  await expect(page.locator('#doc')).not.toContainText('da cancellare');
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('#doc');
  await page.waitForTimeout(1500);
  expect(await recenti(page)).toEqual([]);
});

test('r1 collezione vuota, Filo scrive un appunto, si apre l\'Editor: c\'è solo l\'appunto', async ({ app, openTab }) => {
  await vuota(app);
  const titolo = await app.evaluate(async () => {
    const { join } = process.mainModule.require('path');
    const { app: a } = process.mainModule.require('electron');
    const r = await process.mainModule.require(join(a.getAppPath(), 'src', 'main', 'services', 'editorFiles.js')).writeNote({ text: 'pane', topic: 'spesa' });
    return r.title;
  });
  const page = await apriEditor(openTab);
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item-name')).toHaveText([titolo]);
  expect(await titoli(app)).toEqual([titolo]);
});
