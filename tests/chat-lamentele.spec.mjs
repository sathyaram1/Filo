// La proposta di segnalazione dopo «… non funziona», nell'app vera col modello finto (#1830.4): si apre per una funzione di
// Filo, non per una cosa di altri né dopo un «No, funziona». L'elenco delle frasi sta in tests/unit/lamentele.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, aspettaConfermaPronta } from './helpers/confirm.mjs';

const RIMEDI = 'Prova a ricaricare la pagina e controlla la connessione. Se non basta vai in Impostazioni di Windows, premi '
  + 'Risoluzione dei problemi e poi riprova.';
const FUNZIONA = 'No, funziona anche lì: per ingrandire premi Ctrl e +, oppure tieni premuto Ctrl e usa la rotella del mouse.';

test('«… non funziona» apre la segnalazione solo per una funzione di Filo', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const scrivi = async (domanda, risposta) => {
    await page.reload();
    await expect(page.locator('#input')).toBeVisible();
    await modelloFinto(app, [{ text: risposta }]);
    await chiedi(page, domanda);
    await expect(page.getByText(risposta.slice(0, 30)).last()).toBeVisible({ timeout: 15_000 });
  };
  for (const [domanda, risposta] of [['la ricerca su amazon non funziona', RIMEDI], ['lo schermo è rotto', RIMEDI], ['il cancello non si apre', RIMEDI],
    ['lo zoom non funziona sui pdf?', FUNZIONA]]) {
    await scrivi(domanda, risposta);
    // Il riquadro si apre insieme alla risposta: un secondo e mezzo basta a vederlo, come dice il caso dopo.
    await page.waitForTimeout(1_500);
    await expect(page.locator(CONFIRM_HOST), domanda).toHaveCount(0);
  }
  for (const [domanda, risposta, titolo] of [
    ['lo zoom non funziona, puoi sistemarlo?', 'Lo zoom funziona con Ctrl e +: premi i due tasti insieme per ingrandire.', 'Non va: Ingrandisci o rimpicciolisci la pagina'],
    ['la barra degli indirizzi non funziona', RIMEDI, 'Non va: Apri un indirizzo'],
    ['il timer che ho messo non ha suonato', RIMEDI, 'Non va: Timer'],
  ]) {
    await scrivi(domanda, risposta);
    await expect(page.locator(CONFIRM_HOST), domanda).toBeVisible({ timeout: 1_500 });
    expect((await confirmState(page)).citazioni[0]).toBe(titolo);
    await aspettaConfermaPronta(page);
    await page.screenshot({ path: 'tests/.shots/chat-lamentele.png' });
    await clickConfirm(page, 'cancel');
  }
  await ripristina(app);
});
