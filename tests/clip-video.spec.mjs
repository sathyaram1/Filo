// #3076 — «fammi le clip per Shorts da questo video»: dalla chat i momenti scelti diventano file MP4 verticali nei
// Download, una riga per clip, e «Riprova» su una clip fallita la ritaglia. yt-dlp è finto (consegna un video vero),
// ffmpeg è vero (tests/helpers/ffmpegDiProva.mjs). Logica e taglio: tests/unit/clipVideo.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva, comeE } from './helpers/ffmpegDiProva.mjs';

const require = createRequire(import.meta.url);
const SHOTS = join(process.cwd(), 'tests', '.shots');
const URL_SEGNALATO = 'https://www.youtube.com/watch?v=Ytv8CmYK12c';
const base = cartellaTemporanea('filo-clip-spec-');
mkdirSync(base, { recursive: true });
const caso = join(base, 'caso.json');
const ilCaso = (c) => writeFileSync(caso, JSON.stringify(c));
const ffmpeg = await ffmpegDiProva();
const sorgente = videoDiProva(ffmpeg, join(base, 'sorgente.mp4'), { secondi: 12 });

test.use({
  envInPiu: {
    FILO_YTDLP_COMANDO: JSON.stringify([require('electron'), join(process.cwd(), 'tests', 'helpers', 'ytdlpFinto.mjs')]),
    FILO_YTDLP_FINTO_CASO: caso,
    FILO_FFMPEG: ffmpeg,
  },
});
test.beforeAll(() => { mkdirSync(SHOTS, { recursive: true }); });
test.afterAll(() => { togliCartella(base); });

// Il modello della chat chiama web(ritaglia) coi momenti dati, poi racconta l'esito: i file o il perché.
async function chatCheTaglia(app, pezzi) {
  await app.evaluate(async (_e, { url, pezzi }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
    });
    globalThis.__esiti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const b = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultima = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultima + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) {
        return { ...b, text: '', toolCalls: [{ id: `c${ultima}`, name: 'web', arguments: JSON.stringify({ azione: 'ritaglia', url, pezzi }) }], finishReason: 'tool_calls' };
      }
      globalThis.__esiti.push(...esiti);
      const file = [...esiti.join('\n').matchAll(/«([^»]+\.mp4)»/g)].map((m) => m[1]);
      const testo = file.length ? `Clip pronte: ${file.join(', ')}` : 'Le clip non sono riuscite.';
      try { onDelta && onDelta(testo); } catch (_) {}
      return { ...b, text: testo, toolCalls: [], finishReason: 'stop' };
    };
  }, { url: URL_SEGNALATO, pezzi });
}

async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

test('dalla chat due momenti diventano due clip verticali nei Download, ognuna con la sua riga', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  ilCaso({ titolo: 'Video della segnalazione', pausaMs: 20, contenuto: sorgente });
  await chatCheTaglia(app, ['0:01-0:04 L\'inizio', '0:06-0:09 Il colpo di scena']);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const page = await openTab('filo://newtab/');
  const partito = Date.now();
  await chiedi(page, `fammi due clip per Shorts da ${URL_SEGNALATO}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Clip pronte: L\'inizio.mp4, Il colpo di scena.mp4' })).toBeVisible({ timeout: 90_000 });
  // L'attesa si misura: scaricamento finto più due tagli veri.
  test.info().annotations.push({ type: 'attesa', description: `clip pronte in ${Date.now() - partito} ms` });

  for (const nome of ['L\'inizio.mp4', 'Il colpo di scena.mp4']) {
    const v = comeE(ffmpeg, join(dir, nome));
    expect([v.larghezza, v.altezza]).toEqual([1080, 1920]);
    expect(Math.abs(v.secondi - 3)).toBeLessThan(0.3);
  }
  const esito = (await app.evaluate(() => globalThis.__esiti)).join('\n');
  expect(esito).toContain('verticali 9:16');
  expect(esito).toContain('«L\'inizio.mp4», da 0:01 a 0:04');
  expect(esito).toContain('«Il colpo di scena.mp4», da 0:06 a 0:09');

  const dl = await openTab('filo://downloads/downloads.html');
  for (const nome of ['L\'inizio.mp4', 'Il colpo di scena.mp4']) {
    await expect(dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: nome }) })).toBeVisible();
  }
  await dl.screenshot({ path: join(SHOTS, 'clip-video-download.png') });
  expect(existsSync(join(dir, 'L\'inizio.mp4'))).toBe(true);
});

test('una clip che non è riuscita si rifà con «Riprova» dalla pagina Download, coi suoi tempi', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  ilCaso({ errore: 'Video unavailable' });
  await chatCheTaglia(app, ['0:02-0:05 Da rifare']);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const page = await openTab('filo://newtab/');
  await chiedi(page, `una clip da ${URL_SEGNALATO}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Le clip non sono riuscite.' })).toBeVisible({ timeout: 60_000 });
  expect((await app.evaluate(() => globalThis.__esiti)).join('\n')).toMatch(/non è disponibile/);

  const dl = await openTab('filo://downloads/downloads.html');
  const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'Da rifare.mp4' }) });
  await expect(riga).toContainText('non è disponibile');
  await dl.screenshot({ path: join(SHOTS, 'clip-video-fallita.png') });
  ilCaso({ titolo: 'Video della segnalazione', pausaMs: 20, contenuto: sorgente });
  await riga.getByRole('button', { name: 'Riprova' }).click();
  await expect.poll(() => existsSync(join(dir, 'Da rifare.mp4')), { timeout: 60_000 }).toBe(true);
  await expect(dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'Da rifare.mp4' }) })).toHaveCount(1);
  const v = comeE(ffmpeg, join(dir, 'Da rifare.mp4'));
  expect([v.larghezza, v.altezza]).toEqual([1080, 1920]);
  expect(Math.abs(v.secondi - 3)).toBeLessThan(0.3);
});
