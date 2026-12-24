import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, ricarica, scrive, testo } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const doc = (d) => `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px">${d}</body></html>`;
const val = (page, id = 'box') => page.evaluate((i) => document.getElementById(i)?.value ?? null, id);

test('V1 cambio rapido: ultime parole sotto il nome giusto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<button id="anna">Anna</button><button id="ufficio">Ufficio</button><h2 id="chi"></h2><p id="msg"></p>${EDITOR('id="box" role="textbox" aria-label="Scrivi un messaggio"')}
    <script>const bozze = {}; let ora = ''; const box = document.getElementById('box');
    const M = { anna: 'Allora stasera vieni a cena da noi oppure rimandiamo a domani', ufficio: 'Buongiorno, il preventivo per la caldaia è pronto, lo mando al vostro indirizzo' };
    function apri(c) { if (ora) bozze[ora] = box.innerText.trim(); ora = c; document.getElementById('chi').textContent = c; document.getElementById('msg').textContent = M[c]; box.textContent = bozze[c] || 'gentile ufficio'; box.focus(); }
    for (const c of ['anna', 'ufficio']) document.getElementById(c).onclick = () => apri(c);
    apri(localStorage.getItem('prima') || 'anna'); if (ora === 'anna' || localStorage.getItem('prima')) box.textContent = '';</script>`));
  await scrive(page, app, 'arrivo alle otto');
  await page.keyboard.type(' con la torta');
  await page.locator('#ufficio').click();
  await page.waitForTimeout(3000);
  for (const [chi, atteso] of [['anna', 'arrivo alle otto con la torta'], ['ufficio', '']]) {
    await page.evaluate((c) => localStorage.setItem('prima', c), chi);
    await ricarica(page);
    await page.waitForTimeout(5000);
    expect(await testo(page)).toBe(atteso);
  }
});
test('V2 chat con un campo di una riga, Invio manda e il sito rifà il campo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<h2>Chat</h2><ul id="mandati"></ul><div id="v"></div><script>const v = document.getElementById('v');
    const monta = () => { v.innerHTML = '<input id="box" aria-label="Scrivi un messaggio" style="width:300px;height:30px">'; const b = document.getElementById('box'); b.onkeydown = (e) => { if (e.key !== 'Enter') return; const t = b.value; setTimeout(() => { document.getElementById('mandati').innerHTML += '<li>' + t + '</li>'; monta(); }, 300); }; }; monta();</script>`));
  await scrive(page, app, 'ci vediamo alle otto');
  await page.keyboard.press('Enter');
  await expect(page.locator('#mandati li')).toHaveText('ci vediamo alle otto');
  await page.waitForTimeout(2500);
  expect(await quanti(app)).toBe(0);
  await ricarica(page);
  await page.waitForTimeout(3000);
  expect(await val(page)).toBe('');
});
test('V3 modulo a passi: Invio nel primo campo chiude il passo, il testo resta', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<h2>Richiesta</h2><form id="f" onsubmit="return false"><div id="uno"><input id="box" name="oggetto" aria-label="Oggetto" style="width:300px;height:30px"><input id="b2" name="citta" aria-label="Città"></div></form>
    <script>document.getElementById('box').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('uno').innerHTML = '<p>Passo due</p>'; } };</script>`));
  await scrive(page, app, 'perdita dal rubinetto');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
  expect(await quanti(app)).toBe(1);
  await ricarica(page);
  await expect.poll(() => val(page), { timeout: 6000 }).toBe('perdita dal rubinetto');
});
