// Sola esplorazione: il prima e il dopo su main, senza aiuti del ramo. Esce nel commit della critica.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

const base = cartellaInCasa('filo-test-am-');
const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });
const dormi = (ms) => new Promise((r) => setTimeout(r, ms));
const ff = (...a) => execFileSync('/usr/bin/ffmpeg', ['-loglevel', 'error', '-y', ...a]);
test.use({ envInPiu: { FILO_FFMPEG: '/usr/bin/ffmpeg' } });

async function apri(app, openTab, file) {
  await app.evaluate(async (_e, url) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
    });
    const b = (attempts) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ ...b(attempts), text: JSON.stringify({ text: '', actions: [] }) });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages }) => (messages.some((m) => m.role === 'tool')
      ? { ...b(attempts), text: 'Ecco.', toolCalls: [], finishReason: 'stop' }
      : { ...b(attempts), text: '', toolCalls: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url }) }], finishReason: 'tool_calls' });
  }, pathToFileURL(file).href);
  const home = await openTab('filo://newtab/');
  await home.locator('#input').click();
  await home.keyboard.insertText(`apri ${file}`);
  await home.keyboard.press('Enter');
  for (let i = 0; i < 100; i += 1) {
    const w = app.windows().find((x) => x.url() === pathToFileURL(file).href);
    if (w) return w;
    const s = home.locator('button', { hasText: 'Aprire il file' }).last();
    if (await s.isVisible().catch(() => false)) await s.click({ timeout: 1000 }).catch(() => {});
    await dormi(200);
  }
  throw new Error('non aperto');
}

test('r12: memo audio dal computer', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const f = join(base, 'memo.mp4');
  ff('-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '30', '-c:a', 'aac', f);
  const p = await apri(app, openTab, f);
  await dormi(6000);
  await p.screenshot({ path: join(SHOTS, 'am-audio.png') });
  expect(await p.evaluate(() => document.querySelector('video').currentTime)).toBeGreaterThan(1);
});

test('r12: video dal computer, com’è a schermo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const f = join(base, 'saggio.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=25', '-f', 'lavfi', '-i', 'sine', '-t', '60', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f);
  const p = await apri(app, openTab, f);
  await dormi(3000);
  await p.mouse.move(400, 300); await p.mouse.move(420, 310);
  await dormi(500);
  await p.screenshot({ path: join(SHOTS, 'am-video.png') });
});

test('r12: video aperto dietro resta fermo', async ({ app }) => {
  test.setTimeout(90_000);
  const f = join(base, 'dietro.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine', '-t', '60', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f);
  const s = createServer((q, r) => { if (q.url === '/corso') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<a href="/d.mp4">x</a>'); } else { const b = readFileSync(f); r.writeHead(200, { 'content-type': 'video/mp4', 'content-length': b.length }); r.end(b); } });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const u = `http://127.0.0.1:${s.address().port}`;
  await app.evaluate(({ BrowserWindow }, x) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(x, {}); }, `${u}/corso`);
  await dormi(3000);
  await app.windows().find((w) => w.url() === `${u}/corso`).locator('a').click({ button: 'middle' });
  await dormi(5000);
  const p = app.windows().find((w) => w.url() === `${u}/d.mp4`);
  expect(await p.evaluate(() => { const v = document.querySelector('video'); return [v.paused, v.currentTime > 0.5]; })).toEqual([true, false]);
  s.close();
});
