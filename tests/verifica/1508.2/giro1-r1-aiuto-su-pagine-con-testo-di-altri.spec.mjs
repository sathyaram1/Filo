// Verifica #1508.2, r1: la prova da portare nello spec dell'area (verde oggi, nessuna di quelle che restano la fa).
import { test, expect } from '../../fixtures/electron.mjs';
import { modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';

test('r1 Aiuto su Scaricamenti e Sicurezza: riaperto rileggerebbe la stessa pagina, il no non consiglia una conversazione nuova', async ({ app, openTab }) => {
  await app.evaluate(() => {
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Guida', url: 'https://g.test/', content: 'x' }] });
    return globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' }, monthlyLimitEur: 5 });
  });
  await modelloFinto(app, [{ text: 'ciao' }]);
  try {
    for (const url of ['filo://downloads/downloads.html', 'filo://security/security.html']) {
      const page = await openTab(url);
      await page.waitForFunction(() => typeof window.__filoSidebarTest?.runPageAction === 'function', null, { timeout: 10000 });
      const manda = (m) => page.evaluate((x) => chrome.runtime.sendMessage({ ...x, type: window.SN_MSG.MSG[x.type] }), m);
      const alza = () => manda({ type: 'FILO_RUN_ACTION', action: { type: 'IMPOSTA_PREFERENZA', chiave: 'limite_spesa', valore: '800' } });
      await page.evaluate(() => window.SN_SIDEBAR.open());
      await manda({ type: 'WEB_SEARCH', query: 'frigo', parole: ['frigo'] });
      // La sola ricerca se ne va riaprendo l'Aiuto: finché la pagina non è stata letta, la strada c'è.
      expect((await alza()).error, url).toContain('conversazione nuova');
      const casella = page.locator('.sn-sidebar-input textarea');
      await casella.click();
      await page.keyboard.type('cosa vedi?');
      await page.keyboard.press('Enter');
      await expect(casella).toHaveValue('');
      await expect.poll(async () => (await alza()).error, { message: url, timeout: 8000 }).not.toContain('conversazione nuova');
      const r = await alza();
      expect(r.no).toBe(true);
      expect(r.output.error).not.toContain('conversazione nuova');
    }
  } finally { await ripristina(app); }
});
