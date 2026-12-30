// Giro 5, rilievo 1: «Dall’inizio» resta dov'è mentre il mouse ci arriva.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon, aspetta, box, dormi, nodi, video } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const file = videoDiProva(ffmpeg, join(cartellaInCasa('filo-test-g5a-'), 'saggio.mp4'), { secondi: 180, w: 1280, h: 720 });
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

const dallInizio = async (p) => { for (const n of await nodi(p)) if (n.tag === 'button' && /Dall.inizio/.test(n.testo)) { const b = await box(p, n); if (b) return b; } return null; };

test('r11:dopo la ripresa, un clic su «Dall’inizio» dove si vede riporta all’inizio', async ({ app }) => {
  test.setTimeout(90_000);
  let p = await apriCon(app, file);
  await dormi(800);
  await p.keyboard.press(' ');
  for (let i = 0; i < 9; i += 1) await p.keyboard.press('l');
  await dormi(6000);
  await app.evaluate(({ BrowserWindow }) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; T.closeTab(T.activeId); });
  await dormi(600);
  p = await apriCon(app, file);
  const prima = await aspetta(() => dallInizio(p));
  // I comandi spariscono dopo due secondi e l'avviso scende al loro posto.
  await aspetta(async () => { const b = await dallInizio(p); return b && Math.abs(b.y - prima.y) > 5; }, 4000);
  const b = await dallInizio(p);
  await p.mouse.move(b.cx + 150, b.cy - 150);
  await p.mouse.move(b.cx, b.cy, { steps: 8 });
  await dormi(150);
  await p.mouse.click(b.cx, b.cy);
  await dormi(500);
  expect((await video(p)).t, `l’avviso era a ${Math.round(b.y)}, adesso a ${Math.round((await dallInizio(p))?.y || 0)}`).toBeLessThan(10);
});
