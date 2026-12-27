// Giro 2: il bottone di un video trovato in chat lo apre nel lettore.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { chiedi, home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { aspetta } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const saggio = videoDiProva(ffmpeg, join(cartellaInCasa('filo-test-g2c-'), 'saggio.mp4'), { secondi: 20, w: 640, h: 360 });

test('r7: il bottone di un video trovato in chat apre il lettore', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Video');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'recita.mp4');
  copyFileSync(saggio, file);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: file, etichetta: 'Recita' }) }] },
      { text: 'Ecco il video.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'trovami il video della recita');
    const bottone = page.locator('.dash-file-btn').first();
    await expect(bottone).toBeVisible({ timeout: 20_000 });
    await bottone.click();
    const aperto = await aspetta(() => app.windows().some((w) => /recita\.mp4/.test(w.url())), 8000);
    await page.screenshot({ path: 'tests/.shots/audit-r7.png' });
    const titolo = await page.evaluate(() => document.body.innerText.match(/Da qui Filo apre solo[^\n]*/)?.[0] || '');
    expect(aperto, `si legge: ${titolo}`).toBeTruthy();
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});
