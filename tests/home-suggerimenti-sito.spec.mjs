// #3783 — testo e indirizzo di un suggerimento li scrive un modello: la voce dice il sito vero in coda, l'indirizzo intero
// sta all'hover e nel tasto destro. Un suggerimento che non apre un sito resta com'era.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { superficieDelMenu } from './helpers/menuContestuale.mjs';
import { conLeCarteSotto } from './helpers/tastiHome.mjs';

const CARTA = '#tieni .dash-carta[data-tipo="suggerimenti"]';

async function suggerimenti(page, elenco) {
  // La risposta della home riscrive l'elenco: prima si aspetta quella.
  await expect(page.locator(`${CARTA} .dash-carta-stato`)).not.toHaveText('…', { timeout: 15_000 });
  await page.evaluate((l) => window.SN_DASH_CARTE.setSuggerimenti(l), elenco);
}

test('un suggerimento che apre un sito dice quale, con l\'indirizzo intero all\'hover e nel tasto destro', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await conLeCarteSotto(app, await home(app));
  const vera = 'https://www.comune.milano.it/servizi/carta-identita?da=home';
  const lunga = 'https://accesso.portale-dei-servizi-digitali-per-i-cittadini.rinnovi.sito-finto.test/entra';
  await suggerimenti(page, [
    { text: 'Rinnovo carta d\'identità', icon: 'link', importance: 9, action: { type: 'NAVIGA', url: vera } },
    { text: 'Entra su comune.milano.it', icon: 'link', importance: 8, action: { type: 'NAVIGA', url: lunga } },
    { text: 'Riordina gli appunti di ieri', icon: 'note', importance: 7, action: { type: 'CHAT', prompt: 'riordina' } },
    { text: 'Apri i Mazzi', icon: 'editor', importance: 6, action: { type: 'NAVIGA', url: 'filo://decks/decks.html' } },
  ]);
  const voce = (t) => page.locator(`${CARTA} .dash-carta-voce`, { hasText: t });
  await expect(voce('Rinnovo carta').locator('.dash-carta-voce-coda')).toHaveText('comune.milano.it');
  await expect(voce('Rinnovo carta')).toHaveAttribute('title', new RegExp(vera.replace(/[?.]/g, '\\$&')));
  await expect(voce('Entra su').locator('.dash-carta-voce-coda')).toHaveText('accesso.portale-dei-servizi-digitali-per-i-cittadini.rinnovi.sito-finto.test');
  await expect(voce('Riordina gli appunti').locator('.dash-carta-voce-coda')).toHaveCount(0);
  await expect(voce('Riordina gli appunti')).toHaveAttribute('title', 'Riordina gli appunti di ieri');
  await expect(voce('Apri i Mazzi').locator('.dash-carta-voce-coda')).toHaveCount(0);
  const alte = await page.locator(`${CARTA} .dash-carta-voce`).evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().height)));
  expect(new Set(alte).size, `le voci restano alte uguali: ${alte}`).toBe(1);
  for (const t of ['light', 'dark']) {
    await page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: x } }), t);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
    await page.locator(CARTA).screenshot({ path: `tests/.shots/3783-suggerimenti-${t}.png` });
  }
  // Stesso testo e stesso sito, un'altra pagina, scritta senza «https://»: l'hover segue l'indirizzo che il clic aprirebbe.
  await page.evaluate((l) => window.SN_DASH_CARTE.setSuggerimenti(l), [
    { text: 'Rinnovo carta d\'identità', icon: 'link', action: { type: 'NAVIGA', url: 'www.comune.milano.it/altro' } },
  ]);
  await expect(voce('Rinnovo carta')).toHaveAttribute('title', /https:\/\/www\.comune\.milano\.it\/altro$/);
  await expect(voce('Rinnovo carta').locator('.dash-carta-voce-coda')).toHaveText('comune.milano.it');
  await voce('Rinnovo carta').click({ button: 'right' });
  await expect(superficieDelMenu(page).getByText('https://www.comune.milano.it/altro', { exact: true })).toBeVisible({ timeout: 5_000 });
  await superficieDelMenu(page).screenshot({ path: 'tests/.shots/3783-suggerimenti-destro.png' });
});
