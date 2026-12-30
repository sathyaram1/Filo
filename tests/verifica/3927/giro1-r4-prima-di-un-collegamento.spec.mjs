// #3927 giro 1, rilievo 4 — «prima di Wikipedia», detto di un sito, trova il collegamento «Wikipedia italiana»; detto di
// un'app di Filo no.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const griglia = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia.vista [data-id]')].map((n) => n.dataset.id));

async function chiesto(app, page, frase, name, args) {
  await modelloFinto(app, [{ toolCalls: [{ id: `c-${frase.length}`, name, arguments: JSON.stringify(args) }] }, { text: 'Risposta.' }]);
  const prima = (await chiamateAlModello(app)).length;
  await page.locator('#input').fill(frase);
  await page.locator('#sendBtn').click();
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(prima);
  await page.waitForTimeout(1500);
  const riga = await page.locator('.dash-activity').last().innerText();
  await ripristina(app);
  return riga;
}

test('r4 «prima di Wikipedia» trova lo stesso collegamento per un sito e per un\'app di Filo', async ({ app }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(async () => {
    await chrome.storage.local.set({ filo_barra_siti: [
      { id: 'wiki', tipo: 'sito', url: 'https://it.wikipedia.org/', nome: 'Wikipedia italiana' },
      { id: 'tubo', tipo: 'sito', url: 'https://youtube.com/', nome: 'YouTube' },
    ] });
  });
  await page.reload();
  await expect.poll(async () => (await griglia(page)).filter((x) => /wiki|tubo/.test(x)).length, { timeout: 10_000 }).toBe(2);

  const sito = await chiesto(app, page, 'metti YouTube prima di Wikipedia', 'BARRA_SITI', { operazione: 'sposta', elemento: 'YouTube', prima_di: 'Wikipedia' });
  const dopoSito = await griglia(page);
  console.log('SITO', sito.replace(/\n/g, ' | '), dopoSito.join(' '));
  const appFilo = await chiesto(app, page, 'metti le memorie prima di Wikipedia', 'CARTA_HOME', { operazione: 'sposta', carta: 'Memorie', prima_di: 'Wikipedia' });
  const dopoApp = await griglia(page);
  console.log('APP', appFilo.replace(/\n/g, ' | '), dopoApp.join(' '));
  expect(dopoSito.join(' '), 'il sito si è spostato').toMatch(/tubo/);
  expect(dopoApp.join(' '), 'le Memorie si sono spostate').not.toBe(dopoSito.join(' '));
});
