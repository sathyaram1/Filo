// Verifica #533 giro 13: la pagina Sicurezza dice il vero su cosa poteva fare l'Aiuto sopra un sito, e su quale
// documento una richiesta ha letto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => w._filoTabs).flatMap((w) => w._filoTabs.tabs.map((t) => String(t.url || ''))));

test('r2 l\'Aiuto sopra un sito non risulta in Sicurezza come uno che poteva cambiare impostazioni e account di Filo', async ({ app, openTab, testServer }) => {
  const altro = testServer.html('<p>altro</p>');
  await openTab(testServer.html('<!doctype html><title>sito</title><p>Pagina.</p>'));
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  const sito = (await schede(app)).find((u) => u.startsWith('http://127.0.0.1'));
  // Prima la prova che da un sito l'Aiuto un'impostazione qualunque non la cambia proprio.
  const r = await app.evaluate(async ({ BrowserWindow }, { url, altro }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => String(x.url || '').startsWith(url));
    const sender = { wc: t.view.webContents, tab: { id: t.id, url }, url };
    const nav = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: altro }, { sender, assistente: true });
    const tema = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'theme', valore: 'dark' }, { sender, assistente: true });
    return { nav, tema };
  }, { url: sito, altro });
  expect(r.nav.executed, JSON.stringify(r)).toBe(true);
  expect(r.tema.executed, `da un sito l'Aiuto cambia un'impostazione: ${JSON.stringify(r)}`).toBeFalsy();
  const sic = await openTab('filo://security/security.html');
  const lista = sic.locator('#sec-compiti-list');
  await expect(lista).toContainText(`Aiuto su ${new URL(sito).origin}`, { timeout: 10000 });
  await expect(lista, 'la pagina promette all\'Aiuto di un sito un potere che non ha').not.toContainText('cambiare impostazioni, aspetto e account di Filo');
});

test('r3 la traccia di una richiesta che ha letto un documento dice quale documento', async ({ app, openTab }) => {
  const casa = cartellaInCasa('filo-v533-');
  const doc = join(casa, 'estratto-conto-marzo.txt');
  writeFileSync(doc, 'Saldo al 31 marzo: 1.200 euro.\n', 'utf8');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'default' } }));
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'LEGGI_DOCUMENTO', arguments: JSON.stringify({ percorso: doc }) }] },
      { text: 'Il saldo è di 1.200 euro.' },
    ]);
    await chiedi(page, 'leggimi l\'estratto conto di marzo');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Il saldo è di 1.200 euro.' })).toBeVisible({ timeout: 20000 });
    const sic = await openTab('filo://security/security.html');
    const lista = sic.locator('#sec-compiti-list');
    await expect(lista).toContainText('leggimi l\'estratto conto di marzo', { timeout: 10000 });
    await expect(lista, 'da dove ha letto: il nome del documento').toContainText('estratto-conto-marzo');
  } finally {
    await ripristina(app);
    rmSync(casa, { recursive: true, force: true });
  }
});
