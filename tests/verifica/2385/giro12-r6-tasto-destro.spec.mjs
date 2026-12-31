// Verifica #2385 giro 12, rilievo 6: il tasto destro sopra un testo dentro una pagina apre il menu di Filo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { pagina, giri, aperte, nellaPagina, visibile } from '../../helpers/pagineBolle.mjs';

test('r6 il tasto destro su un testo selezionato nella pagina apre un menu', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body style="font:15px system-ui"><p id="t">Il mitocondrio produce energia</p></body>')));
    await chiedi(page, 'una spiegazione');
    await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    await nellaPagina(app, id, 'getSelection().selectAllChildren(document.getElementById("t"))');
    await app.evaluate(({ BrowserWindow }, i) => {
      const { wc } = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle.vive.get(i);
      wc.focus();
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 60, y: 28, button: 'right', clickCount: 1 });
    }, id);
    await expect(menuDi(page).locator('.sn-menu').first(), 'il tasto destro nella pagina non fa niente').toBeVisible({ timeout: 5000 });
  } finally {
    await ripristina(app);
  }
});
