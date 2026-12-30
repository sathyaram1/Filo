// Giro 5, rilievo 2: un minuto nella risposta riguarda il video di cui si parlava, non quello che è davanti adesso.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { chatAccanto } from '../../helpers/chatAccanto.mjs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon, classe, dormi, trova, video } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const base = cartellaInCasa('filo-test-g5b-');
const saggio = videoDiProva(ffmpeg, join(base, 'saggio.mp4'), { secondi: 180, w: 640, h: 360 });
const cantiere = videoDiProva(ffmpeg, join(base, 'cantiere.mp4'), { secondi: 170, w: 640, h: 360 });
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

async function risposta(app) {
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] }));
  await modelloFinto(app, [{ text: 'I piccoli entrano a 1:30.' }]);
  const p = await apriCon(app, saggio);
  await dormi(1500);
  await p.keyboard.press(' ');
  const c = await trova(p, classe('lv-casella'));
  await p.mouse.click(c.cx, c.cy);
  await p.keyboard.insertText('dove entrano i piccoli?');
  await p.keyboard.press('Enter');
  const chat = await chatAccanto(app);
  const m = chat.locator('.dash-minuto', { hasText: '1:30' }).last();
  await expect(m).toBeVisible({ timeout: 20_000 });
  return { p, chat, m };
}

test('r2: con un altro video davanti, il minuto non sposta quell’altro', async ({ app }) => {
  test.setTimeout(90_000);
  const { m } = await risposta(app);
  const altro = await apriCon(app, cantiere);
  await dormi(1000);
  await altro.keyboard.press(' ');
  if (await m.isVisible()) await m.click();
  await dormi(1200);
  expect((await video(altro)).t).toBeLessThan(20);
});

test('r2: chiuso il video, il minuto lo riapre o lo dice', async ({ app }) => {
  test.setTimeout(90_000);
  const { chat, m } = await risposta(app);
  await app.evaluate(({ BrowserWindow }) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; T.closeTab(T.activeId); });
  await dormi(600);
  // Un minuto non più cliccabile, o la chat chiusa col suo video, vanno bene: è il clic senza effetto che non va.
  if (!(await m.isVisible().catch(() => false))) return;
  const prima = await chat.locator('body').innerText();
  await m.click();
  await dormi(1500);
  const aperto = app.windows().some((w) => w.url().endsWith('saggio.mp4'));
  expect(aperto || (await chat.locator('body').innerText()) !== prima, 'il clic non fa niente e non dice niente').toBe(true);
});
