// #3436 giro 2 — il foglio bianco dell'Editor attorno ai casi della correzione.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { apriAiuto } from '../../helpers/strumentiEditor.mjs';

const CHIAVE = 'filo.editor.collection';
const EDITOR = 'filo://editor/editor.html';
const SHOTS = 'tests/.shots/3436';
const files = (app) => app.evaluate(async (_e, k) => ((await globalThis.chrome.storage.local.get(k))[k]?.files || []).map((f) => ({ id: f.id, t: f.meta?.title, c: JSON.stringify(f.content) })), CHIAVE);
const semina = (app, fs) => app.evaluate(async (_e, { k, fs }) => { await globalThis.chrome.storage.local.set({ [k]: { version: 2, activeId: fs[0]?.id || null, files: fs } }); }, { k: CHIAVE, fs });
const apri = async (openTab) => { const p = await openTab(EDITOR); await p.waitForSelector('#doc'); await p.waitForTimeout(1200); return p; };
const recenti = (page) => page.evaluate(async () => (await chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.EDITOR_RECENTI })).file.map((f) => f.titolo));
const doc = (id, t) => ({ id, meta: { title: id, modified: new Date().toISOString() }, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] }, comments: [], modules: [] });

async function home(app) {
  let h = null;
  await expect.poll(() => { h = app.windows().find((x) => x.url().startsWith('filo://newtab') && !x.url().includes('incognito')); return !!h; }, { timeout: 15000 }).toBe(true);
  await expect(h.locator('#tieni .dash-carta[data-tipo="editor"]')).toBeVisible({ timeout: 15000 });
  return h;
}

test('i passi del rilievo: apro, scrivo, cancello, riapro; la carta della home dice che l\'Editor è vuoto', async ({ app, openTab }) => {
  mkdirSync(SHOTS, { recursive: true });
  const h = await home(app);
  const carta = h.locator('#tieni .dash-carta[data-tipo="editor"]');
  const page = await apri(openTab);
  expect(await files(app)).toEqual([]);
  await expect(carta).toContainText('nessun documento');
  await page.screenshot({ path: `${SHOTS}/foglio.png` });
  await page.click('#doc');
  await page.keyboard.type('una cosa');
  await page.waitForTimeout(2200);
  await expect(carta).toContainText('Documento senza titolo');
  await page.click('#docSwitch');
  await page.locator('.ed-doc-item').first().locator('.ed-doc-del').click();
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForTimeout(1500);
  expect(await recenti(page)).toEqual([]);
  await expect(carta).toContainText('nessun documento');
  await carta.screenshot({ path: `${SHOTS}/carta.png` });
});

test('annulla dopo aver cancellato l\'ultimo: torna lui e basta, anche due volte di fila e dal cestino dopo una ricarica', async ({ app, openTab }) => {
  await semina(app, [doc('uno', 'primo testo')]);
  const page = await apri(openTab);
  for (let i = 0; i < 2; i++) {
    if (await page.locator('#docPop').isHidden()) await page.click('#docSwitch');
    await page.locator('.ed-doc-item').first().locator('.ed-doc-del').click();
    await expect(page.locator('#doc')).toHaveText('');
    await page.getByText('Annulla', { exact: true }).last().click();
    await expect(page.locator('#doc')).toHaveText('primo testo');
    expect((await files(app)).map((f) => f.t)).toEqual(['uno']);
  }
  if (await page.locator('#docPop').isHidden()) await page.click('#docSwitch');
  await page.locator('.ed-doc-item').first().locator('.ed-doc-del').click();
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForTimeout(1500);
  await page.click('#docSwitch');
  await page.click('#docTrash');
  await page.locator('.ed-tr-restore').first().click();
  await expect(page.locator('#doc')).toHaveText('primo testo');
  expect((await files(app)).map((f) => f.t)).toEqual(['uno']);
});

test('scritto e ricaricato subito: il testo c\'è', async ({ app, openTab }) => {
  await semina(app, []);
  const page = await apri(openTab);
  await page.click('#doc');
  await page.keyboard.type('al volo');
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.locator('#doc')).toHaveText('al volo');
  expect((await files(app)).length).toBe(1);
});

test('battuta partita prima della fusione: non si perde e i documenti restano', async ({ app, openTab }) => {
  await semina(app, [doc('uno', 'primo testo')]);
  const page = await openTab(EDITOR);
  await page.waitForSelector('#doc');
  await page.evaluate(() => { document.getElementById('doc').focus(); document.execCommand('insertText', false, 'presto'); });
  await page.waitForTimeout(2500);
  const t = (await files(app)).map((f) => f.c).join('\n');
  expect(t).toContain('primo testo');
  expect(t).toContain('presto');
});

test('Aiuto sul foglio bianco: si apre e non crea documenti', async ({ app, openTab }) => {
  await semina(app, []);
  const page = await apri(openTab);
  await apriAiuto(app, page);
  await page.waitForTimeout(800);
  expect(await files(app)).toEqual([]);
});
