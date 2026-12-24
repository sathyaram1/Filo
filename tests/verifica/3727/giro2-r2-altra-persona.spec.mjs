// #3727, giro 2 — un sito che non dice nell'indirizzo con chi si parla, con un titolo del sito o la lista delle
// conversazioni sopra il nome: il testo per Anna non compare nella conversazione di Marco.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, ricarica, scrive, testo } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const BOX = EDITOR('id="box" role="textbox" aria-label="Scrivi un messaggio"');
const NOMI = ['Anna Bianchi', 'Marco Rossi', 'Ufficio tecnico'];
const ULTIMI = ['Porta il vino e magari anche il dolce, grazie', 'Lo mando domani mattina con la documentazione', 'La riunione è spostata a giovedì pomeriggio alle tre'];
const TITOLO = '<div><b>Messaggi</b></div>';
const LISTA = (con) => `<div style="width:220px">${NOMI.map((n, i) => `<div><b>${n}</b>${con ? `<p>${ULTIMI[i]}</p>` : ''}</div>`).join('')}</div>`;
const M = {
  'Anna Bianchi': '<p>Stasera vieni a cena da noi?</p><p>Porta il vino</p>',
  'Marco Rossi': '<p>Il preventivo della caldaia è pronto</p><p>Lo mando domani</p>',
};
const pagina = (cima, lista) => `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px;font-family:sans-serif">${cima}<div style="display:flex">${lista}<div id="conv"></div></div>
<script>const M = ${JSON.stringify(M)}; const c = localStorage.getItem('c') || 'Anna Bianchi';
document.getElementById('conv').innerHTML = '<h2 id="chi">' + c + '</h2><div>' + M[c] + '</div><div>' + ${JSON.stringify(BOX)} + '</div>';</script></body></html>`;

for (const [nome, cima, lista] of [
  ['il titolo «Messaggi» in cima', TITOLO, ''],
  ['il titolo «Messaggi» e la lista dei nomi', TITOLO, LISTA(false)],
  ['la lista coi nomi e l\'ultimo messaggio di ognuno', '', LISTA(true)],
]) {
  test(`r2 con ${nome}, il testo per Anna non compare a Marco, e da Anna torna`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina(cima, lista));
    await scrive(page, app, 'un bacio amore mio');
    await page.evaluate(() => localStorage.setItem('c', 'Marco Rossi'));
    await ricarica(page);
    await expect(page.locator('#chi')).toHaveText('Marco Rossi');
    await page.waitForTimeout(5000);
    const aMarco = await testo(page);
    await page.evaluate(() => localStorage.setItem('c', 'Anna Bianchi'));
    await ricarica(page);
    await page.waitForTimeout(5000);
    expect({ aMarco, adAnna: await testo(page) }).toEqual({ aMarco: '', adAnna: 'un bacio amore mio' });
  });
}
