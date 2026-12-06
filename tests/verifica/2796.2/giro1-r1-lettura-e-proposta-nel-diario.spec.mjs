// Verifica #2796.2, giro 1: il modello del feedback, che a ogni giro legge le impostazioni degli aggiornamenti e
// ripropone di spegnerli. Il turno si chiude al secondo giro, ma il diario non deve dire «Non partita» di quel giro.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const FRASE = 'Vuoi che spenga l\'installazione automatica degli aggiornamenti?';
const proposta = (id) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore: false }) });
const leggi = (id, cerca) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify(cerca == null ? {} : { cerca }) });

test.afterEach(async ({ app }) => { await ripristina(app); });

for (const [nome, cerca] of [['la voce degli aggiornamenti', 'aggiornamenti'], ['tutte le impostazioni', null]]) {
  test(`r1 lettura di ${nome} e proposta a ogni giro: il diario non dice «Non partita»`, async ({ app }) => {
    test.setTimeout(120_000);
    const page = await home(app);
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ text: FRASE, toolCalls: [leggi('l1', cerca), proposta('c1')] }]);
    await chiedi(page, 'non aggiornarti da solo');
    await expect(page.locator('.dash-bubble-filo', { hasText: FRASE }).last()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 60_000 });
    expect((await chiamateAlModello(app)).length).toBe(2);
    await expect(page.locator('.dash-bubble-filo .dash-action-btn-primary', { hasText: 'Filo vuole impostare' })).toHaveCount(1);
    // Il secondo giro ha letto davvero: il diario non deve dire che non è partito.
    await expect(page.locator('.dash-activity', { hasText: 'Non partita' })).toHaveCount(0);
  });
}
