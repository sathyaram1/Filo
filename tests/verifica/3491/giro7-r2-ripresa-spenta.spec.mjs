// Giro 7, rilievo 2: con la ripresa spenta Filo non tiene sul disco il punto dei video guardati.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon, chiudiScheda, video } from '../../helpers/lettoreVideo.mjs';

const ffmpeg = await ffmpegDiProva();
const file = videoDiProva(ffmpeg, join(cartellaInCasa('filo-test-g7r2-'), 'saggio.mp4'), { secondi: 150, w: 320, h: 180 });
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

test('r2: con «Un video riaperto riparte da dove eri» spento non resta il punto sul disco', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ lettoreVideo: { riprendi: false } }));
  const p = await apriCon(app, file);
  // Oltre il primo minuto e a più di un minuto dalla fine: è il tratto da cui la ripresa riparte.
  for (let i = 0; i < 7; i += 1) await p.keyboard.press('l');
  await expect.poll(async () => (await video(p)).t).toBeGreaterThan(65);
  await p.waitForTimeout(6000);
  await chiudiScheda(app);
  const cartella = await app.evaluate(({ app: a }) => process.env.FILO_USER_DATA || a.getPath('userData'));
  await new Promise((ok) => { setTimeout(ok, 2500); });
  const f = join(cartella, 'video-visti.json');
  const punti = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).video.map((v) => v.stato.t).filter((t) => t > 0) : [];
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ lettoreVideo: { riprendi: true } }));
  const q = await apriCon(app, file);
  await q.waitForTimeout(2000);
  const t = (await video(q)).t;
  expect({ punti, daCapo: t < 60 }).toEqual({ punti: [], daCapo: true });
});
