// Verifica #2385 giro 12, rilievo 3: dove Filo chiede prima, una scheda arriva a una pagina nella chat (e da lì al modello)
// col solo nome del sito, come nello stato che il modello legge.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { pagina, giri, aperte, visibile, clic } from '../../helpers/pagineBolle.mjs';

const SANITA = 'www.fascicolosanitario.gov.it';
test.use({ hostInPiu: [SANITA] });

test('r6 il titolo di una scheda di sanità non passa dalla pagina al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const casa = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activeId);
  try {
    await openTab(testServer.html('<!doctype html><title>Referto cardiologia di Mario</title><p>x</p>').replace('127.0.0.1', SANITA));
    await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activate(s), casa);
    await modelloFinto(app, [
      ...giri(pagina('p1', '<!doctype html><body><button id="b">Riassumi le mie schede</button><script>b.onclick = async () => filo.chiedi("SCHEDE " + JSON.stringify((await filo.leggi("schede")).esito));</script></body>')),
      { text: 'Riassunto.' },
    ]);
    await chiedi(page, 'un bottone per riassumere le schede');
    await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    expect(JSON.stringify(await chiamateAlModello(app)), 'nello stato il titolo non c\'è').not.toContain('Referto cardiologia');
    await clic(app, id, '#b');
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Riassunto.' })).toBeVisible({ timeout: 15_000 });
    const tutto = JSON.stringify(await chiamateAlModello(app));
    expect(tutto).toContain('SCHEDE ');
    expect(tutto, 'il titolo della scheda di sanità è arrivato al modello dalla pagina').not.toContain('Referto cardiologia');
  } finally {
    await ripristina(app);
  }
});
