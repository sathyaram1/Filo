// #871 porta le icone che stavano in alto a destra nella home nella barra laterale; Impostazioni e Profilo sono
// app della griglia come le altre (#2372, #2781). Gli assert verificano il SUCCESSO: le voci stanno nella barra o nel suo
// «+», e il profilo mostra l'avatar.

import { test, expect } from './fixtures/electron.mjs';
import { barraPage, elencoDellaBarra, mettiNellaBarra } from './helpers/barra.mjs';
import { homeIntera, grigliaDiPrima, TASTO } from './helpers/tastiHome.mjs';

test('Nella home Impostazioni e Profilo sono app della griglia; le altre voci stanno nella barra laterale', async ({ app, openTab }) => {
  await homeIntera(app);
  await grigliaDiPrima(app);
  const page = await openTab('filo://newtab/');
  await expect(page.locator('.dash-altro-griglia.vista .dash-altro-app[data-id="impostazioni"]')).toBeVisible({ timeout: 8_000 });
  await expect(page.locator('.dash-altro-griglia.vista .dash-altro-app[data-id="profilo"]')).toBeVisible();
  expect(await page.$$eval(`${TASTO('impostazioni')} svg, ${TASTO('profilo')} svg`, (els) => els.length)).toBe(2);
  const barra = await elencoDellaBarra(app);
  // Il Red Team in pausa (#896) non c'è per chi non è owner (lo prova redteam-pausa.spec.mjs). L'ora è scritta, non disegnata.
  const senzaDisegno = (sel) => barra.$$eval(sel, (els) => els.filter((e) => !e.querySelector('svg')).map((e) => e.dataset.id));
  expect(await senzaDisegno('#nav .ico')).toEqual(['ora']);
  expect(await senzaDisegno('#elenco .cosa')).toEqual([]);
});

test('La barra in alto di Filo è sparita (chrome compatto, barra indirizzi nascosta)', async ({ shell, openTab }) => {
  // Apri la home così la shell renderizza e applica lo stato chrome.
  await openTab('filo://newtab/');
  await expect
    .poll(() => shell.evaluate(() => document.documentElement.dataset.chromeCompact), { timeout: 5_000 })
    .toBe('1');
  // La barra indirizzi (.addr) non è visibile.
  const addrDisplay = await shell.evaluate(() => {
    const el = document.querySelector('.addr');
    return el ? getComputedStyle(el).display : 'missing';
  });
  expect(addrDisplay).toBe('none');
  // La shell si riduce alla sola fila di tab (40px).
  const shellH = await shell.evaluate(() => {
    const el = document.querySelector('header.shell');
    return el ? Math.round(el.getBoundingClientRect().height) : -1;
  });
  expect(shellH).toBe(40);
});

test("L'icona profilo della barra mostra l'avatar quando loggato", async ({ app }) => {
  await mettiNellaBarra(app, ['profilo']);
  const barra = await barraPage(app);
  const account = barra.locator('#nav .ico[data-id="profilo"]');
  await expect(account.locator('img.avatar')).toHaveCount(0);
  await expect(account).toHaveAttribute('aria-label', 'Accedi');

  // Il login arriva alla shell come dopo il sign-in; la shell lo passa alla barra. La foto è la copia che il main
  // tiene nella cartella dati (#1273): un indirizzo di Google la barra non lo carica.
  const accedi = (pic) => app.evaluate(({ BrowserWindow }, p) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.webContents.send('filo:broadcast', {
      type: 'auth_changed', signedIn: true,
      profile: { name: 'Mario Rossi', email: 'mario@example.it', picture: p },
    });
  }, pic);
  await accedi('https://lh3.googleusercontent.com/a/foto-di-prova');
  await expect(account).toHaveAttribute('aria-label', 'Mario Rossi');
  await expect(account.locator('img.avatar')).toHaveCount(0);
  const copia = await app.evaluate(() => globalThis.__filoCopieIcone.conserva(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC'));
  await accedi(copia);
  await expect(account.locator('img.avatar')).toHaveAttribute('src', copia);
  await expect.poll(() => account.locator('img.avatar').evaluate((i) => i.naturalWidth)).toBe(1);

  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.webContents.send('filo:broadcast', { type: 'auth_changed', signedIn: false, profile: null });
  });
  await expect(account).toHaveAttribute('aria-label', 'Accedi');
  await expect(account.locator('img.avatar')).toHaveCount(0);
});

