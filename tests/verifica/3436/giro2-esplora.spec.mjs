// #3436 giro 2 — il foglio bianco dell'Editor attorno ai casi della correzione.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { apriAiuto } from '../../helpers/strumentiEditor.mjs';

const CHIAVE = 'filo.editor.collection';
const EDITOR = 'filo://editor/editor.html';
const SHOTS = 'tests/.shots/3436';
const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const files = (app) => app.evaluate(async (_e, k) => ((await globalThis.chrome.storage.local.get(k))[k]?.files || []).map((f) => ({ id: f.id, t: f.meta?.title, c: JSON.stringify(f.content) })), CHIAVE);
const semina = (app, fs) => app.evaluate(async (_e, { k, fs }) => { await globalThis.chrome.storage.local.set({ [k]: { version: 2, activeId: fs[0]?.id || null, files: fs } }); }, { k: CHIAVE, fs });
const apri = async (openTab) => { const p = await openTab(EDITOR); await p.waitForSelector('#doc'); await p.waitForTimeout(1200); return p; };
const recenti = (page) => page.evaluate(async () => (await chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.EDITOR_RECENTI })).file.map((f) => f.titolo));
const doc = (id, t) => ({ id, meta: { title: id, modified: new Date().toISOString() }, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] }, comments: [], modules: [] });

async function home(app) {
  const fine = Date.now() + 15000;
  while (Date.now() < fine) {
    const w = app.windows().find((x) => x.url().startsWith('filo://newtab') && !x.url().includes('incognito'));
    if (w) { await expect(w.locator('#tieni .dash-carta[data-tipo="editor"]')).toBeVisible({ timeout: 15000 }); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

test('i passi del rilievo: apro, scrivo, cancello, riapro; la carta della home dice che l\'Editor è vuoto', async ({ app, openTab }) => {
  mkdirSync(SHOTS, { recursive: true });
  const h = await home(app);
  const carta = h.locator('#tieni .dash-carta[data-tipo="editor"]');
  const page = await apri(openTab);
  expect(await files(app)).toEqual([]);
  await expect(carta).not.toContainText('Documento senza titolo');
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
  await expect(carta).not.toContainText('Documento senza titolo');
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

test('scritto e chiuso subito: il testo c\'è', async ({ app, openTab }) => {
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

test('il foglio bianco cancellato dall\'elenco: cosa resta nel cestino', async ({ app, openTab }) => {
  await semina(app, []);
  const page = await apri(openTab);
  for (let i = 0; i < 3; i++) {
    if (await page.locator('#docPop').isHidden()) await page.click('#docSwitch');
    await page.locator('.ed-doc-item').first().locator('.ed-doc-del').click();
    await page.waitForTimeout(300);
  }
  const cestino = await page.evaluate(() => JSON.parse(localStorage.getItem('filo.editor.trash') || '[]').map((e) => e.file.meta.title));
  console.log('CESTINO', JSON.stringify(cestino), 'FILES', JSON.stringify(await files(app)));
  await page.getByText('Annulla', { exact: true }).last().click();
  await page.waitForTimeout(400);
  console.log('DOPO ANNULLA', JSON.stringify(await files(app)));
  expect(cestino).toEqual([]);
});

test('foglio con la sola immagine, poi una bozza dalla home: l\'immagine resta', async ({ app, openTab }) => {
  await semina(app, []);
  const h = await home(app);
  const page = await apri(openTab);
  await page.click('#doc');
  await page.evaluate((src) => {
    const d = document.getElementById('doc');
    d.innerHTML = `<p><img src="${src}"></p>`;
    d.dispatchEvent(new Event('input', { bubbles: true }));
  }, IMG);
  await page.keyboard.press('Control+s');
  await expect.poll(async () => (await files(app)).length).toBe(1);
  expect((await files(app))[0].c).toContain('image');
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    win._filoTabs.activate(win._filoTabs.tabs.find((x) => x.url.startsWith('filo://newtab')).id);
  });
  await h.fill('#input', 'Caro condominio,');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(async () => (await files(app)).map((f) => f.c).join('\n'), { timeout: 10000 }).toContain('Caro condominio');
  await page.waitForTimeout(500);
  expect((await files(app)).map((f) => f.c).join('\n')).toContain('image');
});

test('due Editor aperti sul foglio bianco: si scrive nel primo e poi nel secondo', async ({ app, openTab }) => {
  await semina(app, []);
  const a = await apri(openTab);
  const b = await apri(openTab);
  await a.click('#doc'); await a.keyboard.type('testo del primo'); await a.waitForTimeout(2200);
  await b.click('#doc'); await b.keyboard.type('testo del secondo'); await b.waitForTimeout(2200);
  const t = (await files(app)).map((f) => f.c).join('\n');
  console.log('DUE EDITOR', t);
  expect(t).toContain('testo del secondo');
  expect(t).toContain('testo del primo');
});

test('Aiuto sul foglio bianco: apre e non crea documenti', async ({ app, openTab }) => {
  await semina(app, []);
  const page = await apri(openTab);
  await apriAiuto(app, page);
  await page.waitForTimeout(800);
  expect(await files(app)).toEqual([]);
});
