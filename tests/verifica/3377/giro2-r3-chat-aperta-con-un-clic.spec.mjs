// #3377 giro 2 — la casella sola di una chat, disegnata dopo un clic che non c'entra con una risposta (la conversazione
// scelta dall'elenco, l'avviso dei cookie accettato mentre la pagina si carica): con un messaggio nuovo il testo su main
// tornava.
import { test, expect } from '../../fixtures/electron.mjs';

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});

test('r3 chat aperta dall\'elenco: con un messaggio nuovo il testo torna alla ricarica', async ({ app, openTab, testServer }) => {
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
  await page.evaluate(() => { localStorage.nuovo = '1'; });
  await page.reload();
  await expect.poll(() => page.locator('textarea').inputValue(), { timeout: 6000 }).toBe('Il pacco è arrivato rotto');
});

test('r3 un clic prima che la pagina abbia disegnato la chat: con un messaggio nuovo il testo torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px;font-family:sans-serif">
    <button id="cookie">Accetta</button><div id="chat"></div><script>
    setTimeout(() => { document.getElementById('chat').innerHTML = '<p>' + (localStorage.nuovo || 'Buonasera, come posso aiutarla con il suo ordine di ieri?') + '</p>'
      + '<textarea name="messaggio" placeholder="Scrivi un messaggio" style="width:420px;height:60px"></textarea>'; }, 2500);
    </script></body>`);
  await page.locator('#cookie').click();
  await expect(page.locator('textarea'), 'il clic deve venire prima della casella').toHaveCount(0);
  await page.locator('textarea').click();
  await page.keyboard.type('Il pacco è arrivato rotto');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => { localStorage.nuovo = 'È ancora lì? Fra cinque minuti questa conversazione si chiude'; });
  await page.reload();
  await expect.poll(() => page.locator('textarea').inputValue(), { timeout: 8000 }).toBe('Il pacco è arrivato rotto');
});
