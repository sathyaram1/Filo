import { join } from 'node:path';
import { rmSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaDellaProva, BOLLETTA_MARZO } from '../../helpers/documentiFinti.mjs';

const RICHIESTA = 'Mi serve la bolletta della luce di marzo. Dov\'è?';

test('r16 — un PDF trovato da Filo in chat si apre nel lettore di Filo, non nel programma del computer', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Scansioni');
  cartellaDellaProva(dir);
  try {
    await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'CERCA_DOCUMENTI', arguments: JSON.stringify({ cosa: RICHIESTA }) }] },
      { text: `È ${BOLLETTA_MARZO}, nella cartella Scansioni dei Download.` },
    ]);
    const page = await home(app);
    await chiedi(page, RICHIESTA);
    const file = page.locator('.dash-bubble-actions .dash-file-btn');
    await expect(file).toHaveCount(1, { timeout: 20_000 });
    await file.click();
    await expect.poll(async () => ({
      lettori: app.windows().filter((w) => w.url().startsWith('filo://pdf/')).length,
      fuori: (await app.evaluate(() => globalThis.__aperti)).length,
    }), { timeout: 8_000 }).toEqual({ lettori: 1, fuori: 0 });
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});
