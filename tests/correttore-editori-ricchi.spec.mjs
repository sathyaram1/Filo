// #1724 (#1447.2, #1447.4, #1447.5) — la correzione automatica negli editor di testo ricco veri, che tengono un loro
// modello del testo: Slate (Discord), Draft.js (X), CKEditor 5 e Quill (Slack) correggono nel modello, col lampo, e
// l'annulla la riporta; Invio e Maiusc+Invio chiudono l'ultima parola come lo spazio, nel campo semplice e in ProseMirror.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDelMenu } from './helpers/menuContestuale.mjs';
import { segniDi } from './helpers/segniDelCorrettore.mjs';
import { batti } from './helpers/tastiera.mjs';

const EDITORI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'editori');
const pagina = (nome, avvio, { contenitore = 'div id="m"', dopo = '' } = {}) => `<!doctype html><meta charset="utf-8">
<body style="padding:20px;font:22px sans-serif" lang="it"><div style="width:700px"><${contenitore}></div></div>
<script>${fs.readFileSync(path.join(EDITORI, `${nome}.js`), 'utf8')}</script><script>${avvio}(document.getElementById('m'));${dopo}</script></body>`;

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

const FRASE = 'Ciao marco come va, non so perchè ';
const CORRETTA = 'Ciao Marco come va, non so perché ';
const sp = (t) => String(t).replace(/ /g, ' ');

// Ogni editor: come si monta, dove si clicca, come si legge il testo del suo modello.
const CASI = [
  { nome: 'Slate', file: 'slate', avvio: 'avviaSL', campo: '#m [contenteditable="true"]', modello: () => window.slText() },
  { nome: 'Draft.js', file: 'draft', avvio: 'avviaDR', campo: '#m [contenteditable="true"]', modello: () => window.drText() },
  { nome: 'CKEditor 5', file: 'ckeditor', avvio: 'avviaCK', campo: '.ck-editor__editable', modello: () => window.ckText() },
  { nome: 'Quill', file: 'quill', avvio: 'avviaQL', campo: '#m .ql-editor', modello: () => window.qlText() },
];

for (const c of CASI) {
  test(`in ${c.nome} «${FRASE}» diventa «${CORRETTA}» nel modello dell'editor, col lampo, e l'annulla la riporta`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, pagina(c.file, c.avvio));
    const campo = page.locator(c.campo);
    await expect(campo).toBeVisible();
    const modello = async () => sp(await page.evaluate(c.modello));
    await campo.click();
    await batti(page, FRASE);
    await expect.poll(modello).toBe(CORRETTA);
    await expect.poll(async () => sp(await campo.innerText()).replace(/\n$/, '')).toBe(CORRETTA.trimEnd());
    await expect(segniDi(page, '.sn-spell-lampo').first()).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect.poll(modello).toBe('Ciao Marco come va, non so perchè ');
    await page.keyboard.type('ok');
    await expect.poll(modello).toBe('Ciao Marco come va, non so perchè ok');
  });
}
