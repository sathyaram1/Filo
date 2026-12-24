import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
test.use({ hostInPiu: [RETE] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

test('clic dato mentre è nascosta', async ({ app, openTab, testServer }) => {
  const ad = su(testServer.html('<title>AD</title><body style="background:red;height:900px"><script>addEventListener("mousedown",function(){document.title="TOCCATA"})</script>'), RETE);
  const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px" onclick="window.open('${ad}')">Play</button>`, { pubblico: true }));
  await app.evaluate(() => { globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async () => { await new Promise((ok) => setTimeout(ok, 1300)); return 'pubblicita'; }); });
  await page.click('#b');
  await page.waitForTimeout(600);
  const { execSync } = await import('node:child_process');
  console.log(process.env.DISPLAY, await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); return [w.isVisible(), w.getContentBounds(), w._filoTabs.inGiudizio.map((t) => t.view.webContents.getTitle())]; }));
  try { execSync('xdotool mousemove 300 400 click 1'); } catch (e) { console.log('xdotool', e.message.slice(0, 100)); }
  await page.waitForTimeout(250);
  console.log('TITOLO', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.inGiudizio.map((t) => t.view.webContents.getTitle())));
});

test('preferenze e modelli', async ({ app, openTab }) => {
  for (const tema of ['light', 'dark']) {
    await app.evaluate(({ nativeTheme }, t) => { nativeTheme.themeSource = t; }, tema);
    const page = await openTab('filo://preferences/preferences.html');
    const c = page.locator('#schedePagineGiudizio');
    await expect(c).toBeChecked({ timeout: 8000 });
    await c.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `tests/.shots/pref-${tema}.png` });
  }
  const o = await openTab('filo://options/options.html#models');
  await o.waitForTimeout(1500);
  const r = o.getByText('Schede aperte dalle pagine', { exact: false }).first();
  console.log('MODELLI', await r.count(), await r.textContent().catch(() => ''), await r.isVisible());
  await r.evaluate((el) => { for (let n = el; n; n = n.parentElement) if (n.localName === 'details') n.open = true; el.scrollIntoView({ block: 'center' }); });
  await o.waitForTimeout(300);
  await o.screenshot({ path: 'tests/.shots/opzioni-modelli.png' });
});
