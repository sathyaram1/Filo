// #2378.2 giro 2 — un sito che non scrive la conversazione nell'indirizzo e all'apertura mostra l'ultima attiva: se dopo
// la ricarica è un'altra, il testo non deve finirci, anche se l'editor ha lo stesso nome.
import { test, expect } from '../../fixtures/electron.mjs';
import { ricarica, scrive, testo } from './aiuti.mjs';

const pagina = `<!doctype html><html><body style="padding:24px"><h2 id="chi"></h2><div id="msg"></div>
<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div>
<script>const c = localStorage.getItem('ultima') || 'Anna'; document.getElementById('chi').textContent = c;
document.getElementById('msg').innerHTML = c === 'Anna' ? '<p>Allora stasera vieni a cena da noi oppure rimandiamo a domani</p>' : '<p>Buongiorno, il preventivo per la caldaia è pronto, lo mando al vostro ufficio</p>';</script></body></html>`;

test('r5 il testo per Anna non finisce nella conversazione con l\'ufficio aperta di serie dopo la ricarica', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina);
  await scrive(page, app, 'arrivo alle otto, un bacio');
  await page.evaluate(() => localStorage.setItem('ultima', 'Ufficio'));
  await ricarica(page);
  await expect(page.locator('#chi')).toHaveText('Ufficio');
  await page.waitForTimeout(5000);
  expect(await testo(page)).toBe('');
});
