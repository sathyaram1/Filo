// #1815 — «Trascrivi» su un video in streaming (un <video> che legge da MediaSource): su YouTube i sottotitoli della
// pagina, altrove l'audio preso da yt-dlp come «Salva video come…», e se non si può l'avviso dice cosa fare. yt-dlp è
// quello finto delle prove (tests/helpers/ytdlpFinto.mjs); YouTube è finto, in https sotto www.youtube.com.

import { test as base, expect } from './fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import { menuDi } from './helpers/menuContestuale.mjs';
import { statoDi } from './helpers/riquadri.mjs';
import { certificato } from './helpers/immagineFirmata.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const cartella = cartellaTemporanea('filo-trascrivi-streaming-');
const caso = join(cartella, 'caso.json');
const registro = join(cartella, 'registro.jsonl');
const audioFinto = join(cartella, 'audio.wav');
const ilCaso = (c) => writeFileSync(caso, JSON.stringify(c));
const chiamateYtdlp = () => (existsSync(registro) ? readFileSync(registro, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)).filter((r) => r.argv) : []);

base.use({
  envInPiu: {
    FILO_YTDLP_COMANDO: JSON.stringify([require('electron'), join(process.cwd(), 'tests', 'helpers', 'ytdlpFinto.mjs')]),
    FILO_YTDLP_FINTO_CASO: caso,
    FILO_YTDLP_FINTO_REGISTRO: registro,
  },
  hostInPiu: ['www.youtube.com'],
  // In https Chromium passerebbe dal proxy dell'ambiente, che il server locale non lo raggiunge.
  argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'],
});

function wav(secondi) {
  const sr = 8000;
  const n = Math.round(sr * secondi);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const ID = 'paneInCasa1';
const lettore = {
  playabilityStatus: { status: 'OK' },
  videoDetails: { videoId: ID, title: 'Il pane in casa' },
  captions: { playerCaptionsTracklistRenderer: { captionTracks: [
    { baseUrl: `/api/timedtext?v=${ID}&lang=it&kind=asr`, languageCode: 'it', kind: 'asr', name: { simpleText: 'Italiano (generati automaticamente)' } },
  ] } },
};
// La pagina del video: il lettore legge da un MediaSource, come quello vero.
const PAGINA_YT = `<!doctype html><html><head><meta charset="utf-8"><title>Il pane in casa - YouTube</title></head>
<body style="font:14px sans-serif;padding:20px"><div id="movie_player" style="width:480px;height:270px;background:#222">
<video id="v" width="480" height="270"></video></div>
<script>var ytInitialPlayerResponse = ${JSON.stringify(lettore)};
document.getElementById('v').src = URL.createObjectURL(new MediaSource());</script></body></html>`;
const TRACCIA = JSON.stringify({ events: [
  { tStartMs: 0, segs: [{ utf8: 'ciao a tutti, oggi facciamo il pane' }] },
  { tStartMs: 4000, segs: [{ utf8: 'e vi dico subito che il segreto del pane è la biga' }] },
] });

const test = base.extend({
  youtube: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: 'www.youtube.com', usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      const u = new URL(req.url, 'https://www.youtube.com');
      if (u.pathname === '/watch') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(PAGINA_YT); return; }
      if (u.pathname === '/api/timedtext' && u.searchParams.get('fmt') === 'json3') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(TRACCIA); return; }
      res.writeHead(404); res.end();
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    await use({ url: (p) => `https://www.youtube.com:${srv.address().port}${p}` });
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

test.beforeAll(() => { mkdirSync(cartella, { recursive: true }); writeFileSync(audioFinto, wav(5)); });
test.afterAll(() => { togliCartella(cartella); });
test.beforeEach(() => { writeFileSync(registro, ''); });

// Il modello della dettatura è finto: «PEZZO-n» al pezzo n. Le domande del riquadro ricevono «RISPOSTA-DOMANDA».
async function trascrittoreFinto(app) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.__pezzi = [];
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64 }) => {
      const secondi = (Buffer.from(String(audioBase64 || ''), 'base64').length - 44) / 32000;
      return { text: ` PEZZO-${globalThis.__pezzi.push({ secondi })} `, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
  });
}

const PAGINA = `<!doctype html><html><head><title>Un video a segmenti</title></head><body style="padding:24px">
  <video id="v" width="480" height="270" style="background:#222"></video>
  <script>document.getElementById('v').src = URL.createObjectURL(new MediaSource());</script></body></html>`;

