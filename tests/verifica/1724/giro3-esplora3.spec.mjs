// Verifica #1724 giro 3: terza esplorazione (battitura veloce dopo la correzione, a metà testo, secondo paragrafo, emoji).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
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

const righe = (t) => String(t).replace(/ /g, ' ').replace(/\n+/g, '\n');

const CASI = [
  { nome: 'Slate', file: 'slate', avvio: 'avviaSL', campo: '#m [contenteditable="true"]', modello: () => window.slText() },
  { nome: 'Draft.js', file: 'draft', avvio: 'avviaDR', campo: '#m [contenteditable="true"]', modello: () => window.drText() },
  { nome: 'CKEditor 5', file: 'ckeditor', avvio: 'avviaCK', campo: '.ck-editor__editable', modello: () => window.ckText() },
  { nome: 'Quill', file: 'quill', avvio: 'avviaQL', campo: '#m .ql-editor', modello: () => window.qlText() },
];

for (const c of CASI) {
  test(`${c.nome}: si continua a scrivere senza pause dopo la parola corretta`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => righe(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await batti(page, 'Ciao marco come va, non so perchè ok bene');
    await page.waitForTimeout(1000);
    expect(await modello()).toBe('Ciao Marco come va, non so perché ok bene');
  });

  test(`${c.nome}: una parola scritta a metà del testo si corregge e il cursore resta dopo`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => righe(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await page.keyboard.type('Oggi come va');
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowLeft');
    await batti(page, 'marco ');
    await page.keyboard.type('x');
    await expect.poll(modello).toBe('Oggi Marco xcome va');
  });

  test(`${c.nome}: nel secondo paragrafo la correzione cade sulla parola giusta`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => righe(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await page.keyboard.type('Ciao,');
    await page.keyboard.press('Enter');
    await page.keyboard.type('come va');
    await page.keyboard.press('Enter');
    await batti(page, 'non so perchè ');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Ciao,\ncome va\nnon so perché ok');
  });

  test(`${c.nome}: dopo un'emoji la correzione cade sulla parola giusta`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const modello = async () => righe(await page.evaluate(c.modello));
    await page.locator(c.campo).click();
    await page.keyboard.type('Ciao ');
    await page.keyboard.insertText('😀👍');
    await batti(page, ' non so perchè ');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Ciao 😀👍 non so perché ok');
  });
}
