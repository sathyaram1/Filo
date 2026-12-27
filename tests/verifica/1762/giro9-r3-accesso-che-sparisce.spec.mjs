// Giro 9, rilievo 3 (#1762): riuscito l'accesso, il sito chiude la finestra o toglie il riquadro in cui l'utente ha scritto:
// la domanda di salvare deve comparire lo stesso.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

const modulo = (js) => `<!doctype html><title>Accedi</title><body style="padding:20px"><form onsubmit="setTimeout(()=>{${js}},300);return false">
  <input id="u" name="username"><input id="p" type="password" name="password"><button>Entra</button></form>`;
const chiesta = (spia) => expect.poll(async () => (await spia.testi()).join('\n'), { timeout: 12000, message: 'nessuna domanda dopo l’accesso' })
  .toContain('Salvo la password di anna');

test('r3 la finestra di accesso si chiude da sola: Filo chiede di salvare', async ({ app, openTab, testServer }) => {
  await riempi(app, {});
  const spia = await spiaAvvisiDellaBarra(app);
  const fatto = testServer.html('<!doctype html><title>Fatto</title><script>setTimeout(()=>window.close(),600)</script>Accesso riuscito');
  const login = testServer.html(modulo(`location.href='${fatto}'`));
  const page = await testServer.openReady(openTab, `<!doctype html><title>Negozio</title><body style="padding:40px"><button id="b" onclick="window.open('${login}','login','popup,width=500,height=500')">Accedi</button>`);
  await page.click('#b');
  await expect.poll(() => app.windows().some((w) => w.url() === login), { timeout: 15000 }).toBe(true);
  const pop = app.windows().find((w) => w.url() === login);
  await pop.waitForSelector('#u');
  await pop.waitForTimeout(800);
  await pop.click('#u'); await pop.keyboard.type('anna');
  await pop.click('#p'); await pop.keyboard.type('Gatto-Blu-47!');
  await pop.keyboard.press('Enter');
  await expect.poll(() => pop.isClosed(), { timeout: 10000 }).toBe(true);
  await chiesta(spia);
});

test('r3 il riquadro di accesso sparisce dalla pagina: Filo chiede di salvare', async ({ app, openTab, testServer }) => {
  await riempi(app, {});
  const spia = await spiaAvvisiDellaBarra(app);
  const login = testServer.html(modulo("parent.postMessage('ok','*')"));
  const page = await testServer.openReady(openTab, `<!doctype html><title>Negozio</title><body style="padding:40px"><h1>Negozio</h1>
    <script>addEventListener('message',(e)=>{ if(e.data==='ok'){ document.querySelector('iframe').remove(); document.querySelector('h1').textContent='Ciao anna'; } });</script>
    <iframe src="${login}" width="500" height="300"></iframe>`);
  const f = page.frameLocator('iframe');
  await f.locator('#u').click(); await page.keyboard.type('anna');
  await f.locator('#p').click(); await page.keyboard.type('Gatto-Blu-47!');
  await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText('Ciao anna', { timeout: 10000 });
  await chiesta(spia);
});
