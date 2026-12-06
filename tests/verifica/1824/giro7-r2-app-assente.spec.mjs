// Verifica #1824 giro 7, rilievo 2: al sì su «vuole aprire Zoom», se il computer non ha Zoom (il sistema rifiuta
// l'indirizzo, come fanno Mac e Linux) l'utente lo viene a sapere invece di restare davanti a niente.

import { test, expect } from '../../fixtures/electron.mjs';

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';

test('r2 Zoom non installato: dopo Solo questa volta Filo dice che non si è aperto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); throw new Error('No application in the Launch Services database matches the input criteria.'); };
  });
  const page = await openTab(testServer.html(`<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`));
  await page.mouse.click(40, 30);
  const barra = shell.locator('#permesso-bar');
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom', { timeout: 8000 });
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled({ timeout: 5000 });
  await b.click();
  await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 6000 }).toEqual([ZOOM]);
  // Un avviso che nomina Zoom, in una qualunque superficie di Filo (la pila degli avvisi della shell o la loro vista).
  await expect.poll(async () => {
    const testi = [];
    for (const w of app.windows()) { try { testi.push(await w.evaluate(() => document.body.textContent)); } catch (_) {} }
    return testi.some((t) => /Zoom/.test(t) && /(non|installat|aprire)/i.test(t) && !/vuole aprire/.test(t));
  }, { timeout: 6000 }).toBe(true);
});
