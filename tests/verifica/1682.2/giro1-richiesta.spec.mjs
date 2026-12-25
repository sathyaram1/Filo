// #1682.2, giro 1: i passi della segnalazione, col rifiuto annidato come lo manda il router.
import { test, expect } from '../../fixtures/electron.mjs';
import { rifiutaFoto, mandaFoto } from './router-finto.mjs';

test('una GIF rifiutata per il formato: si chiede di rimandarla come PNG o JPEG, e la chat poi va avanti', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  for (const rifiuto of ['Unsupported content type: image/gif', 'Unsupported content type: image/svg+xml']) {
    await rifiutaFoto(app, rifiuto);
    const { home, bolla } = await mandaFoto(openTab, 'gif');
    await expect(bolla).toContainText('rimandala come PNG o JPEG');
    await expect(bolla).not.toContainText(/modello|Opzioni/);
    expect(await app.evaluate(() => globalThis.__partite[0])).toBe('image/gif');
    await home.screenshot({ path: 'tests/.shots/1682.2-giro1-gif.png' });
    await home.locator('#input').fill('allora dimmi solo ciao');
    await home.locator('#sendBtn').click();
    await expect(home.locator('.dash-bubble-filo', { hasText: 'Ecco fatto.' })).toBeVisible({ timeout: 15_000 });
  }
});

test('un modello di solo testo che dice «non valido»: si chiede di cambiare modello, col tasto per farlo', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  for (const rifiuto of ["Invalid value: 'image_url'. Supported values are: 'text'", 'Invalid message content type: image_url']) {
    await rifiutaFoto(app, rifiuto);
    const { home, bolla } = await mandaFoto(openTab, 'png');
    await expect(bolla).toContainText('Il modello scelto non legge le immagini');
    await expect(bolla).not.toContainText('rimandala');
    await expect(bolla.getByRole('button', { name: 'Apri Opzioni' })).toBeVisible();
    await home.screenshot({ path: 'tests/.shots/1682.2-giro1-testo.png' });
  }
});
