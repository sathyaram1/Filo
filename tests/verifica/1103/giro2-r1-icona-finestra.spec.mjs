// La riga «Rimesso al suo posto» portava ↺: col disegno deve dire ancora «torna indietro», non «finestra» (#1103).
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

test('r1 la riga di un file rimesso non ha i due quadrati del pulsante della finestra', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-rimetti-');
  const file = join(dir, `contratto ${Date.now()}.txt`);
  writeFileSync(file, 'contratto');
  const page = await home(app);
  try {
    await modelloFinto(app, [{ toolCalls: [chiama('e1', 'ELIMINA_FILE', { percorsi: [file] })] }, { text: 'Fatto.' }]);
    await chiedi(page, 'cancella il contratto');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
    await clickConfirm(page, 'ok');
    await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(false);
    // La lettura che fallisce serve a far tornare il modello: da sola la riga parla da sé e la risposta non arriva.
    await modelloFinto(app, [
      { toolCalls: [chiama('r1', 'RIMETTI_FILE', {}), chiama('t1', 'LEGGI_DOCUMENTO', { id: 'non-esiste' })] },
      { text: 'Rimesso tutto.' },
    ]);
    await chiedi(page, 'rimettilo dov\'era');
    await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(true);
    await expect(page.locator('.dash-bubble').last()).toContainText('Rimesso tutto.', { timeout: 15_000 });
    const icona = page.locator('.dash-activity-row', { hasText: 'Rimesso al suo posto' }).last().locator('.dash-activity-row-icon:has(svg)');
    await expect(icona).toHaveCount(1);
    expect(await icona.getAttribute('data-icona')).not.toBe('restore');
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
