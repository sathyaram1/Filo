// #3727, giro 2 — la chat rifà la casella a ogni conversazione, senza ricaricare e senza dirlo nell'indirizzo: aperto Marco
// e cliccato nella sua casella per scrivergli, il testo per Anna non c'è.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, scrive } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const CAMPI = {
  editor: EDITOR('id="box" role="textbox" aria-label="Scrivi un messaggio"'),
  textarea: '<textarea id="box" name="msg" aria-label="Scrivi un messaggio" style="width:420px;height:60px"></textarea>',
};
const valore = (page) => page.evaluate(() => { const b = document.getElementById('box'); return (b.value ?? b.innerText).trim(); });
const M = {
  anna: '<p>Stasera vieni a cena da noi?</p><p>Porta il vino</p>',
  marco: '<p>Il preventivo della caldaia è pronto</p><p>Lo mando domani</p>',
};
const pagina = (campo, cima) => `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px;font-family:sans-serif">${cima}
<button id="anna">Anna Bianchi</button><button id="marco">Marco Rossi</button><div id="conv"></div>
<script>const M = ${JSON.stringify(M)}; const N = { anna: 'Anna Bianchi', marco: 'Marco Rossi' };
const apri = (c) => { document.getElementById('conv').innerHTML = '<h2 id="chi">' + N[c] + '</h2><div>' + M[c] + '</div><div>' + ${JSON.stringify(CAMPI[campo])} + '</div>'; };
for (const c of ['anna', 'marco']) document.getElementById(c).onclick = () => apri(c); apri('anna');</script></body></html>`;

for (const campo of ['editor', 'textarea']) {
  for (const [nome, cima] of [['senza titolo', ''], ['con il titolo «Messaggi» in cima', '<div><b>Messaggi</b></div>']]) {
    test(`r2 ${campo}, ${nome}: cliccando nella casella di Marco il testo per Anna non compare`, async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, pagina(campo, cima));
      await scrive(page, app, 'un bacio amore mio');
      await page.locator('#marco').click();
      await page.waitForTimeout(3000);
      await page.locator('#box').click();
      await page.waitForTimeout(5000);
      const aMarco = await valore(page);
      expect(aMarco).toBe('');
    });
  }
}
