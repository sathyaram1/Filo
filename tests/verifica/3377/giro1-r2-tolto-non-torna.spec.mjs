// #3377 giro 1 — un testo tolto dall'elenco (o cancellato con gli altri) mentre la sua pagina è aperta con la casella
// ancora chiusa non deve ricomparire quando la casella si apre.
import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

const PAGINA = `<!doctype html><html><head><title>Ordine</title></head><body style="padding:24px;font-family:sans-serif">
  <p>Ordine numero quarantadue, consegnato ieri mattina al vicino di casa</p>
  <button id="apri">Scrivi al venditore</button><div id="box" hidden><textarea name="messaggio" style="width:420px;height:80px"></textarea></div>
  <script>document.getElementById('apri').addEventListener('click', () => { const b = document.getElementById('box'); b.hidden = false; b.firstChild.focus(); });</script>
</body></html>`;

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});

for (const come of ['togli', 'cancella tutti']) {
  test(`r2 ${come}: riaperta la casella il testo non torna`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA);
    await page.locator('#apri').click();
    await page.keyboard.type('Vorrei il rimborso');
    await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.waitForTimeout(800);

    const pref = await openTab('filo://preferences/preferences.html');
    await expect(pref.locator('#testoCampiStato')).toHaveText('Un campo in una pagina');
    if (come === 'togli') {
      await pref.locator('#testoCampiStato').click();
      await pref.locator('.tc-togli').click();
    } else {
      await pref.locator('#testoCampiCancella').click();
      await clickConfirm(pref, 'ok');
    }
    await expect.poll(() => campi(app)).toBe(0);

    await page.bringToFront();
    await page.locator('#apri').click();
    await page.waitForTimeout(1200);
    expect(await page.locator('textarea').inputValue()).toBe('');
  });
}
