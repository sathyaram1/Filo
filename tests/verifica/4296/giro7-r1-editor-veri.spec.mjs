// Gli editor veri dei siti: una frase scritta e non mandata ferma l'aggiornamento da solo?
import fs from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const html = (file, avvio) => `<!doctype html><meta charset="utf-8"><title>Articolo</title><body style="padding:20px;font:22px sans-serif"><div style="width:700px"><div id="m"></div></div>
<script>${fs.readFileSync(join(ROOT, 'tests', 'fixtures', 'editori', `${file}.js`), 'utf8')}</script><script>${avvio}(document.getElementById('m'))</script></body>`;
const impedimento = (app) => app.evaluate(async ({ BrowserWindow }, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  if (!r) return null;
  const t = r.scheda && BrowserWindow.getAllWindows().flatMap((w) => w._filoTabs?.tabs || []).find((s) => s.id === r.scheda.id);
  return t ? `${r.codice} ${t.url}` : r.codice;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));

const AVVII = { slate: 'avviaSL', draft: 'avviaDR', ckeditor: 'avviaCK', quill: 'avviaQL', prosemirror: 'avviaPM', lexical: 'avviaLX' };
const batti = async (p) => { await p.keyboard.type('Una frase intera lasciata a metà', { delay: 15 }); };
const incolla = async (p, app) => {
  await app.evaluate(({ clipboard }) => clipboard.writeText('Una frase intera incollata'));
  await p.keyboard.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
};
for (const file of Object.keys(AVVII)) {
  for (const [come, gesto, atteso] of [['battuta', batti, 'lasciata'], ['incollata', incolla, 'incollata']]) {
    test(`r1 ${file}: una frase ${come} nell'editor e non mandata ferma l'aggiornamento`, async ({ app, openTab, testServer }) => {
      const p = await testServer.openReady(openTab, html(file, AVVII[file]), { pubblico: true });
      const campo = p.locator('#m [contenteditable="true"], .ck-editor__editable').first();
      await expect(campo).toBeVisible();
      expect(await impedimento(app)).toBe(null);
      await campo.click();
      await gesto(p, app);
      await expect(campo).toContainText(atteso);
      await p.waitForTimeout(1500);
      expect(await impedimento(app), 'Filo si chiuderebbe adesso').toBe(`testo ${p.url()}`);
    });
  }
}
