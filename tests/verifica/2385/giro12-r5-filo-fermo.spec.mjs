// Verifica #2385 giro 12, rilievo 5: se a restare fermo è Filo (o il computer in sospensione), le pagine sane restano aperte
// con quello che l'utente ci aveva scritto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { pagina, giri, aperte, nellaPagina, visibile, clic, scrivi } from '../../helpers/pagineBolle.mjs';

test('r5 Filo fermo qualche secondo non chiude una pagina sana', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body><input id="c"></body>')));
    await chiedi(page, 'un campo');
    await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(2000);
    await clic(app, id, '#c');
    await scrivi(app, id, 'i miei conti');
    await app.evaluate(() => { const t = Date.now(); while (Date.now() - t < 7000); });
    await page.waitForTimeout(3000);
    expect(await page.locator('.dash-pagina-ferma').count(), 'la pagina era sana').toBe(0);
    expect(await nellaPagina(app, id, 'document.getElementById("c").value')).toBe('i miei conti');
  } finally {
    await ripristina(app);
  }
});
