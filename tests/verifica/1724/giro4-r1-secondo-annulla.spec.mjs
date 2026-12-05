// Verifica #1724 giro 4, rilievo 1: negli editor col loro annulla (Slate, CKEditor 5) il secondo annulla, dopo una
// correzione respinta e una parola scritta, rimette la correzione invece di togliere solo la parola.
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

const CASI = [
  { nome: 'Slate', file: 'slate', avvio: 'avviaSL', campo: '#m [contenteditable="true"]', modello: () => window.slText() },
  { nome: 'CKEditor 5', file: 'ckeditor', avvio: 'avviaCK', campo: '.ck-editor__editable', modello: () => window.ckText() },
];

for (const c of CASI) {
  test(`r1 in ${c.nome} il secondo annulla toglie la parola scritta dopo e non rimette la correzione respinta`, async ({ app, openTab, testServer }) => {
    await app.evaluate(async () => {
      await globalThis.SN_STORAGE.updateSettings({
        featureFlags: { spellcheck: true, spellcheckContext: false },
        correttore: { modelloErrori: false, automatica: true },
      });
    });
    const page = await testServer.openReady(openTab, pagina(c.file, c.avvio), { pubblico: true });
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
    const modello = async () => String(await page.evaluate(c.modello)).replace(/ /g, ' ');
    await page.locator(c.campo).click();
    await batti(page, 'Non so perchè ');
    await expect.poll(modello).toBe('Non so perché ');
    await page.keyboard.press('Control+z');
    await expect.poll(modello).toBe('Non so perchè ');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Non so perchè ok');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(800);
    expect(await modello()).toBe('Non so perchè ');
  });
}
