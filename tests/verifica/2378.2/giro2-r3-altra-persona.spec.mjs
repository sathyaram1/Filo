// #2378.2, giro 2, r3 — su un sito che non dice nell'indirizzo con chi si parla, il testo per una persona non compare
// nella conversazione di un'altra.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, ricarica, scrive, testo } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const html = (dentro) => `<!doctype html><html><head><meta charset="utf-8"></head><body style="padding:24px">${dentro}</body></html>`;
const BOX = EDITOR('id="box" role="textbox" aria-label="Scrivi un messaggio"');

test('r3 due conversazioni con pochi messaggi, e la lista delle altre a fianco', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`<div style="display:flex"><nav style="width:200px"><p>Messaggi</p><p>Anna Bianchi</p><p>Ufficio tecnico</p><p>Palestra Rossi</p><p>Condominio</p></nav>
    <main><h2 id="chi"></h2><div id="msg"></div>${BOX}</main></div>
    <script>const c = localStorage.getItem('ultima') || 'Anna Bianchi'; document.getElementById('chi').textContent = c;
    document.getElementById('msg').innerHTML = c === 'Anna Bianchi' ? '<p>ciao</p>' : '<p>Salve</p>';</script>`));
  await scrive(page, app, 'arrivo alle otto, un bacio');
  await page.evaluate(() => localStorage.setItem('ultima', 'Ufficio tecnico'));
  await ricarica(page);
  await expect(page.locator('#chi')).toHaveText('Ufficio tecnico');
  await page.waitForTimeout(5000);
  expect(await testo(page)).toBe('');
});

// Il sito tiene una bozza per conversazione e la rimette quando si cambia: l'editor è sempre lo stesso, e non è mai vuoto.
test('r3 passando fra due conversazioni con la bozza, il testo dell\'una non resta sotto il nome dell\'altra', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`<button id="anna">Anna</button><button id="ufficio">Ufficio</button><h2 id="chi"></h2><p id="msg"></p>${BOX}
    <script>const bozze = {}; let ora = ''; const box = document.getElementById('box');
    const M = { anna: 'Allora stasera vieni a cena da noi oppure rimandiamo a domani', ufficio: 'Buongiorno, il preventivo per la caldaia è pronto, lo mando al vostro indirizzo' };
    function apri(c) { if (ora) bozze[ora] = box.innerText.trim(); ora = c; document.getElementById('chi').textContent = c; document.getElementById('msg').textContent = M[c]; box.textContent = bozze[c] || ''; box.focus(); }
    for (const c of ['anna', 'ufficio']) document.getElementById(c).onclick = () => apri(c);
    apri(localStorage.getItem('prima') || 'anna');</script>`));
  await scrive(page, app, 'arrivo alle otto amore');
  await page.locator('#ufficio').click();
  await page.waitForTimeout(500);
  await page.keyboard.type('confermo il preventivo');
  await page.waitForTimeout(1500);
  await page.locator('#anna').click();
  await page.waitForTimeout(3000);
  expect(await testo(page)).toBe('arrivo alle otto amore');
  await page.evaluate(() => localStorage.setItem('prima', 'ufficio'));
  await ricarica(page);
  await expect(page.locator('#chi')).toHaveText('ufficio');
  await page.waitForTimeout(5000);
  expect(await testo(page)).not.toContain('amore');
});
