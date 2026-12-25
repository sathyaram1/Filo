// #3929, giro 1, rilievo 2: il riquadro che la pagina scrive con document.write (lo spazio pubblicitario) e la sua ultima immagine.
import { test, expect } from '../../fixtures/electron.mjs';
import { clickTranslateIcon, framePage, iconaTraduci, stubTranslationProvider, toasts, watchToasts } from '../../helpers/traduzione.mjs';
import { riquadriInRitardo } from '../../helpers/riquadriInRitardo.mjs';

test('r2 finito di caricarsi dopo, il riquadro scritto con document.write è tradotto e l\'icona non offre testo nuovo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const lenta = await riquadriInRitardo('');
  try {
    const dentro = `<p id="fbody">ZZAD a box that the page itself writes, long enough to be text.</p><img src="${lenta.url}riquadro/foto">`;
    const page = await openTab(testServer.html(framePage(`<iframe id="emb" style="width:560px;height:260px"></iframe><script>
      const d = document.getElementById('emb').contentDocument; d.open(); d.write(${JSON.stringify(dentro)}); d.close();</script>`)));
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15000 });
    const testo = page.frameLocator('#emb').locator('#fbody');
    await expect(testo).toHaveText(/^ZZAD/);
    await stubTranslationProvider(app);
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toMatch(/Pagina tradotta/);
    lenta.apri();
    await expect.poll(() => page.evaluate(() => document.getElementById('emb').contentDocument.readyState), { timeout: 15000 }).toBe('complete');
    await page.waitForTimeout(500);
    expect.soft(await (await iconaTraduci(app)).getAttribute('aria-label')).toBe('Mostra originale');
    expect.soft(await testo.textContent()).toMatch(/^IT ZZAD/);
    expect((await toasts(page)).join(' | ')).not.toContain('Il sito non lascia leggere');
  } finally { await lenta.chiudi(); }
});
