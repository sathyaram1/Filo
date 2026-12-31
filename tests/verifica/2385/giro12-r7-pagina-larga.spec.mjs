// Verifica #2385 giro 11, rilievo 5: una pagina più larga della colonna scorre di lato, ma il suo contenuto resta tutto in
// vista in altezza: la barra orizzontale non ne copre l'ultima riga.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { pagina, giri, aperte, nellaPagina, visibile, fotoComposta } from '../../helpers/pagineBolle.mjs';

test('r5 una pagina più larga della colonna mostra tutte le sue righe', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    const riga = (n) => `<tr>${Array.from({ length: 12 }, (_, i) => `<td style="min-width:90px;border:1px solid #999">${n}-${i}</td>`).join('')}</tr>`;
    await modelloFinto(app, giri(pagina('p1', `<!doctype html><body style="font:15px system-ui;margin:12px"><table>${[1, 2, 3].map(riga).join('')}</table></body>`)));
    await chiedi(page, 'una tabella');
    await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(2500);
    await fotoComposta(app, 'giro11-tabella-larga.png');
    const m = await nellaPagina(app, id, '({ serve: document.documentElement.scrollHeight, cheSiVede: document.documentElement.clientHeight })');
    expect(m.cheSiVede, 'la barra orizzontale copre il fondo e la pagina scorre anche in verticale').toBeGreaterThanOrEqual(m.serve);
  } finally {
    await ripristina(app);
  }
});
