// Giro 11 di #1762: la password copiata a mano o col pulsante e poi incollata non entra nella cronologia degli appunti,
// letta dove sta davvero. Con la protezione tolta la prova deve accorgersene.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';

const S = 'Gatto-Blu-47!';
const storia = (app) => app.evaluate(async () => {
  const M = process.getBuiltinModule('module');
  return JSON.stringify(await M._cache[Object.keys(M._cache).find((x) => /services[\\/]cronologiaAppunti\.js$/.test(x))].exports.leggi());
});
const dallaChiave = (app) => app.evaluate(async () => JSON.stringify(await globalThis.SN_STORAGE.getRaw(globalThis.SN_CONST.STORAGE_KEYS.CLIPBOARD_HISTORY, [])));
const leggi = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const scrivi = (app, t) => app.evaluate(({ clipboard }, x) => clipboard.writeText(x), t);

async function apri(app, openTab) {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.locator('.pw-riga', { hasText: 'banca.example' }).click();
  return page;
}
async function aMano(page) {
  const campo = page.locator('input[name="password"]');
  if (await campo.getAttribute('type') === 'password') await page.getByTitle('Mostra').click();
  await expect(campo).toHaveValue(S);
  await campo.focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+C');
}

test('r2 copiata col pulsante o da tastiera e incollata in un sito: fuori dalla cronologia, le altre copie dentro', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await apri(app, openTab);
  for (let i = 0; i < 6; i++) {
    await scrivi(app, `altra ${i}`);
    await page.waitForTimeout(1100 + i * 170);
    if (i % 2) await page.getByTitle('Copia').last().click();
    else await aMano(page);
    await expect.poll(() => leggi(app)).toBe(S);
    await page.waitForTimeout(1300);
    expect(await storia(app), `giro ${i}`).not.toContain(S);
  }
  expect(await storia(app)).toContain('altra 5');
  const sito = await testServer.openReady(openTab, '<!doctype html><title>x</title><body style="padding:40px"><input id="q" style="width:400px">');
  await sito.click('#q');
  await sito.keyboard.press('Control+V');
  await expect(sito.locator('#q')).toHaveValue(S);
  await sito.waitForTimeout(1500);
  expect(await storia(app), 'dopo Ctrl+V').not.toContain(S);
});

test('r2 senza la protezione la password finisce in cronologia, e il posto che guarda la prova dell’area resta vuoto', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const vicino = Object.keys(M._cache).find((x) => /services[\\/]cronologiaAppunti\.js$/.test(x));
    M.createRequire(vicino)('./appuntiTolti').perFilo().voceTolta = async () => {};
  });
  await aMano(page);
  await expect.poll(() => storia(app), { timeout: 5000 }).toContain(S);
  expect(await dallaChiave(app)).toBe('[]');
});
