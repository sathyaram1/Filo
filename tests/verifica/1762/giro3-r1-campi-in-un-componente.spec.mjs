// #1762: un modulo di accesso dentro un componente della pagina (shadow root). Passando da un campo all'altro dello stesso
// componente il documento non riceve il `focusin`.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe, tasto, vistaProposta } from '../../helpers/cassaforte.mjs';

const S = 'Gatto-Blu-47!';
const PAGINA = `<!doctype html><title>Accedi</title><body style="padding:40px"><div id="h"></div><script>
  const r=h.attachShadow({mode:'open'});r.innerHTML='<form onsubmit="return false"><p><input id="u" name="username" style="width:300px;height:32px"></p><p><input id="p" name="password" type="password" style="width:300px;height:32px"></p></form>';</script>`;
const dentro = (page, id) => page.evaluate((i) => document.getElementById('h').shadowRoot.getElementById(i).value, id);

async function apri(app, openTab, testServer) {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  return testServer.openReady(openTab, PAGINA);
}

test('r1 cliccato il nome utente e poi la password, la proposta compare anche sotto la password', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await page.locator('#u').click();
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
  await page.locator('#p').click();
  await page.waitForTimeout(1000);
  expect((await righe(app))?.testi).toEqual(['anna']);
});

test('r1 scelto il nome utente, Invio conferma la password nel campo dopo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await page.locator('#u').click();
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
  await page.waitForTimeout(900);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect.poll(() => dentro(page, 'u')).toBe('anna');
  await expect.poll(async () => (await righe(app))?.evidenziata, { timeout: 5000 }).toBe(0);
  await tasto(app, 'Return');
  await expect.poll(() => dentro(page, 'p')).toBe(S);
});

test('r1 lo stesso scegliendo col mouse', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await page.locator('#u').click();
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
  await page.waitForTimeout(900);
  await (await vistaProposta(app)).locator('.voce').first().click();
  await expect.poll(() => dentro(page, 'u')).toBe('anna');
  await expect.poll(async () => (await righe(app))?.evidenziata, { timeout: 5000 }).toBe(0);
});
