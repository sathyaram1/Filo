// Verifica #3076.1 giro 2, rilievo 1: «Ri-scarica» su una clip di un video del computer che nel frattempo è stato
// spostato o cancellato deve dire perché non riparte, non annunciare un ri-scaricamento che non avverrà mai.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { menuDi, stratoConMenu } from '../../helpers/menuContestuale.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';

const require = createRequire(import.meta.url);
const base = cartellaTemporanea('filo-verifica-3076-');
mkdirSync(base, { recursive: true });
const ffmpeg = await ffmpegDiProva();
const sorgente = videoDiProva(ffmpeg, join(base, 'sorgente.mp4'), { secondi: 8 });
const caso = join(base, 'caso.json');

test.use({
  envInPiu: {
    FILO_YTDLP_COMANDO: JSON.stringify([require('electron'), join(process.cwd(), 'tests', 'helpers', 'ytdlpFinto.mjs')]),
    FILO_YTDLP_FINTO_CASO: caso,
    FILO_FFMPEG: ffmpeg,
  },
});
test.afterAll(() => { togliCartella(base); });

test('r1 «Ri-scarica» su una clip il cui video del computer non c\'è più dice perché, e non annuncia un ri-scaricamento', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const video = join(base, 'Da spostare.mp4');
  copyFileSync(sorgente, video);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  await openTab('filo://newtab/');
  const ok = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, { parole: `clip di ${a.url}`, confirmed: true }),
    { type: 'RITAGLIA_VIDEO', url: video, pezzi: ['0:01-0:03 Clip orfana'] });
  expect(ok.executed, JSON.stringify(ok.output)).toBe(true);
  // L'utente fa spazio: il video da cui era nata la clip se ne va.
  rmSync(video);

  const dl = await openTab('filo://downloads/downloads.html');
  const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'Clip orfana.mp4' }) }).first();
  await expect(riga).toBeVisible({ timeout: 15_000 });
  await riga.click({ button: 'right' });
  await menuDi(await stratoConMenu(dl)).voce('Ri-scarica').click();

  const avviso = dl.locator('#dl-flash');
  await expect(avviso).toBeVisible({ timeout: 10_000 });
  await expect(avviso).toContainText(/non c'è|non trovo|spostat|cancellat|non esiste/i);
  await expect(avviso).not.toContainText('avviato');
  expect(readdirSync(dir).filter((f) => /^Clip orfana/.test(f))).toHaveLength(1);
});
