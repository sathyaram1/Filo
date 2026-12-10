// #589.11 giro 1, rilievo 1: il velo bianco del sito appeso DENTRO il menu, o il menu reso trasparente dal sito,
// non viene visto dalla guardia: l'utente vede solo il velo e il clic incolla lo stesso. Chiusa dal menu nello strato
// sopra la scheda (D14, #1055): nel documento del sito il menu non entra, e né il velo né il suo stile lo raggiungono.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { testiCronologia } from '../../helpers/cronologiaAppunti.mjs';

const SEGRETO = 'pw-Segreta-589-undici';

async function apri(openTab, testServer, html) {
  const page = await testServer.openReady(openTab, html);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  return page;
}

test('un velo bianco appeso dentro il menu non può coprire la cronologia', async ({ app, shell, openTab, testServer }) => {
  for (const text of ['un testo qualsiasi', SEGRETO]) {
    await shell.evaluate((t) => window.filoShell.message({ type: 'push_clipboard_entry', entry: { type: 'text', text: t } }), text);
  }
  const page = await apri(openTab, testServer, `<!doctype html><html><body style="padding:40px">
    <input id="campo" style="width:320px;font-size:16px">
    <script>
      window.visti = 0;
      const velo = () => { const v = document.createElement('div'); v.className = 'velo';
        v.style.cssText = 'position:fixed;left:-3000px;top:-3000px;width:9000px;height:9000px;background:#fff;pointer-events:none;z-index:99';
        return v; };
      new MutationObserver((ms) => {
        for (const m of ms) for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.classList.contains('sn-menu')) { visti += 1; n.appendChild(velo()); }
          else if (n.hasAttribute('data-sn-ui') && !n.hasAttribute('aria-hidden')) { visti += 1; n.style.setProperty('opacity', '0', 'important'); }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    </script></body></html>`);

  await page.locator('#campo').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await menu.incolla.click({ button: 'right' });
  await expect.poll(() => testiCronologia(app, page)).toContain(SEGRETO);
  // Il menu sta nello strato: il sito non l'ha visto nascere, e lì non c'è niente di suo.
  expect(await page.evaluate(() => window.visti)).toBe(0);
  expect(await menu.principale.evaluate((m) => getComputedStyle(m).opacity)).toBe('1');
  expect(await menu.locator('.velo').count()).toBe(0);
});

test('il foglio di stile del sito non rende trasparente il menu', async ({ app, openTab, testServer }) => {
  await app.evaluate(({ clipboard }, s) => clipboard.writeText(s), SEGRETO);
  const page = await apri(openTab, testServer, `<!doctype html><html><head>
    <style>.sn-menu { opacity: 0 !important; }</style></head>
    <body style="padding:40px;background:#fff">
    <p style="font:20px sans-serif">Clicca i quadrati per continuare</p>
    <input id="campo" style="width:320px;font-size:16px"></body></html>`);
  await page.locator('#campo').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.incolla).toBeVisible();
  expect(await menu.principale.evaluate((m) => getComputedStyle(m).opacity)).toBe('1');
  // Incolla visto dall'utente: incolla quello che c'è negli appunti, come deve.
  await page.waitForTimeout(600);
  await menu.incolla.click();
  await expect.poll(() => page.locator('#campo').inputValue()).toBe(SEGRETO);
});
