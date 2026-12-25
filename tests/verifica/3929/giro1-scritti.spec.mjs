// #3929, giro 1: un riquadro che la pagina scrive con document.write (lo spazio pubblicitario), con l'ultima immagine in arrivo.
import { test, expect } from '../../fixtures/electron.mjs';
import { clickTranslateIcon, iconaTraduci, stubTranslationProvider, toasts, watchToasts } from '../../helpers/traduzione.mjs';
import { riquadriInRitardo } from '../../helpers/riquadriInRitardo.mjs';

test.setTimeout(120000);

const pagina = (html, quando) => `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article that carries a few embedded boxes around it</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  <iframe id="emb" style="width:560px;height:260px"></iframe><script>
  const H = ${JSON.stringify(html)}; const f = document.getElementById('emb');
  const scrivi = () => { const d = f.contentDocument; d.open(); d.write(H); d.close(); };
  ${quando}</script></body></html>`;

for (const [nome, quando, foto] of [
  ['subito, foto tardiva', 'scrivi();', true],
  ['subito, senza foto', 'scrivi();', false],
  ['a pagina caricata, foto tardiva', "addEventListener('load', () => setTimeout(scrivi, 200));", true],
  ['a pagina caricata, senza foto', "addEventListener('load', () => setTimeout(scrivi, 200));", false],
]) {
  test(`document.write ${nome}`, async ({ app, openTab, testServer }) => {
    const lenta = await riquadriInRitardo('');
    try {
      const page = await openTab(testServer.html(pagina(
        `<p id="fbody">ZZAD a box that the page itself writes, long enough to be text.</p>${foto ? `<img src="${lenta.url}riquadro/foto">` : ''}`, quando)));
      await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15000 });
      const p = page.frameLocator('#emb').locator('#fbody');
      await expect(p).toHaveText(/ZZAD/);
      await stubTranslationProvider(app);
      await watchToasts(page);
      await clickTranslateIcon(app);
      await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toMatch(/tradotta/);
      await page.waitForTimeout(1500);
      console.log('SCRITTO', nome, await p.textContent(), JSON.stringify(await toasts(page)));
      lenta.apri();
      await page.waitForTimeout(1500);
      console.log('ICONA', nome, await (await iconaTraduci(app)).getAttribute('aria-label'), JSON.stringify(await toasts(page)));
      expect(await p.textContent()).toMatch(/^IT ZZAD/);
    } finally { await lenta.chiudi(); }
  });
}
