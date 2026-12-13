// Verifica #1878 (#1562.1, #1562.2) nell'app: la richiesta di un turno della chat è il prefisso esatto di quella del turno
// dopo, coi passi dell'utente (sì nel riquadro, due home alternate, tema cambiato e rimesso, chat vecchia cancellata).
// Modello finto e nessuna rete.

import { test, expect } from '../../fixtures/electron.mjs';
import { fillConfirmInput, scrollConfirmToEnd, clickConfirm, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { modello, chiamate, apriHome, scrivi, sempreInCoda } from './aiuti.mjs';

const TERMINALE = { id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"modalita_terminale","valore":true}' };
async function siNelRiquadro(page) {
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
}

test('#1562.1 il sì nel riquadro dato dopo la risposta, poi undici scambi: nessuna richiesta riscrive quella prima', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await modello(app, [{ text: '', toolCalls: [TERMINALE] }, { text: '' }]);
  const home = await apriHome(openTab);
  await home.locator('#input').fill('accendi il terminale');
  await home.locator('#sendBtn').click();
  await siNelRiquadro(home);
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  for (let i = 1; i <= 11; i++) await scrivi(app, home, `ok ${i}`);
  const ch = await chiamate(app);
  expect(ch).toHaveLength(13);
  // La ripresa dopo il sì (chiamata 2) non ha una domanda dell'utente: i turni dell'utente sono la 1 e dalla 3 in poi.
  sempreInCoda([ch[0], ...ch.slice(2)]);
  expect(JSON.stringify(ch.at(-1)), 'il modello sa del sì').toMatch(/CONFERMAT|fatta/i);
});

test('#1562.1 due home che si alternano, il sì dato in una: nessun passaggio riscrive la richiesta', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await modello(app, [{ text: '', toolCalls: [TERMINALE] }, { text: '' }]);
  const a = await apriHome(openTab);
  const b = await apriHome(openTab);
  await a.bringToFront();
  await a.locator('#input').fill('accendi il terminale');
  await a.locator('#sendBtn').click();
  await siNelRiquadro(a);
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  for (let i = 1; i <= 6; i++) await scrivi(app, i % 2 ? b : a, `messaggio ${i}`);
  const ch = await chiamate(app);
  expect(ch).toHaveLength(8);
  sempreInCoda([ch[0], ...ch.slice(2)]);
});

test('#1562.2 tema cambiato, rimesso com\'era entro due minuti, chat vecchia cancellata: il secondo messaggio non cambia', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await modello(app, []);
  await app.evaluate(async () => {
    await globalThis.SN_FILO_CHATS.append('vecchia-1878', { role: 'user', text: 'chat della settimana scorsa', ts: new Date(Date.now() - 5 * 86400000).toISOString() });
    await globalThis.SN_FILO_CHATS.append('vecchia-1878', { role: 'filo', text: 'ok', ts: new Date(Date.now() - 5 * 86400000 + 60000).toISOString() });
  });
  const home = await apriHome(openTab);
  await scrivi(app, home, 'ciao');

  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#theme')).toHaveValue('light');
  await pref.locator('#theme').selectOption('dark');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme)).toBe('dark');
  await scrivi(app, home, 'ti piace?');
  const due = (await chiamate(app))[1];
  expect(JSON.stringify(due.at(-1)), 'il cambio entra davanti al secondo messaggio').toMatch(/tema: chiaro → scuro/);

  await pref.bringToFront();
  await pref.locator('#theme').selectOption('light');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme)).toBe('light');
  await pref.close();
  await scrivi(app, home, 'no, meglio chiaro');

  await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_CHAT_DELETE, id: 'vecchia-1878' }, { url: 'filo://history/history.html' }));
  await expect.poll(() => app.evaluate(async () => !!(await globalThis.SN_FILO_CHATS.get('vecchia-1878')))).toBe(false);
  await scrivi(app, home, 'e adesso?');

  const ch = await chiamate(app);
  expect(ch).toHaveLength(4);
  sempreInCoda(ch);
  const secondo = (r) => JSON.stringify(r.find((m) => m.role === 'user' && JSON.stringify(m.content).includes('ti piace?')));
  expect(secondo(ch[3])).toBe(secondo(ch[1]));
});
