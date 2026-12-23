// #3450, giro 1, rilievo 1 — la parola cercata a vuoto si impara (e resta imparata) anche se compare in un messaggio o nel
// titolo di una ricerca fatta altrove: è quello che chi non trova fa subito dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';
import { impara, prepara, visita, rifletti, parole, aVuoto } from './aiuto.mjs';

async function scrivi(app, casa, testo) {
  await modelloFinto(app, [{ text: 'Ci guardo.' }]);
  await casa.locator('#input').fill(testo);
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ci guardo.' }).first()).toBeVisible();
}
async function cercaETrova(casa) {
  await (await campoRicerca(casa)).fill('bollette');
  await expect(casa.locator('#cercaRisultati .dash-cerca-voce', { hasText: 'Enel Energia' })).toBeVisible();
}

test('r1 non trova «bollette» nella barra e lo chiede in chat: la riflessione lo impara lo stesso', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  const casa = await home(app);
  await aVuoto(app, 'bollette');
  await scrivi(app, casa, 'dove sono le mie bollette?');
  expect((await rifletti(app)).esito).toBe('finita');
  expect(await parole(app)).toEqual({ 'bollette = enel energia': 2 });
  await cercaETrova(casa);
});

test('r1 non trova «bollette» nella barra e lo cerca su Google: la riflessione lo impara lo stesso', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  const casa = await home(app);
  await aVuoto(app, 'bollette');
  await visita(app, 'bollette - Cerca con Google', 'https://www.google.com/search?q=bollette');
  await visita(app, 'Enel Energia, la tua fornitura');
  expect((await rifletti(app)).esito).toBe('finita');
  expect(await parole(app)).toEqual({ 'bollette = enel energia': 2 });
  await cercaETrova(casa);
});

test('r1 una parola già imparata resta buona dopo averla scritta una volta in chat', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  const casa = await home(app);
  await aVuoto(app, 'bollette');
  expect((await rifletti(app)).esito).toBe('finita');
  await cercaETrova(casa);
  await (await campoRicerca(casa)).press('Escape');
  await scrivi(app, casa, 'ricordami che le bollette scadono venerdì');
  await cercaETrova(casa);
});
