// #3076 giro 2 — le clip da un video che sta sul computer (per esempio quello appena salvato con «Salva video come…»):
// la chat le chiede col percorso del file, e la clip verticale arriva nei Download come per un indirizzo web.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
import { ffmpegDiProva, videoDiProva, comeE } from '../../helpers/ffmpegDiProva.mjs';

const ffmpeg = await ffmpegDiProva();
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

test('r2 un video del computer si taglia in clip come uno del web', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await openTab('filo://newtab/');
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  mkdirSync(dir, { recursive: true });
  const video = videoDiProva(ffmpeg, join(dir, 'Il mio video.mp4'), { secondi: 10 });
  const r = await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'RITAGLIA_VIDEO', url, pezzi: ['0:01-0:04 Locale'] }), video);
  expect(r.output && r.output.frase, 'rifiutata').toBeUndefined();
  expect(r.executed).toBe(true);
  await expect.poll(() => existsSync(join(dir, 'Locale.mp4')), { timeout: 60_000 }).toBe(true);
  const v = comeE(ffmpeg, join(dir, 'Locale.mp4'));
  expect([v.larghezza, v.altezza]).toEqual([1080, 1920]);
  expect(Math.abs(v.secondi - 3)).toBeLessThan(0.3);
});
