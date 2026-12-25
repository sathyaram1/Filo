// #1762 giro 5: una password copiata dalla pagina Password e fatta incollare da Filo in un'altra applicazione non deve
// arrivare al modello, né mentre aspetta l'OK né al turno dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { driverFinto } from '../../helpers/cuaDriverFinto.mjs';
import { clickConfirm, confirmState, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh');

const D = driverFinto(test, 'filo-verifica-1762-');
const TITOLO = 'Accesso - Gioco';
const el = (i, role, label, extra = {}) => ({ element_index: i, element_token: `tok:${i}`, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label, ...extra });

test('r1 la password copiata e poi incollata da Filo in un altro programma non arriva al modello', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const DEBOLE = 'gattonero';
  D.scena([{ id: 4242, app: 'Gioco', titolo: TITOLO }], [el(0, 'Window', TITOLO), el(1, 'Edit', 'Chiave', { value: '', focused: true })]);
  D.azzera();
  await riempi(app, { accessi: [{ origine: 'https://gioco.example', utente: 'anna', password: DEBOLE }] });

  const pw = await openTab('filo://password/password.html');
  await pw.waitForSelector('body[data-pronto="1"]');
  await pw.locator('.pw-riga', { hasText: 'gioco.example' }).click();
  await pw.getByTitle('Copia').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(DEBOLE);

  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true, applicazioni: { Gioco: 'usa' } } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase, { timeout: 20_000 }).toBe('pronto');
  await modelloFinto(app, [
    { toolCalls: [{ id: 'i1', name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: TITOLO, gesto: 'tasto', tasto: 'ctrl+v', ruolo: 'Edit', nome: 'Chiave' }) }] },
    { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }, { text: 'Fatto.' },
  ]);
  await chiedi(page, 'incolla nel gioco quello che ho copiato');
  await page.locator('.dash-bubble-actions button.dash-action-btn-primary', { hasText: 'Incollare' }).click({ timeout: 15_000 });
  await expect.poll(async () => (await confirmState(page))?.text || '', { timeout: 10_000 }).toContain('Incollare');
  const s = await confirmState(page);
  if (s.hasInput) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect.poll(() => D.atti().length, { timeout: 15_000 }).toBeGreaterThan(0);
  await chiedi(page, 'ci sei riuscito?');
  const testo = async () => (await chiamateAlModello(app)).flat().filter((m) => m.role !== 'system').map((m) => JSON.stringify(m)).join('\n');
  await expect.poll(testo, { timeout: 20_000 }).toContain('ci sei riuscito');
  expect(await testo()).not.toContain(DEBOLE);
});
