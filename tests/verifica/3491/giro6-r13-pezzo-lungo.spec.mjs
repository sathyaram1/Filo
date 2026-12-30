// Giro 6, rilievo 13: un pezzo più lungo di 20 minuti, segnato nel lettore, si salva come gli altri.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon, aspetta, classe, dormi, scritte, trova, usa, video } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const lezione = videoDiProva(ffmpeg, join(cartellaInCasa('filo-test-g6-'), 'lezione.mp4'), { secondi: 1500, w: 160, h: 90 });
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

test('r13: un pezzo di 23 minuti di una lezione si salva', async ({ app }) => {
  test.setTimeout(120_000);
  const p = await apriCon(app, lezione);
  await dormi(1500);
  await p.keyboard.press(' ');
  const vaiA = async (parte) => { const b = await trova(p, classe('lv-binario')); await p.mouse.click(b.x + b.w * parte, b.cy); await dormi(500); };
  await vaiA(0.02);
  await p.keyboard.press('r');
  await vaiA(0.95);
  expect((await video(p)).t).toBeGreaterThan(1300);
  await p.keyboard.press('r');
  await dormi(300);
  await usa(p, 'pezzo');
  const b = await aspetta(() => trova(p, (n) => n.tag === 'button' && /^Salva$/.test(n.testo)), 5000);
  await p.mouse.click(b.cx, b.cy);
  const usciti = async () => { const d = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR); return existsSync(d) && readdirSync(d).some((f) => f.endsWith('.mp4')); };
  const rifiuto = await aspetta(async () => (await scritte(p)).find((t) => /arriva al massimo/.test(t)), 4000);
  expect(rifiuto, 'il pezzo segnato viene rifiutato').toBe(null);
  expect(await aspetta(usciti, 40000), `si legge: ${(await scritte(p)).join(' · ')}`).toBeTruthy();
});
