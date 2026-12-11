// Esplorazione dei casi delle clip: yt-dlp finto che consegna un video vero, ffmpeg vero.
import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva, comeE } from '../../helpers/ffmpegDiProva.mjs';

const require = createRequire(import.meta.url);
const SHOTS = join(process.cwd(), 'tests', '.shots');
const URL_V = 'https://www.youtube.com/watch?v=Ytv8CmYK12c';
const base = cartellaTemporanea('filo-clip-verifica-');
mkdirSync(base, { recursive: true });
const caso = join(base, 'caso.json');
const ilCaso = (c) => writeFileSync(caso, JSON.stringify(c));
const ffmpeg = await ffmpegDiProva();
const orizzontale = videoDiProva(ffmpeg, join(base, 'o.mp4'), { secondi: 10 });
const verticale = videoDiProva(ffmpeg, join(base, 'v.mp4'), { secondi: 10, w: 720, h: 1280 });
const stretto = videoDiProva(ffmpeg, join(base, 's.mp4'), { secondi: 10, w: 400, h: 1280 });

test.use({
  envInPiu: {
    FILO_YTDLP_COMANDO: JSON.stringify([require('electron'), join(process.cwd(), 'tests', 'helpers', 'ytdlpFinto.mjs')]),
    FILO_YTDLP_FINTO_CASO: caso,
    FILO_FFMPEG: ffmpeg,
  },
});
test.beforeAll(() => { mkdirSync(SHOTS, { recursive: true }); });
test.afterAll(() => { togliCartella(base); });

const esegui = (app, azione, viste) => app.evaluate(async (_e, { azione, viste }) => {
  const r = await globalThis.SN_EXECUTE_FILO_ACTION(azione, viste ? { schedeViste: viste } : {});
  return { executed: r.executed, output: r.output };
}, { azione, viste });

test('momenti in una stringa sola, titoli strani e uguali', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await openTab('filo://newtab/');
  ilCaso({ titolo: 'x', pausaMs: 10, contenuto: orizzontale });
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const r = await esegui(app, { type: 'RITAGLIA_VIDEO', url: URL_V, pezzi: '0:01-0:03 A/B: perché? 🎬\n0:04-0:06 Stesso\n0:07-0:09 Stesso' });
  console.log(JSON.stringify(r, null, 1));
  console.log(readdirSync(dir));
  expect(r.output.clip.length).toBe(3);
  expect(readdirSync(dir).filter((f) => f.endsWith('.mp4')).length).toBe(3);
});

test('verticale e stretto restano 1080x1920', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await openTab('filo://newtab/');
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  for (const [nome, src] of [['Vert', verticale], ['Stretto', stretto]]) {
    ilCaso({ titolo: 'x', pausaMs: 10, contenuto: src });
    const r = await esegui(app, { type: 'RITAGLIA_VIDEO', url: URL_V, pezzi: [`0:01-0:04 ${nome}`] });
    console.log(JSON.stringify(r.output));
    const v = comeE(ffmpeg, join(dir, `${nome}.mp4`));
    console.log(nome, v);
    expect([v.larghezza, v.altezza]).toEqual([1080, 1920]);
  }
});

test('oggetti con inizio/fine, originale come stringa, numeri in secondi', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await openTab('filo://newtab/');
  ilCaso({ titolo: 'x', pausaMs: 10, contenuto: orizzontale });
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const r = await esegui(app, { type: 'RITAGLIA_VIDEO', url: URL_V, originale: 'true', pezzi: [{ inizio: 2, fine: 5, titolo: 'Obj' }, '1-3 Sec', '0:08 - 0:20 Oltre'] });
  console.log(JSON.stringify(r.output, null, 1));
  const v = comeE(ffmpeg, join(dir, 'Obj.mp4'));
  expect([v.larghezza, v.altezza]).toEqual([1280, 720]);
  expect(r.output.clip.length).toBe(3);
});

test('scheda aperta dietro nello stesso turno, poi ritaglia col suo numero', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await openTab('filo://newtab/');
  ilCaso({ titolo: 'x', pausaMs: 10, contenuto: orizzontale });
  const url = testServer.html('<!doctype html><title>Video</title><video></video>');
  const viste = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoTabs.incognito);
    return (await globalThis.SN_FILO_STATE.listTabs({ windowId: win.id })).map((t) => t.id);
  });
  const r = await app.evaluate(async (_e, { url, viste }) => {
    const a = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url, background: true }, { schedeViste: viste });
    const c = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'RITAGLIA_VIDEO', scheda: a.output.scheda, pezzi: ['0:01-0:03 DaScheda'] }, { schedeViste: viste });
    return { a: a.output, c: { executed: c.executed, output: c.output } };
  }, { url, viste });
  console.log(JSON.stringify(r, null, 1));
  expect(r.c.executed).toBe(true);
});

test('la pagina Download durante e dopo', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await openTab('filo://newtab/');
  ilCaso({ titolo: 'x', pausaMs: 400, contenuto: orizzontale });
  const dl = await openTab('filo://downloads/downloads.html');
  const p = app.evaluate(async (_e, { url }) => {
    const r = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'RITAGLIA_VIDEO', url, pezzi: ['0:01-0:03 Prima clip', '0:04-0:09 Seconda clip'] });
    return r.output;
  }, { url: URL_V });
  await expect(dl.locator('.dl-item')).toHaveCount(2, { timeout: 30_000 });
  await dl.waitForTimeout(800);
  await dl.screenshot({ path: join(SHOTS, 'verifica-3076-durante.png') });
  console.log(JSON.stringify(await p));
  await dl.waitForTimeout(500);
  await dl.screenshot({ path: join(SHOTS, 'verifica-3076-dopo.png') });
  await app.evaluate(() => globalThis.SN_STORAGE.setSettings({ theme: 'dark' }));
  await dl.waitForTimeout(500);
  await dl.screenshot({ path: join(SHOTS, 'verifica-3076-dopo-scuro.png') });
});
