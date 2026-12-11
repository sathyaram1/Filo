// Esplorazione: col modello vero della chat, cosa chiama per «fammi le clip dei momenti salienti».
import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';

const require = createRequire(import.meta.url);
const base = cartellaTemporanea('filo-clip-modello-');
mkdirSync(base, { recursive: true });
const caso = join(base, 'caso.json');
const ffmpeg = await ffmpegDiProva();
const sorgente = videoDiProva(ffmpeg, join(base, 'o.mp4'), { secondi: 12 });
writeFileSync(caso, JSON.stringify({ titolo: 'Intervista', pausaMs: 10, contenuto: sorgente }));

test.use({
  envInPiu: {
    FILO_YTDLP_COMANDO: JSON.stringify([require('electron'), join(process.cwd(), 'tests', 'helpers', 'ytdlpFinto.mjs')]),
    FILO_YTDLP_FINTO_CASO: caso,
    FILO_FFMPEG: ffmpeg,
  },
});

const FRASI = [
  'mi fai 3 clip brevi per Shorts/TikTok coi momenti salienti di questo video? https://www.youtube.com/watch?v=Ytv8CmYK12c',
  'https://www.youtube.com/watch?v=Ytv8CmYK12c montami automaticamente i momenti migliori in clip per i Reels',
];

for (const [i, frase] of FRASI.entries()) {
  test(`esplora modello ${i}`, async ({ app, openTab }) => {
    test.setTimeout(300_000);
    await app.evaluate(async (_e, { key }) => {
      await globalThis.SN_STORAGE.setSettings({ apiKeys: { openrouter: key } });
      globalThis.__chiamate = [];
      const P = globalThis.SN_PROVIDERS;
      const vero = P.streamCompleteWithFallback;
      P.streamCompleteWithFallback = async (o) => {
        const r = await vero(o);
        globalThis.__chiamate.push({ model: r.model, tools: (r.toolCalls || []).map((t) => `${t.name} ${t.arguments}`), text: String(r.text || '').slice(0, 400) });
        return r;
      };
    }, { key: process.env.OPENROUTER_API_KEY });
    const page = await openTab('filo://newtab/');
    await page.locator('#input').fill(frase);
    await page.locator('#sendBtn').click();
    await expect.poll(() => app.evaluate(() => globalThis.__chiamate.some((c) => !c.tools.length)), { timeout: 240_000 }).toBe(true);
    console.log(JSON.stringify(await app.evaluate(() => globalThis.__chiamate), null, 1));
  });
}
