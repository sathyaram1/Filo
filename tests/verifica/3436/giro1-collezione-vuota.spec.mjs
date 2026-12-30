// #3436 — l'archivio con una collezione dell'Editor senza file: la carta della home resta vuota, un appunto di Filo è
// l'unico documento, e i documenti veri si leggono come prima.

import { test, expect } from '../../fixtures/electron.mjs';

const CHIAVE = 'filo.editor.collection';

const conEditor = (app, metodo, arg) => app.evaluate(async (_e, { metodo, arg }) => {
  const { join } = process.mainModule.require('path');
  const { app: a } = process.mainModule.require('electron');
  const EF = process.mainModule.require(join(a.getAppPath(), 'src', 'main', 'services', 'editorFiles.js'));
  return EF[metodo](arg);
}, { metodo, arg });
const archivio = (app) => app.evaluate(async (_e, k) => (await globalThis.chrome.storage.local.get(k))[k], CHIAVE);
const semina = (app, col) => app.evaluate(async (_e, { k, col }) => { await globalThis.chrome.storage.local.set({ [k]: col }); }, { k: CHIAVE, col });

test('collezione vuota: la home non elenca documenti e nessuno nasce da solo', async ({ app, openTab }) => {
  await semina(app, { version: 2, activeId: null, files: [] });
  const h = await openTab('filo://dashboard/dashboard.html');
  await h.waitForLoadState('domcontentloaded');
  const r = await h.evaluate(() => chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.EDITOR_RECENTI }));
  expect(r).toMatchObject({ ok: true, totale: 0, file: [] });
  await expect(h.locator('body')).not.toContainText('Documento senza titolo');
  expect((await archivio(app)).files).toEqual([]);
});

test('collezione vuota: un appunto di Filo è l\'unico documento dell\'archivio', async ({ app }) => {
  await semina(app, { version: 2, activeId: null, files: [] });
  const r = await conEditor(app, 'writeNote', { text: 'comprare il pane', topic: 'spesa' });
  expect(r.wrote).toBe(true);
  expect((await archivio(app)).files.map((f) => f.id)).toEqual([r.fileId]);
  const letto = await conEditor(app, 'readFile', r.fileId);
  expect(letto.text).toContain('comprare il pane');
});

test('documenti veri: restano tutti e l\'appunto si aggiunge', async ({ app }) => {
  const f = (id, t) => ({ id, meta: { title: id }, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] } });
  await semina(app, { version: 2, activeId: 'uno', files: [f('uno', 'testo uno'), f('due', 'testo due')] });
  const r = await conEditor(app, 'writeNote', { text: 'terzo', topic: 'altro', forceNew: true });
  const ids = (await archivio(app)).files.map((x) => x.id);
  expect(ids).toEqual(expect.arrayContaining(['uno', 'due', r.fileId]));
  expect(ids).toHaveLength(3);
});
