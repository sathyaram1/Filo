// #3727 giro 1, r5 — le Novità dicono che una risposta a metà «resta dov'era» se si chiude il riquadro, e che senza sapere
// con chi si parla il testo torna solo nella sua conversazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';
import { apreEScrive, riquadro, T, valore } from './_riquadro.mjs';

test.describe.configure({ mode: 'parallel' });
for (const campo of ['editor', 'textarea']) {
  test(`r5 ${campo}: chiuso il riquadro e riaperto senza ricaricare, il commento a metà c'è`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>', `su('p', () => {});`));
    await page.locator('#fuori').click();
    await page.waitForTimeout(2500);
    expect(await quanti(app)).toBe(1);
    await page.locator('#apri').click();
    await expect.poll(() => valore(page), { timeout: 9000 }).toBe(T);
  });
}
test('r5 textarea: due conversazioni che non si distinguono dall\'indirizzo, il testo per Anna non compare all\'ufficio', async ({ app, openTab, testServer }) => {
  const c = (n, m) => `<main><h2>${n}</h2><p>${m}</p><div><textarea id="box" aria-label="Scrivi un messaggio" style="width:400px;height:60px"></textarea></div></main>`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body><div id="c"></div>
    <script>document.getElementById('c').innerHTML = (localStorage.getItem('d') ? ${JSON.stringify(c('Ufficio tecnico', 'Il preventivo è pronto'))} : ${JSON.stringify(c('Anna Bianchi', 'Vieni a cena stasera'))});</script></body></html>`);
  await scrive(page, app, 'arrivo alle otto, un bacio');
  await page.evaluate(() => localStorage.setItem('d', '1'));
  await ricarica(page);
  await page.waitForTimeout(4000);
  expect(await valore(page)).toBe('');
});
