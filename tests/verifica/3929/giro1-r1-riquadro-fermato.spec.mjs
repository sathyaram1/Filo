// #3929, giro 1, rilievo 1: la sezione aperta dentro un riquadro si ferma a metà (tetto, guasto) e Filo non lo dice né la riprende.
import { test, expect } from '../../fixtures/electron.mjs';
import { framePage, iconaTraduci, toasts } from '../../helpers/traduzione.mjs';
import { altroSito, doc, sezione, tradotta } from './pagine.mjs';

test.setTimeout(150000);

test('r1 oltre il tetto: l\'avviso dice di premere Traduci, e premendolo la sezione si finisce', async ({ app, openTab, testServer }) => {
  const righe = `<button id="apri" onclick="document.getElementById('sez').hidden = false">Show more</button><p>ZZPOST an embedded post, long enough to be text.</p>
    <div id="sez" hidden></div><script>document.getElementById('sez').innerHTML =
      Array.from({ length: 130 }, (_, i) => '<p class="r">Row ' + i + ' ' + 'word '.repeat(560) + '</p>').join('');</script>`;
  const page = await tradotta({ app, openTab, testServer }, framePage(altroSito(testServer, doc(righe))), { solo: true });
  await page.frameLocator('#emb').locator('#apri').click();
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('premi Traduci nella barra laterale');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'tests/.shots/3929-tetto-riquadro.png' });
  await (await iconaTraduci(app)).click();
  const f = page.frames().find((x) => x.url().includes('blocked.test'));
  await expect.poll(() => f.evaluate(() => [...document.querySelectorAll('.r')].filter((p) => p.textContent.startsWith('IT ')).length),
    { timeout: 20000 }).toBe(130);
});

test('r1 salta la rete: l\'avviso non dà la colpa al sito, e la sezione si riprende', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer },
    framePage(altroSito(testServer, doc(`<p>ZZPOST an embedded post, long enough to be text.</p>${sezione('ZZSEZ')}`))), { solo: true });
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    globalThis.__vecchio = P.completeWithFallback;
    P.completeWithFallback = async () => { throw Object.assign(new Error('fetch failed'), { code: 'NETWORK' }); };
  });
  const prima = (await toasts(page)).length;
  await page.frameLocator('#emb').locator('#apri-sez').click();
  await expect.poll(async () => (await toasts(page)).length, { timeout: 15000 }).toBeGreaterThan(prima);
  await app.evaluate(() => { globalThis.SN_PROVIDERS.completeWithFallback = globalThis.__vecchio; });
  expect.soft((await toasts(page)).slice(prima).join(' | ')).not.toContain('Il sito non lascia leggere');
  const icona = await iconaTraduci(app);
  expect.soft(await icona.getAttribute('aria-label')).not.toBe('Mostra originale');
  await icona.click();
  await expect(page.frameLocator('#emb').locator('#p-sez')).toHaveText(/^IT ZZSEZ/, { timeout: 15000 });
});
