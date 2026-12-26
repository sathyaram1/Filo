// Esplorazione: si cancella prima di registrare.
import { appendFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi, modelloFinto } from '../../helpers/chatFinta.mjs';

for (const insieme of [false, true]) {
  test(`propria ${insieme}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(70_000);
    const t0 = Date.now();
    const log = (s) => appendFileSync(process.env.VERIFICA_LOG, `${insieme} +${Date.now() - t0} ${s}\n`);
    app.on('close', () => log('APP CHIUSA'));
    const page = await home(app);
    page.on('close', () => log('pagina chiusa'));
    await openTab(testServer.html('<title>Posta</title><h1>Posta</h1>'));
    const tema = { id: 'p1', name: 'impostazioni', arguments: '{"azione":"imposta","chiave":"tema","valore":"scuro"}' };
    const chiudi = { id: 'c1', name: 'scheda', arguments: '{"azione":"chiudi","schede":[1]}' };
    await modelloFinto(app, insieme ? [{ text: '', toolCalls: [tema, chiudi] }, { text: 'Fatto.' }]
      : [{ text: '', toolCalls: [tema] }, { text: 'Fatto: tema scuro attivo. Ora chiudo questa scheda.', toolCalls: [chiudi], ritardoMs: 800 }, { text: 'Fatto.' }]);
    await chiedi(page, 'metti il tema scuro e chiudi la scheda');
    await expect(page.locator('.dash-activity, .dash-bubble-filo').first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 25_000 }).catch((e) => log(e.message.slice(0, 700)));
    for (let k = 0; k < 2; k++) {
      await new Promise((r) => setTimeout(r, 3_000));
      let s; try { s = JSON.stringify(await shell.locator('.tab').allInnerTexts()); } catch (e) { s = e.message.slice(0, 80); }
      let b; try { b = await page.locator('#sendBtn').isVisible({ timeout: 1000 }); } catch (e) { b = e.message.slice(0, 80); }
      let n; try { n = await app.evaluate(() => (globalThis.__chatFinta_calls || []).length); } catch (e) { n = e.message.slice(0, 80); }
      log(`schede ${s} invio ${b} chiamate ${n}`);
    }
    expect(true).toBe(true);
  });
}
