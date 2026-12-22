// #2378.2 giro 2 — un sito che trasforma un incolla lungo in un allegato: rimettendo il testo Filo non deve lasciare un
// allegato che l'utente non ha messo.
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, ricarica, testo } from './aiuti.mjs';

const pagina = `<!doctype html><html><body style="padding:24px"><div id="all"></div>
<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div>
<script>document.getElementById('box').addEventListener('paste', (e) => { const t = e.clipboardData.getData('text/plain'); if (t.length < 2000) return; e.preventDefault(); const d = document.createElement('div'); d.className = 'allegato'; d.textContent = 'Testo incollato, ' + t.length; document.getElementById('all').append(d); });</script></body></html>`;

test('r8 un messaggio lungo torna nell\'editor, senza un allegato in più', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina);
  await page.locator('#box').click();
  await page.keyboard.insertText('una frase lunga del messaggio '.repeat(100));
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await expect.poll(async () => (await testo(page)).length, { timeout: 9000 }).toBeGreaterThan(2000);
  expect(await page.locator('.allegato').count()).toBe(0);
});
