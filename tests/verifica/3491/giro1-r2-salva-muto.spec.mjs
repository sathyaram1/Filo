// Giro 1, rilievo 2: premuto «Salva», chi guarda il video deve sapere che la clip c'è (o perché non c'è).
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon, aspetta, box, classe, dormi, mostra, nodi, scritte, trova, usa } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const file = videoDiProva(ffmpeg, join(cartellaInCasa('filo-test-r2-'), 'saggio.mp4'), { secondi: 60, w: 640, h: 360 });
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

const salva = (n) => n.tag === 'button' && n.testo === 'Salva';
const DICE = /salvat|salvo|nei download|\d+ ?%|troppo|riprova/i;

test('r2: salvato un pezzo, il lettore lo dice', async ({ app }) => {
  test.setTimeout(90_000);
  const p = await apriCon(app, file);
  await dormi(1500);
  await p.keyboard.press(' ');
  await usa(p, 'pezzo');
  await dormi(1200);
  const b = await trova(p, salva);
  await p.mouse.click(b.cx, b.cy);
  const detto = await aspetta(async () => (await scritte(p)).some((t) => DICE.test(t)), 15000);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  expect(await aspetta(() => existsSync(dir) && readdirSync(dir).some((f) => f.endsWith('.mp4'))), 'la clip non è nei Download').toBe(true);
  expect(detto && await aspetta(async () => (await scritte(p)).some((t) => /^Salvato/.test(t))), 'la clip è salvata, ma sul video non lo dice niente').toBe(true);
});

test('r2: un pezzo cortissimo si salva o si dice perché no', async ({ app }) => {
  test.setTimeout(90_000);
  const p = await apriCon(app, file);
  await dormi(1500);
  await p.keyboard.press(' ');
  for (const k of ['l', 'r', 'l', 'r', ' ']) { await p.keyboard.press(k); await dormi(200); }
  await mostra(p);
  const segni = [];
  for (const n of (await nodi(p)).filter(classe('lv-segno'))) segni.push(await box(p, n));
  await p.mouse.move(segni[1].cx, segni[1].cy);
  await p.mouse.down();
  await p.mouse.move(segni[0].cx - 60, segni[0].cy, { steps: 6 });
  await p.mouse.up();
  await usa(p, 'pezzo');
  await dormi(1200);
  const b = await trova(p, salva);
  await p.mouse.click(b.cx, b.cy);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const esito = await aspetta(async () => (existsSync(dir) && readdirSync(dir).some((f) => f.endsWith('.mp4'))) || (await scritte(p)).some((t) => /cort|almeno|secondi|non sono riuscito/i.test(t)), 12000);
  expect(esito, 'né la clip né una frase').toBe(true);
});
