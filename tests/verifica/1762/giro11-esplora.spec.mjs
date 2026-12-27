// Giro 11 di #1762, esplorazione dopo il riallineamento: la password copiata e la cronologia degli appunti di main,
// le pagine che dicono cosa resta sul computer, le novità.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';

const S = 'Gatto-Blu-47!';
const storia = (app) => app.evaluate(async () => {
  const M = process.getBuiltinModule('module');
  return JSON.stringify(await M._cache[Object.keys(M._cache).find((x) => /services[\\/]cronologiaAppunti\.js$/.test(x))].exports.leggi());
});

test('copiata dalla pagina Password in tre modi e incollata in un sito: mai nella cronologia, le altre copie sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }], carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }] });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.locator('.pw-riga', { hasText: 'banca.example' }).click();
  const campo = page.locator('input[name="password"]');
  const leggi = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const scrivi = (t) => app.evaluate(({ clipboard }, x) => clipboard.writeText(x), t);

  for (let i = 0; i < 6; i++) {
    await scrivi(`altra ${i}`);
    await page.waitForTimeout(1100 + i * 170);
    if (i % 2) await page.getByTitle('Copia').last().click();
    else {
      if (await campo.getAttribute('type') === 'password') await page.getByTitle('Mostra').click();
      await expect(campo).toHaveValue(S);
      await campo.focus();
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Control+C');
    }
    await expect.poll(leggi).toBe(S);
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

test('privacy, novità e impostazioni dicono la stessa cosa', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const t = await openTab('filo://transparency/transparency.html?doc=privacy-completa');
  await t.waitForTimeout(1500);
  const testo = await t.evaluate(() => document.body.textContent);
  for (const x of ['le password, gli indirizzi e le carte che gli fai salvare', 'nell\'archivio non entra mai', 'il tuo posto letto dal server', 'cronologia']) console.log(x, testo.includes(x));
  await t.screenshot({ path: 'tests/.shots/1762-privacy.png' });
  const n = await openTab('filo://novita/novita.html');
  await n.waitForTimeout(1500);
  const righe = await n.evaluate(() => document.body.innerText);
  console.log('novità', righe.includes('Filo salva password, indirizzi e carte'), righe.includes('barra con l'));
  await n.screenshot({ path: 'tests/.shots/1762-novita.png' });
  const p = await openTab('filo://preferences/preferences.html');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: 'tests/.shots/1762-preferenze.png' });
});
