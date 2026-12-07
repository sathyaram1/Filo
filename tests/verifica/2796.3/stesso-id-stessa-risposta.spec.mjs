// Verifica #2796.3, giro 1: due azioni con lo stesso id nella STESSA risposta del modello. Il modello le riceve
// tutte e due; il diario deve raccontarle tutte e due.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const FRASE = 'Vuoi che spenga l\'installazione automatica degli aggiornamenti?';
const proposta = (id) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore: false }) });
const leggi = (id, cerca) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca }) });

test.afterEach(async ({ app }) => { await ripristina(app); });

async function turno(app, giri, domanda) {
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, giri);
  await chiedi(page, domanda);
  await expect(page.locator('.dash-bubble-filo').last()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 60_000 });
  return page;
}

test('due letture con lo stesso id nella stessa risposta: il diario le dice tutte e due', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await turno(app, [{ toolCalls: [leggi('l1', 'aggiornamenti'), leggi('l1', 'tema')] }, { text: 'Ecco.' }], 'come sono aggiornamenti e tema?');
  expect((await chiamateAlModello(app)).length).toBe(2);
  const diario = page.locator('.dash-activity').last();
  await expect(diario).toContainText('Leggo come è impostato: aggiornamenti');
  await expect(diario).toContainText('Leggo come è impostato: tema');
});

test('lettura e proposta con lo stesso id nella stessa risposta, a ogni giro: il primo giro ha la sua lettura', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await turno(app, [{ text: FRASE, toolCalls: [leggi('l1', 'aggiornamenti'), proposta('l1')] }], 'non aggiornarti da solo');
  expect((await chiamateAlModello(app)).length).toBe(2);
  const nodi = page.locator('.dash-activity-seg-label');
  await expect(nodi).toHaveCount(2);
  await expect(page.locator('.dash-activity').last().locator('.dash-activity-row', { hasText: 'Leggo come è impostato' })).toHaveCount(2);
  await expect(page.locator('.dash-activity', { hasText: 'Non partita' })).toHaveCount(0);
});
