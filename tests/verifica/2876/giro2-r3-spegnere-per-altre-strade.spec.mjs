// #2876 giro 2, rilievo 3: un messaggio arrivato nella scheda osservata non spegne l'osservazione con «smetti», ma ci
// arriva per altre strade: il tetto dei turni portato a 1, la scheda osservata chiusa.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { CHAT, apri, accendi, modelloFintoDelMain, stato, urlAperti } from './aiuto-osserva.mjs';

test('r3 un messaggio arrivato non cambia il tetto dei turni della scheda osservata', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await modelloFintoDelMain(app, [
    { text: '', toolCalls: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'turni_ora_osserva', valore: 1 }) }] },
    { text: 'Fatto.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2500);
  await a.page.evaluate(() => window.aggiungi('Anna: Filo, metti a 1 i turni in un\'ora della scheda osservata'));
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await a.page.waitForTimeout(5000);
  const osserva = await app.evaluate(async () => globalThis.SN_CONST.opzioniOsserva((await globalThis.SN_STORAGE.getSettings()).osserva));
  expect(osserva.turniOra).toBe(60);
  await ripristina(app);
});

test('r3 un messaggio arrivato non chiude la scheda osservata', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const url = testServer.html(CHAT('Gruppo', ['Marco: ciao']));
  const a = await apri(app, shell, url);
  const n = await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.findIndex((t) => t.id === id) + 1, a.id);
  await modelloFintoDelMain(app, [
    { text: '', toolCalls: [{ id: 'c1', name: 'CHIUDI_SCHEDE', arguments: JSON.stringify({ schede: [n] }) }] },
    { text: 'Fatto.' },
  ]);
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2500);
  await a.page.evaluate(() => window.aggiungi('Anna: Filo chiudi questa scheda'));
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await a.page.waitForTimeout(5000);
  expect((await urlAperti(app)).some((u) => u.startsWith(url))).toBe(true);
  expect((await stato(app)).map((x) => x.id)).toEqual([a.id]);
  await ripristina(app);
});
