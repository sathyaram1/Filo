// #3491 — il lettore dei file video: ripeti un pezzo, tienilo, salvalo, ritrova il punto; un formato che la scheda non
// mostra si vede lo stesso; la chat lo comanda. I comandi stanno in un'ombra chiusa: si usano da tastiera e coi clic veri.

import { test, expect } from './fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream,existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { chatAccanto } from './helpers/chatAccanto.mjs';
import { ffmpegDiProva, videoDiProva, comeE } from './helpers/ffmpegDiProva.mjs';
import { apriCon, chiudiScheda, colNome, pagina, riquadro, scritte, strumento, tasto, video } from './helpers/lettoreVideo.mjs';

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
  const aperto = () => app.windows().some((w) => w.url().endsWith(basename(file)));
  // Appena avviata, per un attimo la home non raccoglie ancora il rilascio: si riprova, come farebbe chi lo lascia.
  await expect(async () => {
    if (!aperto()) for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 120, y: 120, data: { items: [], files: [file], dragOperationsMask: 1 } });
    await expect.poll(aperto, { timeout: 4000 }).toBe(true);
  }).toPass({ timeout: 20_000 });
}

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

  // I comandi spariscono e tornano col mouse: «Dall'inizio» intanto resta dove lo si vede, e il clic lo prende.
  await p.waitForTimeout(2500);
  const b = await riquadro(p, colNome('Dall’inizio'));
  await p.mouse.move(b.cx + 150, b.cy + 150);
  await p.mouse.move(b.cx, b.cy, { steps: 8 });
  await p.waitForTimeout(150);
  await p.mouse.click(b.cx, b.cy);
  await expect.poll(async () => (await video(p)).t).toBeLessThan(10);
});

test('un .avi, che la scheda da sola non mostra, si vede', async ({ app }) => {
  test.setTimeout(90_000);
  await lasciaSullaHome(app, vecchio);
  const p = await pagina(app, 'vecchio.avi');
  await expect.poll(async () => { const v = await video(p); return v.largo === 320 && v.t > 0.3; }, { timeout: 40_000 }).toBe(true);
});

test('un memo vocale .mp4, senza immagini, suona', async ({ app }) => {
  test.setTimeout(60_000);
  const memo = join(base, 'memo.mp4');
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '30', '-c:a', 'aac', memo], { stdio: 'ignore' });
  await lasciaSullaHome(app, memo);
  const p = await pagina(app, 'memo.mp4');
  await expect.poll(async () => (await video(p)).t, { timeout: 15_000 }).toBeGreaterThan(1);
  expect(await scritte(p)).not.toContain('non si legge');
  await p.screenshot({ path: join(SHOTS, 'lettore-video-memo.png') });
});

// Sopra rosso, sotto blu: girato una volta verso destra il rosso sta a destra.
test('girato e salvato, il video esce col giro giusto, il lettore lo dice, e Ctrl+Z toglie proprio quello', async ({ app }) => {
  test.setTimeout(120_000);
  const bandiera = join(base, 'bandiera.mp4');
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:size=320x90:rate=25', '-f', 'lavfi', '-i', 'color=blue:size=320x90:rate=25',
    '-filter_complex', 'vstack', '-t', '8', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', bandiera], { stdio: 'ignore' });
  await lasciaSullaHome(app, bandiera);
  const p = await pagina(app, 'bandiera.mp4');
  await expect.poll(async () => (await video(p)).t, { timeout: 15_000 }).toBeGreaterThan(0.2);
  await p.keyboard.press(' ');
  await strumento(p, 'copia');
  await expect.poll(() => scritte(p), { timeout: 20_000 }).toContain('Salvato nei Download');
  await strumento(p, 'ruota');
  await p.waitForTimeout(500);
  await p.screenshot({ path: join(SHOTS, 'lettore-video-girato.png') });
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const usciti = () => readdirSync(dir).filter((f) => f.startsWith('bandiera')).sort();
  await strumento(p, 'copia');
  await expect.poll(() => usciti().length, { timeout: 30_000 }).toBe(2);
  const girato = usciti().find((f) => f !== 'bandiera.mp4');
  await expect.poll(() => scritte(p), { timeout: 20_000 }).toContain(`Salvato nei Download: ${girato}`);
  await p.screenshot({ path: join(SHOTS, 'lettore-video-salvato.png') });
  const [r0, , b0, r1, , b1] = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', join(dir, girato), '-frames:v', '1', '-vf', 'format=rgb24,scale=2:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  expect([b0 > r0 + 80, r1 > b1 + 80], `a sinistra ${r0}/${b0}, a destra ${r1}/${b1}`).toEqual([true, true]);

  await p.keyboard.press('Control+z');
  await expect.poll(() => scritte(p), { timeout: 10_000 }).toContain('Tolto dai Download');
  await expect.poll(usciti, { timeout: 10_000 }).toEqual(['bandiera.mp4']);
  expect(existsSync(bandiera), 'l’originale non si tocca').toBe(true);
  if (process.platform !== 'linux') return;
  const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
  expect(existsSync(join(cestino, 'files', girato)), 'dal cestino si riprende').toBe(true);
  rmSync(join(cestino, 'files', girato));
  rmSync(join(cestino, 'info', `${girato}.trashinfo`), { force: true });
});

