// #3377 giro 2 — altre porte della stessa causa: messaggi brevi, barra di azioni sotto il messaggio, discussione dentro
// un riquadro, chat aperta con un clic.
import { test, expect } from '../../fixtures/electron.mjs';

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});
const casella = (dove, i) => dove.locator('article').nth(i).locator('textarea');

const discussione = (messaggi, azioni) => `<!doctype html><html><head><title>Discussione</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif">
  <h1>Foto della gita in montagna di domenica scorsa</h1>
  ${messaggi.map(([chi, cosa]) => `<article style="margin-bottom:10px"><p><b>${chi}</b> · 3 ore fa</p><p>${cosa}</p><div class="azioni">${azioni}</div></article>`).join('')}
  <script>
    for (const b of document.querySelectorAll('.rispondi')) b.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll('.box').forEach((x) => x.remove());
      const box = document.createElement('div'); box.className = 'box';
      box.innerHTML = '<textarea name="risposta" style="width:420px;height:60px"></textarea>';
      b.closest('.azioni').after(box); box.firstChild.focus();
    });
  </script>
</body></html>`;
const PULSANTE = '<button class="rispondi">Rispondi</button>';
const BARRA = '<a href="#">Mi piace</a> · <a href="#" class="rispondi">Rispondi</a> · <a href="#">Condividi</a> · <a href="#">Segnala</a>';

const BREVI = [['Anna', 'Auguri!'], ['Bruno', 'Auguri!'], ['Carla', 'Auguri!'], ['Dario', 'Bellissima'], ['Elena', 'Auguri!']];
const MEDI = [['Anna', 'Che bella giornata'], ['Bruno', 'Peccato non esserci'], ['Carla', 'La prossima volta vengo'], ['Dario', 'Dove siete andati?']];
const LUNGHI = [['Anna', 'Ci vediamo alle otto davanti al cinema?'], ['Bruno', 'Io arrivo un po\' dopo, ho una riunione lunga'], ['Carla', 'Porto io il dolce, qualcuno è allergico alle noci?']];

for (const [nome, messaggi, azioni, da, a] of [
  ['brevi e pulsante', BREVI, PULSANTE, 2, 1],
  ['brevi e pulsante, sotto', BREVI, PULSANTE, 2, 4],
  ['brevi e barra di azioni', BREVI, BARRA, 2, 0],
  ['di tre o quattro parole e pulsante', MEDI, PULSANTE, 2, 1],
  ['di tre o quattro parole e barra di azioni', MEDI, BARRA, 2, 0],
  ['di una frase e barra di azioni', LUNGHI, BARRA, 2, 0],
]) {
  test(`messaggi ${nome}: la risposta a uno non compare sotto un altro`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, discussione(messaggi, azioni));
    await page.locator('.rispondi').nth(da).click();
    await page.keyboard.type('Grazie Carla, un bacio ai bimbi');
    await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.waitForTimeout(1000);
    await page.locator('.rispondi').nth(a).click();
    await page.waitForTimeout(1200);
    expect.soft(await casella(page, a).inputValue(), 'la casella dell\'altro resta vuota').toBe('');
    await page.locator('.rispondi').nth(da).click();
    await expect.poll(() => casella(page, da).inputValue(), { timeout: 4000 }).toBe('Grazie Carla, un bacio ai bimbi');
  });
}

test('discussione dentro un riquadro di un altro sito: la risposta a Carla non compare sotto Anna', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(discussione(LUNGHI, PULSANTE), { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body><iframe src="${dentro}" style="width:700px;height:600px"></iframe></body>`);
  const riquadro = () => page.frames().find((f) => f.url() === dentro);
  await expect.poll(() => Boolean(riquadro())).toBe(true);
  await riquadro().locator('.rispondi').nth(2).click();
  await page.waitForTimeout(1000);
  await page.keyboard.type('Nessuno, porta pure la torta!');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.reload();
  await page.waitForTimeout(2000);
  await expect.poll(() => Boolean(riquadro())).toBe(true);
  await riquadro().locator('.rispondi').nth(0).click();
  await page.waitForTimeout(2500);
  expect(await casella(riquadro(), 0).inputValue(), 'la casella di Anna resta vuota').toBe('');
  await riquadro().locator('.rispondi').nth(2).click();
  await expect.poll(() => casella(riquadro(), 2).inputValue(), { timeout: 4000 }).toBe('Nessuno, porta pure la torta!');
});

for (const nuovo of [false, true]) {
  test(`chat aperta con un clic dall'elenco, ${nuovo ? 'con' : 'senza'} un messaggio nuovo: alla ricarica il testo torna`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px;font-family:sans-serif">
      <button id="c">Assistenza ordini</button><div id="chat"></div><script>
      const apri = () => { document.getElementById('chat').innerHTML = '<p>Buonasera, come posso aiutarla con il suo ordine di ieri?</p>'
        + (localStorage.nuovo ? '<p>È ancora lì? Fra cinque minuti questa conversazione si chiude</p>' : '')
        + '<textarea name="messaggio" placeholder="Scrivi un messaggio" style="width:420px;height:60px"></textarea>'; };
      if (location.search) apri();
      document.getElementById('c').onclick = () => { history.pushState({}, '', '?chat=8812345'); apri(); };
      </script></body>`);
    await page.locator('#c').click();
    await page.locator('textarea').click();
    await page.keyboard.type('Il pacco è arrivato rotto');
    await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
    if (nuovo) await page.evaluate(() => { localStorage.nuovo = '1'; });
    await page.reload();
    await expect.poll(() => page.locator('textarea').inputValue(), { timeout: 6000 }).toBe('Il pacco è arrivato rotto');
  });
}

test('un clic prima che la pagina abbia disegnato la sua unica casella: con un messaggio nuovo il testo torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px;font-family:sans-serif">
    <button id="cookie">Accetta</button><div id="chat"></div><script>
    setTimeout(() => { document.getElementById('chat').innerHTML = '<p>' + (localStorage.nuovo || 'Buonasera, come posso aiutarla con il suo ordine di ieri?') + '</p>'
      + '<textarea name="messaggio" placeholder="Scrivi un messaggio" style="width:420px;height:60px"></textarea>'; }, 1500);
    </script></body>`);
  await page.locator('#cookie').click();
  await page.locator('textarea').click();
  await page.keyboard.type('Il pacco è arrivato rotto');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => { localStorage.nuovo = 'È ancora lì? Fra cinque minuti questa conversazione si chiude'; });
  await page.reload();
  await expect.poll(() => page.locator('textarea').inputValue(), { timeout: 8000 }).toBe('Il pacco è arrivato rotto');
});
