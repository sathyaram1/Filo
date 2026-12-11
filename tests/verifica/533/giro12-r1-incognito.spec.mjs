// Verifica #533 giro 12: una richiesta fatta in una finestra in incognito non compare nella pagina Sicurezza della
// finestra normale.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

test('r1 la richiesta in incognito che ha letto una pagina non finisce nell\'elenco di Sicurezza della finestra normale', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html('<!doctype html><title>visita</title><p>Referto della visita.</p>');
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs && w._filoTabs.tabs.length)), { timeout: 15_000 }).toBe(true);
  const scheda = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.tabs[0].id);
  const page = await home(app, { scheda });
  try {
    await modelloFinto(app, [
      { toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] },
      { text: 'Il referto dice che va tutto bene.' },
    ]);
    await chiedi(page, `riassumimi il referto della clinica del sonno ${url}`);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'va tutto bene' })).toBeVisible({ timeout: 30000 });
  } finally {
    await ripristina(app);
  }
  // La lettura c'è stata: senza, la prova non direbbe niente.
  const letta = await app.evaluate(() => (globalThis.__chatFinta_calls || []).some((m) => JSON.stringify(m).includes('Referto della visita')));
  expect(letta, 'la pagina è stata letta davvero').toBe(true);
  const sic = await openTab('filo://security/security.html');
  const lista = sic.locator('#sec-compiti-list');
  await expect(lista).toBeVisible({ timeout: 10000 });
  await sic.waitForTimeout(1500);
  await expect(lista, 'la richiesta fatta in incognito si legge nella pagina Sicurezza della finestra normale').not.toContainText('clinica del sonno');
});