async function trascriviDalMenu(page) {
  await expect.poll(() => page.evaluate(() => document.getElementById('v').src.startsWith('blob:'))).toBe(true);
  await page.locator('#v').click({ button: 'right', position: { x: 40, y: 40 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await expect(menu.principale).toContainText('Trascrivi', { useInnerText: true });
  await menu.scegli('Trascrivi');
}

const testoDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup-body'))?.testo || '';

test('un video in streaming: «Trascrivi» prende l\'audio come «Salva video come…» e lo trascrive, senza lasciare file', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  ilCaso({ contenuto: audioFinto, pausaMs: 150, passi: 6 });
  await trascrittoreFinto(app);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = existsSync(dir) ? readdirSync(dir) : [];
  const page = await testServer.openReady(openTab, PAGINA);
  await trascriviDalMenu(page);
  // Mentre scende si vede a che punto è.
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 20_000 }).toMatch(/Prendo l'audio dal sito|PEZZO-1/);
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-1');
  const ytdlp = chiamateYtdlp();
  expect(ytdlp.length).toBe(1);
  expect(ytdlp[0].argv, 'solo l\'audio').toContain('ba[ext=m4a]/ba/b');
  expect(ytdlp[0].argv[ytdlp[0].argv.length - 1]).toBe(page.url());
  const pezzi = await app.evaluate(() => globalThis.__pezzi);
  expect(Math.abs(pezzi.reduce((s, p) => s + p.secondi, 0) - 5)).toBeLessThan(0.1);
  // Il file serviva solo a trascrivere: fra i Download non resta niente.
  expect(existsSync(dir) ? readdirSync(dir) : []).toEqual(prima);
});

test('un video in streaming che yt-dlp non sa prendere: l\'avviso dice perché e cosa fare, e niente va al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  ilCaso({ errore: 'Unsupported URL: http://127.0.0.1/' });
  await trascrittoreFinto(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await trascriviDalMenu(page);
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 30_000 }).toMatch(/Non ho potuto prendere l'audio di questo video[\s\S]*chiedi a Filo di leggerla/);
  expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(0);
});

test('su YouTube «Trascrivi» mostra i sottotitoli della pagina, senza scaricare né chiamare il modello', async ({ app, openTab, youtube }) => {
  test.setTimeout(60_000);
  ilCaso({ contenuto: audioFinto });
  await trascrittoreFinto(app);
  const page = await openTab(youtube.url(`/watch?v=${ID}`));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 15_000 });
  await trascriviDalMenu(page);
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 30_000 }).toContain('il segreto del pane è la biga');
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup-meta'))?.testo || '', { timeout: 10_000 }).toMatch(/sottotitoli generati da YouTube/);
  expect(chiamateYtdlp().length).toBe(0);
  expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(0);
});

// La chat: chiede web(trascrivi) con l'indirizzo che l'utente ha scritto e tiene l'esito dello strumento.
async function chatFinta(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' } });
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._ricordate.clear();
    globalThis.__esiti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultima = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultima + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) {
        const url = (/https:\/\/\S+/.exec(String(messages[ultima]?.content || '')) || [''])[0];
        return { ...base, text: '', toolCalls: [{ id: `t${ultima}`, name: 'web', arguments: JSON.stringify({ azione: 'trascrivi', url }) }], finishReason: 'tool_calls' };
      }
      globalThis.__esiti.push(esiti.join('\n'));
      try { onDelta && onDelta('FATTO'); } catch (_) {}
      return { ...base, text: 'FATTO', toolCalls: [], finishReason: 'stop' };
    };
  });
}

async function esitoDellaChat(app, page, testo) {
  const prima = (await app.evaluate(() => globalThis.__esiti || [])).length;
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect.poll(async () => (await app.evaluate(() => globalThis.__esiti)).length, { timeout: 60_000 }).toBe(prima + 1);
  return (await app.evaluate(() => globalThis.__esiti))[prima];
}

test('in chat: un sito di video prende l\'audio con yt-dlp, YouTube dà i sottotitoli', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  ilCaso({ contenuto: audioFinto });
  await trascrittoreFinto(app);
  await chatFinta(app);
  const chat = await openTab('filo://newtab/');

  let esito = await esitoDellaChat(app, chat, 'trascrivi https://vimeo.com/123456789');
  expect(esito).toMatch(/PEZZO-1/);
  expect(chiamateYtdlp().map((c) => c.argv[c.argv.length - 1])).toEqual(['https://vimeo.com/123456789']);

  // YouTube dalla rete: la pagina del video e la sua traccia, finte nel main.
  await app.evaluate((_e, { pagina, traccia }) => {
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._dip.scarica = async (u) => {
      const h = new URL(u);
      if (h.hostname === 'www.youtube.com' && h.pathname === '/watch') return new Response(pagina, { headers: { 'content-type': 'text/html' } });
      if (h.hostname === 'www.youtube.com' && h.pathname === '/api/timedtext') return new Response(traccia, { headers: { 'content-type': 'application/json' } });
      return new Response('', { status: 404 });
    };
  }, { pagina: PAGINA_YT, traccia: TRACCIA });
  const pezzi = await app.evaluate(() => globalThis.__pezzi.length);
  esito = await esitoDellaChat(app, chat, `trascrivi https://www.youtube.com/watch?v=${ID}`);
  expect(esito).toContain('il segreto del pane è la biga');
  expect(esito).toMatch(/sottotitoli/);
  expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(pezzi);
  expect(chiamateYtdlp().length).toBe(1);
});
