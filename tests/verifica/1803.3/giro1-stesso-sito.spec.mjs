// Verifica #1803.3 giro 1: lo stesso sito scritto in un altro modo resta un'app sola, per ogni porta e nei due versi;
// siti diversi restano diversi.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const collegamenti = (page) => page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento]`);
const salvate = (app) => app.evaluate(async () => (await chrome.storage.local.get('filo_barra_siti')).filo_barra_siti || []);

async function aggiungiSito(page, scritto) {
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Aggiungi sito…');
  await page.locator('.dash-collegamento-campo input').fill(scritto);
  await page.keyboard.press('Enter');
}
const lasciaScheda = (page, url) => page.evaluate((u) => {
  const r = document.getElementById('altro').getBoundingClientRect();
  window.SN_SCHEDA_TRASCINATA.ricevi({ fase: 'lascia', x: r.left + 24, y: r.top + 24, scheda: { id: 'v' + Math.random(), titolo: 'YouTube', url: u, icona: '' } });
}, url);
const lasciaCollegamento = (page, url) => page.evaluate((u) => {
  const dt = new DataTransfer();
  dt.setData('text/uri-list', u);
  const cella = document.querySelector('#altro .dash-altro-griglia.vista > .dash-altro-cella.vuota');
  const r = cella.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  cella.dispatchEvent(new DragEvent('dragover', o));
  cella.dispatchEvent(new DragEvent('drop', o));
}, url);

test('verso inverso: www.youtube.com dal «+», poi YouTube.com a parole, un collegamento e una scheda in http: resta una; si toglie scritto in un altro modo', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await aggiungiSito(page, 'www.youtube.com');
  await expect(collegamenti(page)).toHaveCount(1);
  const prima = (await salvate(app)).map((v) => v.url);
  expect(prima).toHaveLength(1);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a', name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'metti', elemento: 'YouTube.com', nome: 'YouTube' }) }] },
    { text: 'Risposta 0.' },
    { toolCalls: [{ id: 'b', name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'rimuovi', elemento: 'https://youtube.com' }) }] },
    { text: 'Risposta 1.' },
  ]);
  try {
    await page.locator('#input').fill('metti YouTube.com');
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta 0.' })).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('#bubbles')).toContainText('È già fra le app della home');
    await expect(collegamenti(page)).toHaveCount(1);

    await lasciaCollegamento(page, 'https://youtube.com/');
    await expect(page.locator('#dashFlash')).toContainText('è già fra le app');
    await expect(collegamenti(page)).toHaveCount(1);

    await lasciaScheda(page, 'http://youtube.com/');
    await expect(page.locator('#dashFlash')).toContainText('è già fra le app');
    await expect(collegamenti(page)).toHaveCount(1);
    expect((await salvate(app)).map((v) => v.url)).toEqual(prima);

    await page.locator('#input').fill('togli youtube');
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta 1.' })).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('#bubbles')).toContainText('Tolto dalle app della home');
    await expect(collegamenti(page)).toHaveCount(0);
  } finally { await ripristina(app); }
});

test('siti diversi restano diversi: youtube.com, m.youtube.com, wwwyoutube.com e youtube.com/feed sono quattro app', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  for (const [i, s] of ['youtube.com', 'm.youtube.com', 'wwwyoutube.com', 'youtube.com/feed'].entries()) {
    await aggiungiSito(page, s);
    await expect(collegamenti(page)).toHaveCount(i + 1);
  }
  expect(await salvate(app)).toHaveLength(4);
});
