// Giro 1, rilievo 5: «Leggero per i messaggi» non esce mai più pesante del video di partenza.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCon, aspetta, dormi, ff, usa } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const file = join(cartellaInCasa('filo-test-r5-'), 'giro.mp4');
// Un video già leggero, com'è quello che arriva da un messaggio: immagini mosse a circa 300 kbit/s.
ff(ffmpeg, '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '40',
  '-vf', 'noise=alls=20:allf=t', '-c:v', 'libx264', '-b:v', '300k', '-maxrate', '300k', '-bufsize', '600k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k', file);
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

test('r5: la copia «Leggero per i messaggi» di un video leggero non pesa di più', async ({ app }) => {
  test.setTimeout(120_000);
  const p = await apriCon(app, file);
  await dormi(1500);
  await p.keyboard.press(' ');
  await usa(p, 'copia', { button: 'right' });
  await dormi(500);
  await menuDi(p).scegli('Leggero per i messaggi');
  await dormi(500);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const uscita = () => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.mp4')) : []);
  if (!await aspetta(() => uscita().length, 4000)) { await p.keyboard.press('Escape'); await usa(p, 'copia'); }
  expect(await aspetta(() => uscita().length, 60000), 'la copia non è uscita').toBeTruthy();
  await dormi(1000);
  expect(statSync(join(dir, uscita()[0])).size).toBeLessThanOrEqual(statSync(file).size * 1.02);
});
