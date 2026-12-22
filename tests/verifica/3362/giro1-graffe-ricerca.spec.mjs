// Verifica #3362 giro 1: l'esempio della segnalazione #2388.1, cercato nel filo e copiato, si legge senza graffe.
import { test, expect } from '../../fixtures/electron.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SCRITTA = 'Il {{DNS|Traduce il nome di un sito nel suo {{indirizzo IP|Il numero di un computer in rete.}}.}} risponde subito.';
const LETTA = 'Il DNS risponde subito.';

test('la risposta con un termine spiegato, cercata sulla home, si legge e si copia come nella bolla', async ({ app, openTab }) => {
  await app.evaluate(async (_e, r) => {
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    const F = globalThis.SN_FILO_CHATS;
    await F.append('c-v', { role: 'user', text: 'chi risponde per primo?' });
    await F.append('c-v', { role: 'assistant', text: r });
  }, SCRITTA);
  const page = await openTab('filo://newtab/');
  const campo = await campoRicerca(page);
  await campo.fill('subito');
  const msg = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'risponde subito' }).first();
  await expect(msg).toContainText(LETTA, { timeout: 10_000 });
  await expect(page.locator('#cercaRisultati')).not.toContainText('{{');
  await msg.click({ button: 'right' });
  await menuDi(page).scegli('Copia il testo');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(LETTA);
  // Una parola che sta solo nella spiegazione non si legge nella risposta: la ricerca non la trova lì.
  await campo.fill('Traduce');
  await expect(page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'risponde subito' })).toHaveCount(0);
});
