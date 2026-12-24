import { test } from '../../fixtures/electron.mjs';

const CHIAVE = 'filo.editor.collection';
const archivio = (app) => app.evaluate(async (_e, k) => ((await globalThis.chrome.storage.local.get(k))[k]?.files || []).map((f) => `${f.id}:${f.meta?.title}`), CHIAVE);
const semina = (app, col) => app.evaluate(async (_e, { k, col }) => { await globalThis.chrome.storage.local.set({ [k]: col }); }, { k: CHIAVE, col });
const nota = (app, text) => app.evaluate(async (_e, text) => {
  const { join } = process.mainModule.require('path');
  const { app: a } = process.mainModule.require('electron');
  return process.mainModule.require(join(a.getAppPath(), 'src', 'main', 'services', 'editorFiles.js')).writeNote({ text, topic: 'spesa' });
}, text);
const elenco = async (page) => { await page.click('#docSwitch'); const t = await page.locator('.ed-doc-item-name').allTextContents(); await page.keyboard.press('Escape'); return t; };

test('editor aperto su archivio vuoto, poi nota, poi riaperto', async ({ app, openTab }) => {
  await semina(app, { version: 2, activeId: null, files: [] });
  let page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.waitForTimeout(1500);
  console.log('A editor su vuoto:', await elenco(page), await archivio(app));
  await page.close();
  await nota(app, 'pane');
  console.log('B dopo nota:', await archivio(app));
  page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.waitForTimeout(1500);
  console.log('C riaperto:', await elenco(page), await archivio(app));
});

test('nota prima di aprire l\'editor', async ({ app, openTab }) => {
  await semina(app, { version: 2, activeId: null, files: [] });
  await nota(app, 'pane');
  console.log('D dopo nota:', await archivio(app));
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.waitForTimeout(1500);
  console.log('E editor:', await elenco(page), await archivio(app));
});
