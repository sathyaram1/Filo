// #2378.2 giro 2 — un testo solo incollato in un editor che gestisce da sé l'incolla (Lexical, ProseMirror, Quill,
// Draft.js, Slate: nessun evento input) si conserva come quello battuto.
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, testo } from './aiuti.mjs';

const pagina = `<!doctype html><html><body style="padding:24px">
<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div>
<script>document.getElementById('box').addEventListener('paste', (e) => { e.preventDefault(); const p = document.createElement('p'); p.textContent = e.clipboardData.getData('text/plain'); e.currentTarget.replaceChildren(p); });</script></body></html>`;

test('r2 il testo incollato senza battere altro si conserva', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina);
  await app.evaluate(({ clipboard }) => clipboard.writeText('un paragrafo preparato altrove'));
  await page.locator('#box').click();
  await page.keyboard.press('Control+v');
  await expect.poll(() => testo(page)).toBe('un paragrafo preparato altrove');
  await expect.poll(() => quanti(app), { timeout: 6000 }).toBe(1);
});
