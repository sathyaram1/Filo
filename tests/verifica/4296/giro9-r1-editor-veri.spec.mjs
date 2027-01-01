// Gli editor veri dei siti, con un articolo già dentro: una modifica che l'editor fa da sé ferma l'aggiornamento?
// È la prova del giro 7, ancora rossa.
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

const TESTO = 'Il testo di ieri era questo.';
const EDITORI = {
  ckeditor: ['avviaCK', () => window.ckEditor.setData('<p>Il testo di ieri era questo.</p>')],
  prosemirror: ['avviaPM', () => { const v = window.pmView; v.dispatch(v.state.tr.insertText('Il testo di ieri era questo.')); }],
  quill: ['avviaQL', () => window.qlEditor.setText('Il testo di ieri era questo.\n')],
};
const cancella = async (p) => {
  for (let i = 0; i < 2; i++) await p.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
  await p.keyboard.press('Delete');
};
const grassetto = async (p) => { await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.press('ControlOrMeta+b'); };
for (const [file, [avvio, riempi]] of Object.entries(EDITORI)) {
  for (const [cosa, gesto] of [['una parola cancellata', cancella], ...(file === 'quill' ? [['un grassetto da tastiera', grassetto]] : [])]) {
    test(`r1 ${file}: ${cosa} nell'articolo che c'era ferma l'aggiornamento`, async ({ app, openTab, testServer }) => {
      const p = await testServer.openReady(openTab, html(file, avvio), { pubblico: true });
      const campo = p.locator('#m [contenteditable="true"], .ck-editor__editable').first();
      await expect(campo).toBeVisible();
      await p.evaluate(riempi);
      await expect(campo).toContainText(TESTO);
      await campo.click();
      await p.keyboard.press('ControlOrMeta+End');
      expect(await impedimento(app)).toBe(null);
      const prima = await campo.innerHTML();
      await gesto(p);
      await expect.poll(() => campo.innerHTML()).not.toBe(prima);
      await p.waitForTimeout(1500);
      expect(await impedimento(app), 'Filo si chiuderebbe adesso').toBe(`testo ${p.url()}`);
    });
  }
}

test('r1 un editor che scrive da sé le lettere: una frase aggiunta al testo che c\'era ferma l\'aggiornamento', async ({ app, openTab, testServer }) => {
  const p = await testServer.openReady(openTab, `<title>Articolo</title><div id="x" contenteditable style="width:500px;height:120px">${TESTO}</div>
    <script>let m=x.textContent;x.addEventListener('beforeinput',(e)=>{e.preventDefault();if(e.data){m+=e.data;x.textContent=m;getSelection().selectAllChildren(x);getSelection().collapseToEnd()}})</script>`);
  await p.locator('#x').click();
  await p.keyboard.type(' Una frase scritta adesso');
  await expect(p.locator('#x')).toHaveText(`${TESTO} Una frase scritta adesso`);
  await p.waitForTimeout(1500);
  expect(await impedimento(app), 'Filo si chiuderebbe adesso').toBe(`testo ${p.url()}`);
});
