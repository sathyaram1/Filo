// Esplorazione del giro 2 di #1815: video, media illeggibili, audio muto, chat su una pagina con un audio.
import { test, expect } from '../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi, paginaDelloStrato } from '../../helpers/riquadri.mjs';

function media(nome, args) {
  const dir = cartellaTemporanea('giro2-media');
  const out = join(dir, nome);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args, out]);
  return readFileSync(out);
}
const VIDEO_WEBM = () => media('v.webm', ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=5', '-f', 'lavfi', '-i', 'color=c=blue:s=160x120:d=5', '-c:v', 'libvpx', '-b:v', '50k', '-c:a', 'libopus', '-shortest']);
const VIDEO_MP4 = () => media('v.mp4', ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=5', '-f', 'lavfi', '-i', 'color=c=red:s=160x120:d=5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart']);
const MUTO_WEBM = () => media('muto.webm', ['-f', 'lavfi', '-i', 'color=c=green:s=160x120:d=5', '-c:v', 'libvpx', '-b:v', '50k']);
const AUDIO_MP3 = () => media('a.mp3', ['-f', 'lavfi', '-i', 'sine=frequency=300:duration=5', '-c:a', 'libmp3lame']);

async function trascrittoreFinto(app, risposta = null) {
  await app.evaluate(async (_e, risp) => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.__pezzi = [];
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64, format }) => {
      const byte = Buffer.from(String(audioBase64 || ''), 'base64');
      const n = globalThis.__pezzi.push({ format, byte: byte.length });
      return { text: risp === null ? ` PEZZO-${n} ` : risp, usage: { seconds: 1, costUsd: 0.0001 }, generationId: null };
    };
  }, risposta);
}

async function apriMenu(page, selettore) {
  await page.locator(selettore).click({ button: 'right', position: { x: 10, y: 10 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  return menu;
}
const testoDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup'))?.testo || '';

test('video webm e mp4: Trascrivi e Salva video come ci sono, e Trascrivi scrive il parlato', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  const webm = testServer.asset(VIDEO_WEBM(), 'video/webm');
  const mp4 = testServer.asset(VIDEO_MP4(), 'video/mp4');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <video id="w" src="${webm}" controls style="display:block;width:320px;height:180px"></video>
    <video id="m" src="${mp4}" controls style="display:block;width:320px;height:180px"></video></body></html>`);
  for (const sel of ['#w', '#m']) {
    const menu = await apriMenu(page, sel);
    console.log(sel, 'voci', await menu.nomi());
    await expect(menu.voce('Trascrivi')).toHaveCount(1);
    await menu.scegli('Trascrivi');
    await expect.poll(() => testoDelRiquadro(app, page), { timeout: 40_000 }).toMatch(/PEZZO-\d/);
    console.log(sel, 'riquadro', await testoDelRiquadro(app, page));
    await page.keyboard.press('Escape');
    await (await paginaDelloStrato(app, page)).locator('.sn-popup-close').click().catch(() => {});
  }
});

test('video senza audio, file illeggibile: il riquadro dice cosa non va', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  const muto = testServer.asset(MUTO_WEBM(), 'video/webm');
  const rotto = testServer.asset(Buffer.from('questo non è un mp3 '.repeat(500)), 'audio/mpeg');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <video id="muto" src="${muto}" controls style="display:block;width:320px;height:180px"></video>
    <audio id="rotto" src="${rotto}" controls style="display:block;width:320px"></audio></body></html>`);
  for (const sel of ['#muto', '#rotto']) {
    const menu = await apriMenu(page, sel);
    const nomi = await menu.nomi();
    console.log(sel, 'voci', nomi);
    if (!(await menu.voce('Trascrivi').count())) { await page.keyboard.press('Escape'); continue; }
    await menu.scegli('Trascrivi');
    await page.waitForTimeout(8000);
    console.log(sel, 'riquadro', JSON.stringify(await testoDelRiquadro(app, page)));
    await (await paginaDelloStrato(app, page)).screenshot({ path: join('tests', '.shots', `giro2-${sel.slice(1)}.png`) });
    await (await paginaDelloStrato(app, page)).locator('.sn-popup-close').click().catch(() => {});
  }
  console.log('pezzi', await app.evaluate(() => globalThis.__pezzi.length));
});

test('audio muto: il modello non sente niente, il riquadro lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app, '');
  const mp3 = testServer.asset(AUDIO_MP3(), 'audio/mpeg');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${mp3}" controls style="display:block;width:320px"></audio></body></html>`);
  const menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await page.waitForTimeout(8000);
  console.log('muto riquadro', JSON.stringify(await testoDelRiquadro(app, page)));
  await (await paginaDelloStrato(app, page)).screenshot({ path: join('tests', '.shots', 'giro2-muto.png') });
});

test('audio di un altro sito, tema scuro, Copia', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }); });
  const mp3 = testServer.asset(AUDIO_MP3(), 'audio/mpeg');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${mp3}" controls style="display:block;width:320px"></audio></body></html>`, { pubblico: true });
  const menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 40_000 }).toMatch(/PEZZO-1/);
  const strato = await paginaDelloStrato(app, page);
  await strato.screenshot({ path: join('tests', '.shots', 'giro2-scuro.png') });
  await strato.locator('.sn-popup .sn-msg-copia').click();
  await page.waitForTimeout(500);
  console.log('appunti', JSON.stringify(await app.evaluate(({ clipboard }) => clipboard.readText())));
});

async function chatFinta(app, argomenti) {
  await app.evaluate(async (_e, args) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' } });
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._dip.scarica = (url, opts) => fetch(url, opts);
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._ricordate.clear();
    globalThis.__esiti = [];
    globalThis.__args = args;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultima = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultima + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) {
        return { ...base, text: '', toolCalls: [{ id: `t${ultima}`, name: 'web', arguments: JSON.stringify({ azione: 'trascrivi', ...globalThis.__args }) }], finishReason: 'tool_calls' };
      }
      globalThis.__esiti.push(...esiti);
      const testo = `RISPOSTA: ${(esiti.join(' ').match(/PEZZO-\d/g) || ['nessun pezzo']).join(' ')}`;
      try { onDelta && onDelta(testo); } catch (_) {}
      return { ...base, text: testo, toolCalls: [], finishReason: 'stop' };
    };
  }, argomenti);
}

test('chat: trascrivi l\'indirizzo di una pagina con un audio, aperta in una scheda e non aperta', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const mp3 = testServer.asset(AUDIO_MP3(), 'audio/mpeg');
  const aperta = await testServer.openReady(openTab, `<!doctype html><html><body><h1>Podcast</h1>
    <audio id="a" src="${mp3}" controls></audio></body></html>`);
  const chiusa = testServer.html(`<!doctype html><html><body><h1>Podcast 2</h1><audio src="${mp3}" controls></audio></body></html>`);
  const chat = await openTab('filo://newtab/');
  for (const [nome, args] of [['aperta', { url: aperta.url() }], ['chiusa', { url: chiusa }], ['scheda', { scheda: 1 }]]) {
    await chatFinta(app, args);
    await chat.locator('#input').fill(`trascrivi ${args.url || 'la scheda 1'}`);
    await chat.locator('#sendBtn').click();
    await expect.poll(async () => (await app.evaluate(() => globalThis.__esiti)).length, { timeout: 60_000 }).toBeGreaterThan(0);
    console.log(nome, JSON.stringify(await app.evaluate(() => globalThis.__esiti)).slice(0, 800));
    console.log(nome, 'pezzi', await app.evaluate(() => globalThis.__pezzi.length));
  }
});
