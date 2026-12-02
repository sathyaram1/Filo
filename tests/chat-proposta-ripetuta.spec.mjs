// #2796.1 — un modello che a ogni giro ripropone la stessa impostazione in attesa dell'OK: il turno si chiude al giro
// dopo, con una proposta sola e la sua frase, invece di richiamarlo fino al budget. Modello finto; regola in giroAzioni.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { CONFIRM_HOST, clickConfirm } from './helpers/confirm.mjs';

const FRASE = 'Vuoi che spenga l\'installazione automatica degli aggiornamenti?';
const spegni = (n) => ({
  text: FRASE,
  toolCalls: [{ id: `p${n}`, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore: 'spento' }) }],
});
const automatici = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings())?.aggiornamenti?.automatici);

test.afterEach(async ({ app }) => { await ripristina(app); });

test('la stessa proposta ripetuta a ogni giro: due chiamate, un pulsante, la frase come risposta', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  const prima = await automatici(app);
  await modelloFinto(app, Array.from({ length: 60 }, (_, i) => spegni(i + 1)));
  const inizio = Date.now();
  await chiedi(page, 'non aggiornarti da solo');

  const bolla = page.locator('.dash-bubble-filo', { hasText: FRASE }).last();
  await expect(bolla).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#sendBtn')).not.toHaveClass(/stop|ferma/, { timeout: 30_000 });
  console.log(`[misura] turno con la proposta ripetuta: ${Date.now() - inizio} ms`);
  expect((await chiamateAlModello(app)).length, 'il giro che la ripete chiude il turno').toBe(2);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Mi sono fermato' })).toHaveCount(0);
  const bottoni = page.locator('.dash-bubble-filo .dash-action-btn-primary', { hasText: 'Filo vuole impostare' });
  await expect(bottoni).toHaveCount(1);
  await expect(bottoni.first()).toContainText('Installa gli aggiornamenti da solo');
  expect(await automatici(app), 'niente è cambiato prima dell\'OK').toBe(prima);

  // Il secondo giro ha saputo che la proposta aspettava già: è quello che il modello rilegge.
  const esiti = (await chiamateAlModello(app))[1].filter((m) => m.role === 'tool').map((m) => String(m.content));
  expect(esiti.join('\n')).toMatch(/in attesa|aspetta/i);

  // L'OK sull'unico pulsante spegne davvero l'impostazione.
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: 'tests/.shots/chat-proposta-ripetuta.png' });
  await clickConfirm(page, 'ok');
  await expect.poll(() => automatici(app), { timeout: 10_000 }).toBe(false);
});
