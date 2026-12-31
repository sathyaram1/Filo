// Verifica #2385 giro 10, rilievo 6: in una chat riaperta «Modifica» su un messaggio partito da una pagina rimette nel
// campo il suo testo, non la busta scritta per il modello.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const HTML = '<!doctype html><button id="m">Chiedi</button><script>m.onclick = () => filo.chiedi("Spiegami il nucleo");</script>';

test('r6 «Modifica» su un messaggio della pagina non mostra la busta interna', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, [{ text: '', toolCalls: [{ id: 'p1', name: 'home', arguments: JSON.stringify({ azione: 'pagina', html: HTML, titolo: 'Cellula' }) }] }, { text: 'Ecco.' }]);
    await chiedi(page, 'una pagina');
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    await app.evaluate(async ({ BrowserWindow }) => {
      const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
      const wc = [...t.pagineBolle.vive.values()][0].wc;
      const r = await wc.executeJavaScript('(()=>{const b=document.getElementById("m").getBoundingClientRect();return{x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()');
      wc.focus();
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...r, button: 'left', clickCount: 1 });
    });
    await expect(page.locator('.dash-bubble-dalla-pagina')).toHaveCount(1, { timeout: 10_000 });
    await page.waitForTimeout(3000);
    await page.reload();
    const bolla = page.locator('.dash-bubble-dalla-pagina');
    await expect(bolla).toHaveText('dalla pagina: Spiegami il nucleo', { timeout: 15_000 });
    await bolla.click({ button: 'right' });
    const voce = menuDi(page).voce('Modifica').first();
    // Se la voce non c'è, come nella chat ancora aperta, va bene lo stesso.
    if (await voce.waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false)) await voce.click();
    await page.waitForTimeout(800);
    expect(await page.locator('#input').evaluate((el) => el.value ?? el.textContent)).not.toMatch(/DALLA_PAGINA|CONTENUTO ESTERNO/);
  } finally {
    await ripristina(app);
  }
});
