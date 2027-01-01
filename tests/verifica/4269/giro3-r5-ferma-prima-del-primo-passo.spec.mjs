import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { windowsFinto, passi, chiedi, bolla } from './windowsFinto.mjs';

for (const quando of ['permesso', 'ripristino']) {
  test(`r5 «Ferma» prima che cominci l'aggiornamento (${quando}) non lo fa partire`, async ({ app }) => {
    await windowsFinto(app);
    const casa = await home(app);
    await app.evaluate((_e, q) => { const g = globalThis.__w; g[q] = new Promise((ok) => { g.via = ok; }); }, quando);
    await chiedi(app, {});
    const p = bolla(casa, 'proposta');
    await p.getByRole('button', { name: 'Sistema tutto' }).click();
    if (quando === 'permesso') await expect(p).toContainText('aspetto il tuo sì nella finestra di Windows');
    else await expect.poll(() => passi(app)).toContain('ripristino');
    await p.getByRole('button', { name: 'Ferma' }).click();
    await app.evaluate(() => globalThis.__w.via());
    await expect(p.getByRole('button', { name: 'Continua' })).toBeVisible({ timeout: 15_000 });
    expect(await passi(app)).not.toContain('w-5040001');
  });
}
