// Giro 1, rilievo 6: su un video verticale lungo l'inizio di un pezzo corto si prende e si sposta dalla barra.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon, box, classe, dormi, ff, mostra, nodi } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const file = join(cartellaInCasa('filo-test-r6-'), 'saggio.mp4');
ff(ffmpeg, '-f', 'lavfi', '-i', 'testsrc=size=202x360:rate=5', '-t', '600', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file);

test('r6: i due segni di un pezzo di 10 secondi si prendono ognuno per sé', async ({ app }) => {
  test.setTimeout(90_000);
  const p = await apriCon(app, file);
  await dormi(1500);
  await p.keyboard.press(' ');
  for (let i = 0; i < 20; i += 1) await p.keyboard.press('l');
  for (const k of ['r', 'l', 'r', ' ']) { await p.keyboard.press(k); await dormi(200); }
  await mostra(p);
  const segni = async () => { const o = []; for (const n of (await nodi(p)).filter(classe('lv-segno'))) o.push(await box(p, n)); return o; };
  const [da, a] = await segni();
  await p.mouse.move(da.cx, da.cy);
  await p.mouse.down();
  await p.mouse.move(da.cx - 30, da.cy, { steps: 5 });
  await p.mouse.up();
  await dormi(300);
  const dopo = await segni();
  expect(Math.round(dopo[0].cx), 'l’inizio non si è spostato').toBeLessThan(Math.round(da.cx) - 20);
  expect(Math.round(dopo[1].cx), 'si è spostata la fine').toBe(Math.round(a.cx));
});
