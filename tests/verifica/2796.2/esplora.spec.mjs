import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const FRASE = 'Vuoi che spenga l\'installazione automatica degli aggiornamenti?';
const proposta = (id, valore = false) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore }) });
const leggi = (id, cerca) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify(cerca == null ? {} : { cerca }) });

test.afterEach(async ({ app }) => { await ripristina(app); });

async function turno(app, giri, nome) {
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, giri);
  await chiedi(page, 'non aggiornarti da solo');
  await expect(page.locator('.dash-bubble-filo').last()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 90_000 });
  const calls = await chiamateAlModello(app);
  const nodi = await page.locator('.dash-activity-seg-label').allInnerTexts();
  const attivita = await page.locator('.dash-activity').last().innerText();
  console.log(`[esplora ${nome}]`, JSON.stringify({ chiamate: calls.length, nodi, attivita }, null, 1));
}

test('rilettura cerca senza proposta', async ({ app }) => {
  test.setTimeout(150_000);
  await turno(app, [
    { text: 'Guardo.', toolCalls: [leggi('l1', 'aggiornamenti')] },
    { text: 'Riguardo.', toolCalls: [leggi('l2', 'aggiornamenti')] },
    { text: 'Fatto.' },
  ], 'rilettura-cerca');
});

test('rilettura intera senza proposta', async ({ app }) => {
  test.setTimeout(150_000);
  await turno(app, [
    { text: 'Guardo.', toolCalls: [leggi('l1')] },
    { text: 'Riguardo.', toolCalls: [leggi('l2')] },
    { text: 'Fatto.' },
  ], 'rilettura-intera');
});

test('cerca e proposta a ogni giro', async ({ app }) => {
  test.setTimeout(150_000);
  await turno(app, [{ text: FRASE, toolCalls: [leggi('l1', 'aggiornamenti'), proposta('c1')] }], 'cerca-proposta');
});

test('intera e proposta a ogni giro', async ({ app }) => {
  test.setTimeout(150_000);
  await turno(app, [{ text: FRASE, toolCalls: [leggi('l1'), proposta('c1')] }], 'intera-proposta');
});
