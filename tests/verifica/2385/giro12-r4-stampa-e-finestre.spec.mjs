// Verifica #2385 giro 12, rilievo 4: la stampa chiesta dal codice di una pagina non apre finestre del sistema sopra Filo e
// non fa chiudere la pagina come bloccata.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { pagina, giri, aperte, nellaPagina, visibile } from '../../helpers/pagineBolle.mjs';

test('r2 una pagina che chiede la stampa al caricamento resta viva nella sua bolla', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body><p id="t">Lista della spesa</p><script>setTimeout(() => print(), 1500)</script></body>')));
    await chiedi(page, 'una lista da stampare');
    await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(9000);
    expect(await page.locator('.dash-pagina-ferma').count(), 'la stampa ha fermato la pagina e Filo l\'ha chiusa').toBe(0);
    expect(await nellaPagina(app, id, 'document.getElementById("t").textContent')).toBe('Lista della spesa');
  } finally {
    await ripristina(app);
  }
});
