// Verifica #3076.1, giro 1: clip da un video salvato con «Salva video come…» e due momenti in una riga.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';

const require = createRequire(import.meta.url);
const URL_SEGNALATO = 'https://www.youtube.com/watch?v=Ytv8CmYK12c';
const base = cartellaTemporanea('filo-verifica-30761-');
mkdirSync(base, { recursive: true });
const caso = join(base, 'caso.json');
const ilCaso = (c) => writeFileSync(caso, JSON.stringify(c));
const ffmpeg = await ffmpegDiProva();
const sorgente = videoDiProva(ffmpeg, join(base, 'sorgente.mp4'), { secondi: 12 });
const videoDelComputer = join(base, 'Il mio video.mp4');
copyFileSync(sorgente, videoDelComputer);

test.use({
  envInPiu: {
    FILO_YTDLP_COMANDO: JSON.stringify([require('electron'), join(process.cwd(), 'tests', 'helpers', 'ytdlpFinto.mjs')]),
    FILO_YTDLP_FINTO_CASO: caso,
    FILO_FFMPEG: ffmpeg,
  },
});
test.afterAll(() => { togliCartella(base); });

// Il modello finto chiama web(ritaglia): `dove` fisso, o `daContesto` per prendere il nome del file che vede nel contesto.
async function chatCheTaglia(app, pezzi, dove) {
  await app.evaluate(async (_e, { dove, pezzi }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
    });
    globalThis.__esiti = [];
    globalThis.__contesto = '';
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const b = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultima = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultima + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) {
        const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
        globalThis.__contesto = tutto;
        let arg = dove;
        if (dove.daContesto) {
          const m = /scaricamento «([^»]+\.mp4)»/.exec(tutto);
          arg = { url: m ? m[1] : '' };
        }
        return { ...b, text: '', toolCalls: [{ id: `c${ultima}`, name: 'web', arguments: JSON.stringify({ azione: 'ritaglia', ...arg, pezzi }) }], finishReason: 'tool_calls' };
      }
      globalThis.__esiti.push(...esiti);
      const file = [...esiti.join('\n').matchAll(/«([^»]+\.mp4)»/g)].map((m) => m[1]);
      const testo = file.length ? `Clip pronte: ${file.join(', ')}` : 'Le clip non sono riuscite.';
      try { onDelta && onDelta(testo); } catch (_) {}
      return { ...b, text: testo, toolCalls: [], finishReason: 'stop' };
    };
  }, { dove, pezzi });
}

async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

test('r1 un video appena salvato con «Salva video come…» diventa una clip chiedendo «fammi le clip di quel video»', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  ilCaso({ titolo: 'Video salvato', pausaMs: 20, contenuto: sorgente });
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const page = await openTab('filo://newtab/');
  // La voce che «Salva video come…» lascia nei Download a video arrivato: stessa via, stesso file nella cartella.
  const salvato = await app.evaluate(async (_e, { url, dir, sorgente }) => {
    const rq = process.mainModule.require;
    const P = rq('node:path');
    const D = rq(P.join(process.cwd(), 'src/main/services/downloads.js'));
    const v = D.beginManual({ url, filename: 'Video salvato.mp4', totalBytes: 0, scope: '', via: 'streaming' });
    const finale = P.join(dir, 'Video salvato.mp4');
    rq('node:fs').mkdirSync(dir, { recursive: true });
    rq('node:fs').copyFileSync(sorgente, finale);
    const peso = rq('node:fs').statSync(finale).size;
    v.progress(peso, peso);
    v.done(finale);
    await new Promise((r) => setTimeout(r, 500));
    return finale;
  }, { url: URL_SEGNALATO, dir, sorgente });
  expect(existsSync(join(dir, 'Video salvato.mp4')), JSON.stringify(salvato)).toBe(true);
  // Da qui il video sul computer basta: se Filo provasse a riscaricarlo, il programma finto direbbe che non c'è.
  ilCaso({ errore: 'Video unavailable' });

  await chatCheTaglia(app, ['0:01-0:04 Da quello salvato'], { daContesto: true });
  await chiedi(page, 'fammi una clip da 0:01 a 0:04 di quel video');
  await expect(page.locator('.dash-bubble-filo').last()).toContainText(/Clip pronte|non sono riuscite/, { timeout: 90_000 });
  const contesto = await app.evaluate(() => globalThis.__contesto);
  const esiti = (await app.evaluate(() => globalThis.__esiti)).join('\n');
  test.info().annotations.push({ type: 'contesto ha il nome', description: String(/Video salvato\.mp4/.test(contesto)) });
  test.info().annotations.push({ type: 'contesto ha la cartella', description: String(contesto.includes(dir)) });
  test.info().annotations.push({ type: 'esito', description: esiti.slice(0, 400) });
  console.log('ESPLORA', JSON.stringify(test.info().annotations), (/scaricamento «[^»]*»[^\n]*/.exec(contesto) || [''])[0]);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Clip pronte: Da quello salvato.mp4' })).toBeVisible();
  expect(existsSync(join(dir, 'Da quello salvato.mp4'))).toBe(true);
});

test('r2 due momenti scritti nella stessa riga con la virgola diventano due clip, non una col secondo come titolo', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  ilCaso({ errore: 'Video unavailable' });
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  await chatCheTaglia(app, ['0:01-0:03, 0:05-0:08'], { url: videoDelComputer });
  const page = await openTab('filo://newtab/');
  await chiedi(page, `fammi due clip, da 0:01 a 0:03 e da 0:05 a 0:08, di ${videoDelComputer}`);
  await expect(page.locator('.dash-bubble-filo').last()).toContainText(/Clip pronte|non sono riuscite/, { timeout: 90_000 });
  const esiti = (await app.evaluate(() => globalThis.__esiti)).join('\n');
  test.info().annotations.push({ type: 'esito', description: esiti.slice(0, 600) });
  expect(existsSync(join(dir, '0:05-0:08.mp4')) || existsSync(join(dir, '0_05-0_08.mp4')) || /0.05-0.08\.mp4/.test(esiti), 'il secondo momento non è diventato il titolo del primo').toBe(false);
  expect(esiti.match(/«[^»]+\.mp4»/g) || [], 'due clip').toHaveLength(2);
});
