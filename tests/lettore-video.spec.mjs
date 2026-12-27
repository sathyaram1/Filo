// #3491 — il lettore dei file video: ripeti un pezzo, tienilo, salvalo, ritrova il punto; un formato che la scheda non
// mostra si vede lo stesso; la chat lo comanda. I comandi stanno in un'ombra chiusa: si usano da tastiera e coi clic veri.

import { test, expect } from './fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { chatAccanto } from './helpers/chatAccanto.mjs';
import { ffmpegDiProva, videoDiProva, comeE } from './helpers/ffmpegDiProva.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });
const ffmpeg = await ffmpegDiProva();
const base = cartellaInCasa('filo-test-lettore-');
const saggio = videoDiProva(ffmpeg, join(base, 'saggio.mp4'), { secondi: 180, w: 320, h: 180 });
const vecchio = join(base, 'vecchio.avi');
execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', saggio, '-t', '30', '-c:v', 'mpeg4', '-c:a', 'libmp3lame', vecchio], { stdio: 'ignore' });
const impronta = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');

test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

// Lasciato sulla home, come da una cartella del sistema.
async function lasciaSullaHome(app, file) {
  let home = null;
  await expect.poll(() => Boolean(home = app.windows().find((w) => w.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await expect(home.locator('#input')).toBeVisible();
  const s = await home.context().newCDPSession(home);
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 120, y: 120, data: { items: [], files: [file], dragOperationsMask: 1 } });
}
async function pagina(app, fine) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => w.url().endsWith(fine))), { timeout: 15_000 }).toBe(true);
  return p;
}
const video = (p) => p.evaluate(() => { const v = document.querySelector('video'); return { t: v.currentTime, durata: v.duration, fermo: v.paused, velocita: v.playbackRate, largo: v.videoWidth, alto: innerHeight }; });
const chiudiScheda = (app) => app.evaluate(({ BrowserWindow }) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; T.closeTab(T.activeId); });

test('un pezzo si ripete rallentato, si salva da solo, e riaprendo il video si ritrova tutto', async ({ app }) => {
  test.setTimeout(120_000);
  const prima = impronta(saggio);
  await lasciaSullaHome(app, saggio);
  let p = await pagina(app, 'saggio.mp4');
  await expect.poll(async () => (await video(p)).t, { timeout: 15_000 }).toBeGreaterThan(0.2);

  await p.keyboard.press(' ');
  for (let i = 0; i < 9; i++) await p.keyboard.press('l');
  await p.keyboard.press('<');
  await p.keyboard.press('r');
  const da = (await video(p)).t;
  expect(da).toBeGreaterThan(85);
  await p.keyboard.press(' ');
  await expect.poll(async () => (await video(p)).t, { timeout: 10_000 }).toBeGreaterThan(da + 1.5);
  await p.keyboard.press('r');
  // Il giro: supera la fine e torna all'inizio, più di una volta.
  let ultimo = 0; let giri = 0;
  await expect.poll(async () => { const { t } = await video(p); if (t < ultimo - 0.5) giri += 1; ultimo = t; return giri; }, { timeout: 20_000, intervals: [100] }).toBeGreaterThanOrEqual(2);
  expect((await video(p)).velocita).toBe(0.75);

  // «Salva solo questo pezzo», sopra la barra del tempo.
  await p.keyboard.press(' ');
  const { alto } = await video(p);
  await p.mouse.move(300, 200);
  await p.waitForTimeout(500);
  await p.screenshot({ path: join(SHOTS, 'lettore-video-proposta.png') });
  await p.mouse.click(80, alto - 105);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const pezzi = () => (existsSync(dir) ? readdirSync(dir).filter((f) => /^saggio .*\.mp4$/.test(f)) : []);
  await expect.poll(() => pezzi().length && comeE(ffmpeg, join(dir, pezzi()[0])).secondi, { timeout: 40_000 }).toBeGreaterThan(1);
  const clip = comeE(ffmpeg, join(dir, pezzi()[0]));
  expect(clip.secondi).toBeLessThan(6);
  expect([clip.larghezza, clip.altezza, clip.audio]).toEqual([320, 180, true]);
  expect(impronta(saggio), 'l’originale è cambiato').toBe(prima);

  await chiudiScheda(app);
  await expect.poll(() => app.windows().some((w) => w.url().endsWith('saggio.mp4'))).toBe(false);
  await lasciaSullaHome(app, saggio);
  p = await pagina(app, 'saggio.mp4');
  await expect.poll(async () => (await video(p)).t, { timeout: 15_000 }).toBeGreaterThan(da - 1);
  expect((await video(p)).velocita).toBe(0.75);
});

test('un .avi, che la scheda da sola non mostra, si vede', async ({ app }) => {
  test.setTimeout(90_000);
  await lasciaSullaHome(app, vecchio);
  const p = await pagina(app, 'vecchio.avi');
  await expect.poll(async () => { const v = await video(p); return v.largo === 320 && v.t > 0.3; }, { timeout: 40_000 }).toBe(true);
});

test('dalla casella: la chat manda il video al punto, e un minuto nella risposta si clicca', async ({ app }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const b = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const u = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(u + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      globalThis.__visto = JSON.stringify(messages[u].content);
      if (!esiti.length) return { ...b, text: '', toolCalls: [{ id: `c${u}`, name: 'web', arguments: JSON.stringify({ azione: 'video', cosa: 'vai', da: '1:30' }) }], finishReason: 'tool_calls' };
      globalThis.__esiti = esiti;
      const testo = 'Eccoli: entrano a 1:30, e di nuovo a 2:10.';
      try { onDelta && onDelta(testo); } catch (_) {}
      return { ...b, text: testo, toolCalls: [], finishReason: 'stop' };
    };
  });
  await lasciaSullaHome(app, saggio);
  const p = await pagina(app, 'saggio.mp4');
  await expect.poll(async () => (await video(p)).t, { timeout: 15_000 }).toBeGreaterThan(0.2);
  await p.keyboard.press(' ');
  const { alto } = await video(p);
  await p.mouse.move(300, 200);
  await p.waitForTimeout(400);
  await p.mouse.click(300, alto - 30);
  await p.keyboard.type('dove entrano i piccoli?');
  await p.keyboard.press('Enter');

  const chat = await chatAccanto(app);
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Eccoli' })).toBeVisible({ timeout: 30_000 });
  expect(await app.evaluate(() => globalThis.__visto)).toContain('saggio.mp4');
  expect(String(await app.evaluate(() => globalThis.__esiti))).toContain('eseguito sul video');
  await expect.poll(async () => Math.round((await video(p)).t)).toBe(90);
  await chat.screenshot({ path: join(SHOTS, 'lettore-video-chat.png') });
  await chat.locator('.dash-minuto', { hasText: '2:10' }).click();
  await expect.poll(async () => Math.round((await video(p)).t)).toBe(130);
});