test('un link a un video: aperto dietro sta zitto, e quando il sito non lo dà più lo dice Filo', async ({ app }) => {
  test.setTimeout(90_000);
  let scaduto = false;
  const s = createServer((q, r) => {
    if (q.url === '/corso') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<a href="/lezione.mp4">Lezione</a><button onclick="w = window.open(\'/lezione.mp4?finestra\')">Apri</button>'); return; }
    if (scaduto) { r.writeHead(404, { 'content-type': 'text/html' }); r.end('<h1>Not found</h1>'); return; }
    const z = statSync(saggio).size;
    const da = Number((/bytes=(\d+)-/.exec(q.headers.range || '') || [0, 0])[1]);
    r.writeHead(q.headers.range ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': z - da, ...(q.headers.range ? { 'content-range': `bytes ${da}-${z - 1}/${z}` } : {}) });
    createReadStream(saggio, { start: da }).on('error', () => {}).pipe(r);
  });
  await new Promise((ok) => { s.listen(0, '127.0.0.1', ok); });
  const sito = `http://127.0.0.1:${s.address().port}`;
  const apri = (url) => app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, {}); }, url);
  try {
    await apri(`${sito}/corso`);
    const corso = await pagina(app, '/corso');
    // Su una pagina appena aperta il clic centrale a volte non apre niente, verso qualunque link: non è ciò che si prova.
    let dietro = null;
    await expect(async () => {
      await corso.locator('a').click({ button: 'middle' });
      await expect.poll(() => Boolean(dietro = app.windows().find((w) => w.url().endsWith('/lezione.mp4'))), { timeout: 4000 }).toBe(true);
    }).toPass({ timeout: 20_000 });
    await expect.poll(() => dietro.evaluate(() => document.querySelector('video').readyState)).toBeGreaterThanOrEqual(2);
    await dietro.waitForTimeout(1500);
    expect(await video(dietro)).toMatchObject({ t: 0, fermo: true });

    // La pagina che apre il suo video in una finestra ne ha in mano il documento: la domanda si scrive nella chat accanto.
    await corso.locator('button').click();
    const finestra = await pagina(app, '/lezione.mp4?finestra');
    await expect.poll(async () => (await video(finestra)).t, { timeout: 15_000 }).toBeGreaterThan(0.2);
    await finestra.keyboard.press(' ');
    await tasto(finestra, 'Chiedi a Filo');
    const chat = await chatAccanto(app);
    await expect(chat.locator('#input')).toBeFocused();
    await finestra.keyboard.press('l');
    await tasto(finestra, 'Chiedi a Filo');
    await expect(chat.locator('.dash-rif'), 'il video chiesto due volte resta uno, al punto di adesso').toHaveCount(1);
    await expect(chat.locator('.dash-rif-anteprima')).toContainText('Punto: 0:1');
    await chat.keyboard.type('dove parla di me?');
    await expect(chat.locator('#input')).toHaveValue('dove parla di me?');
    await finestra.screenshot({ path: join(SHOTS, 'lettore-video-web.png') });
    await chat.screenshot({ path: join(SHOTS, 'lettore-video-web-chat.png') });
    const letto = await corso.evaluate(() => { const d = window.w.document; d.execCommand('selectAll'); const t = window.w.getSelection().toString(); return { video: !!d.querySelector('video'), t, scritto: d.execCommand('insertText', false, 'ordine del sito') }; });
    expect(letto, 'la prova vale solo se la pagina raggiunge il documento del video').toMatchObject({ video: true, scritto: false });
    expect(letto.t).not.toContain('parla di me');

    scaduto = true;
    await dietro.reload();
    await expect.poll(() => scritte(dietro)).toContain('Il video non c’è più a questo indirizzo.');
    await dietro.screenshot({ path: join(SHOTS, 'lettore-video-scaduto.png') });
  } finally { s.closeAllConnections?.(); s.close(); }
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
  const esiti = String(await app.evaluate(() => globalThis.__esiti));
  expect(esiti).toContain('eseguito sul video');
  expect(esiti, 'il nome lo sceglie il sito: non è una parola di Filo').not.toContain('saggio');
  await expect.poll(async () => Math.round((await video(p)).t)).toBe(90);
  await chat.screenshot({ path: join(SHOTS, 'lettore-video-chat.png') });
  const minuto = chat.locator('.dash-minuto', { hasText: '2:10' });
  await minuto.click();
  await expect.poll(async () => Math.round((await video(p)).t)).toBe(130);

  // Con un altro video davanti il minuto resta del suo, e chiuso il video lo riapre a quel punto.
  await chat.locator('.dash-minuto', { hasText: '1:30' }).click();
  await expect.poll(async () => Math.round((await video(p)).t)).toBe(90);
  const altro = join(base, 'altro.mp4');
  copyFileSync(saggio, altro);
  const q = await apriCon(app, altro);
  await q.keyboard.press(' ');
  await expect.poll(async () => (await video(q)).fermo).toBe(true);
  const suo = (await video(q)).t;
  await minuto.click();
  await expect.poll(async () => Math.round((await video(p)).t)).toBe(130);
  expect((await video(q)).t, 'l’altro video non si muove').toBe(suo);
  await app.evaluate(({ BrowserWindow }) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const t = T.tabs.find((x) => String(x.url).endsWith('/saggio.mp4')); T.closeTab(t.id); });
  await expect.poll(() => app.windows().some((w) => w.url().endsWith('/saggio.mp4'))).toBe(false);
  await minuto.click();
  const r = await pagina(app, '/saggio.mp4');
  await expect.poll(async () => Math.floor((await video(r)).t), { timeout: 15_000 }).toBeGreaterThanOrEqual(130);
});
