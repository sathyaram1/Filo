// Giro 7, rilievo 1: nel lettore video un'icona trascinata su un'altra le dà il suo posto, come negli altri lettori.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon, apriPiu, conClasse, icona, mostra, riquadro } from '../../helpers/lettoreVideo.mjs';

const ffmpeg = await ffmpegDiProva();
const file = videoDiProva(ffmpeg, join(cartellaInCasa('filo-test-g7-'), 'saggio.mp4'), { secondi: 30, w: 640, h: 360 });
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

const TUTTI = ['ripeti', 'velocita', 'fotogramma', 'pezzo', 'specchia', 'ruota', 'intero', 'mobile', 'copia', 'condividi'];

async function colonna(p) {
  await mostra(p);
  const c = await riquadro(p, conClasse('cs-colonna'));
  const dentro = [];
  for (const id of TUTTI) { const b = await riquadro(p, icona(id)); if (b && b.x >= c.x) dentro.push([b.y, id]); }
  return dentro.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join(' ');
}

async function trascina(p, da, a) {
  const [x, y] = [await riquadro(p, icona(da)), await riquadro(p, icona(a))];
  await p.mouse.move(x.cx, x.cy);
  await p.mouse.down();
  await p.mouse.move(x.cx - 8, x.cy + 6, { steps: 3 });
  await p.mouse.move(y.cx, y.cy, { steps: 10 });
  await p.waitForTimeout(150);
  await p.mouse.up();
}

test('r1: un’icona della colonna trascinata su un’altra si scambia di posto con lei', async ({ app }) => {
  test.setTimeout(60_000);
  const p = await apriCon(app, file);
  await p.keyboard.press(' ');
  expect(await colonna(p)).toBe('ripeti velocita fotogramma pezzo');
  await trascina(p, 'velocita', 'fotogramma');
  await expect.poll(() => colonna(p), { timeout: 5000 }).toBe('ripeti fotogramma velocita pezzo');
});

test('r1: uno strumento del «+» trascinato su un’icona della colonna ne prende il posto', async ({ app }) => {
  test.setTimeout(60_000);
  const p = await apriCon(app, file);
  await p.keyboard.press(' ');
  await apriPiu(p);
  await trascina(p, 'specchia', 'fotogramma');
  await expect.poll(() => colonna(p), { timeout: 5000 }).toBe('ripeti velocita specchia pezzo');
});
