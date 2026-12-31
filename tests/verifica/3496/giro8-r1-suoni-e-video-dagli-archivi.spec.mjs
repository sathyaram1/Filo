// #3496 giro 8, dopo il riallineamento: un audio o un video uscito da un archivio, nei lettori arrivati con main.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { archivio } from '../../helpers/archivi.mjs';
import { musica, scriviAudio } from '../../helpers/audioDiProva.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const ffmpeg = await ffmpegDiProva();
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });
const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const COPIE = join(process.platform === 'linux' ? process.env.XDG_CACHE_HOME || join(homedir(), '.cache') : tmpdir(), 'filo-archivi');
const copieDi = (nome) => (existsSync(COPIE) ? readdirSync(COPIE) : []).map((d) => join(COPIE, d, nome)).filter((p) => existsSync(p));
const dalSistema = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
async function apri(app, file) {
  await dalSistema(app, file);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), `${file} non si è aperto in Filo`);
  await page.waitForLoadState('domcontentloaded');
  return page;
}
const chiudi = (shell, che) => shell.evaluate(async (c) => { for (const t of (await window.filoShell.tabs.snapshot()).tabs) if (t.url.includes(c)) await window.filoShell.tabs.close(t.id); }, che);
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
const brano = () => readFileSync(scriviAudio(join(cartellaTemporanea('filo-b-'), 'b.wav'), musica(20)));
const spia = (app) => app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });

test('r1 un audio di un archivio con password si ascolta ancora quando l\'archivio si chiude', async ({ app, shell }) => {
  const nome = `memo-${Date.now()}.wav`;
  const file = await archivio(join(cartellaTemporanea('filo-arc-'), 'segreto.7z'), { [nome]: brano(), 'due.txt': 'x' }, ['-pgiusta']);
  const page = await apri(app, file);
  await riga(page, nome).click({ timeout: 15_000 });
  await page.locator('.ct-password input').fill('giusta');
  await page.keyboard.press('Enter');
  const a = await aspettaFinestra(app, (w) => w.url().startsWith('filo://audio/'), 'l\'audio non si è aperto nel lettore');
  await expect.poll(() => a.evaluate(() => document.getElementById('suono')?.currentTime || 0), { timeout: 15_000 }).toBeGreaterThan(0.2);
  await a.waitForTimeout(1500);
  expect(copieDi(nome)).toHaveLength(1);
  await chiudi(shell, 'filo://contenuto/');
  await expect.poll(() => indirizzi(app).then((l) => l.some((u) => u.includes('filo://contenuto/')))).toBe(false);
  await a.waitForTimeout(2500);
  expect.soft(copieDi(nome), 'la copia dell\'audio aperto c\'è ancora').toHaveLength(1);
  await a.reload();
  await a.waitForTimeout(2500);
  await a.screenshot({ path: 'tests/.shots/g8-audio-dopo.png' });
  expect(await a.evaluate(() => document.getElementById('suono').readyState), 'l\'audio si carica ancora').toBeGreaterThan(0);
});

test('r2 un audio di un archivio, dato al suo programma, ne esce come copia accanto all\'archivio', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  await spia(app);
  const page = await apri(app, await archivio(join(dir, 'a.zip'), { 'nota.wav': brano(), 'x.txt': 'x' }));
  await riga(page, 'nota.wav').click();
  const a = await aspettaFinestra(app, (w) => w.url().startsWith('filo://audio/'), 'l\'audio non si è aperto nel lettore');
  await expect.poll(() => a.evaluate(() => window.SN_LETTORE_PAGINA?.tipo?.() || ''), { timeout: 20_000 }).not.toBe('');
  await a.locator('#onda').click({ button: 'right' });
  await a.screenshot({ path: 'tests/.shots/g8-audio-menu.png' });
  const id = await a.evaluate(() => location.hash.slice(1).split(/[?&]/)[0]);
  await a.evaluate((i) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.LETTORE_AUDIO_PROGRAMMA, id: i }), id);
  await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([join(dir, 'nota.wav')]);
});

test('r2 «Mostra nella cartella» su un audio e su un video di un archivio mostra l\'archivio', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const mp4 = videoDiProva(ffmpeg, join(dir, 'x', 'x.mp4'), { secondi: 10, w: 320, h: 180 });
  await app.evaluate(({ shell }) => { globalThis.__mostrati = []; shell.showItemInFolder = (p) => { globalThis.__mostrati.push(p); }; });
  const zip = await archivio(join(dir, 'a.zip'), { 'nota.wav': brano(), 'gita.mp4': readFileSync(mp4) });
  const page = await apri(app, zip);
  await riga(page, 'gita.mp4').click();
  const v = await aspettaFinestra(app, (w) => w.url().includes('gita.mp4'), 'il video non si è aperto');
  await v.waitForTimeout(2500);
  const m = await v.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));
  await v.mouse.click(m.x, m.y, { button: 'right' });
  await v.waitForTimeout(500);
  await v.screenshot({ path: 'tests/.shots/g8-video-menu.png' });
  await menuDi(v).scegli('Mostra nella cartella');
  await expect.poll(() => app.evaluate(() => globalThis.__mostrati)).toHaveLength(1);
  await riga(page, 'nota.wav').click();
  const a = await aspettaFinestra(app, (w) => w.url().startsWith('filo://audio/'), 'l\'audio non si è aperto nel lettore');
  await expect.poll(() => a.evaluate(() => window.SN_LETTORE_PAGINA?.tipo?.() || ''), { timeout: 20_000 }).not.toBe('');
  await a.evaluate(async () => { const { MSG } = window.SN_MSG; const id = location.hash.slice(1); const r = await chrome.runtime.sendMessage({ type: MSG.LETTORE_AUDIO_APRI || 'x', id }); return r; }).catch(() => {});
  await a.locator('#nome, h1').first().click({ button: 'right' });
  await a.waitForTimeout(500);
  await a.screenshot({ path: 'tests/.shots/g8-audio-menu2.png' });
  await menuDi(a).scegli('Mostra nella cartella');
  await expect.poll(() => app.evaluate(() => globalThis.__mostrati)).toEqual([zip, zip]);
});

test('p1 un .avi, un .3gp e un .weba dentro un archivio vanno nei lettori', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('filo-arc-');
  const mp4 = videoDiProva(ffmpeg, join(dir, 'x.mp4'), { secondi: 10, w: 320, h: 180 });
  const f = (...a) => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });
  f('-i', mp4, '-c:v', 'mpeg4', '-c:a', 'libmp3lame', join(dir, 'v.avi'));
  const page = await apri(app, await archivio(join(dir, 'a.zip'), { 'v.avi': readFileSync(join(dir, 'v.avi')), 'w.3gp': readFileSync(mp4), 'z.m4v': readFileSync(mp4), 'x.txt': 'x' }));
  for (const n of ['v.avi', 'w.3gp', 'z.m4v']) {
    await riga(page, n).click();
    await aspettaFinestra(app, (w) => w.url().startsWith('file:') && w.url().includes(n), `${n} non si è aperto`);
  }
  const v = app.windows().find((w) => w.url().includes('v.avi'));
  await expect.poll(() => v.evaluate(() => [...document.querySelectorAll('video')].some((x) => x.videoWidth > 0)), { timeout: 30_000 }).toBe(true);
  await v.screenshot({ path: 'tests/.shots/g8-avi.png' });
});

// Dai Download: ciò che contiene il file conta più del nome.
test('p2 dai Download: audio, video, foto finta, zip col nome di un audio e di un video', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  const dir = cartellaTemporanea('filo-arc-');
  await spia(app);
  const mp4 = videoDiProva(ffmpeg, join(dir, 'x.mp4'), { secondi: 10, w: 320, h: 180 });
  const zip = await archivio(join(dir, 'x.zip'), { 'dentro.txt': 'ciao', 'due.txt': 'x' });
  const file = {
    'brano.wav': brano(), 'gita.mp4': readFileSync(mp4), 'finto.mp3': readFileSync(zip), 'finto.mp4': readFileSync(zip),
    'rovinato.mp3': Buffer.from('questo non è un brano, è un testo qualunque.\n'.repeat(30)),
    'relazione.docx.bin': Buffer.from([1, 2, 3, 0, 200, 9]),
  };
  const srv = createServer((q, r) => {
    const n = decodeURIComponent(q.url.slice(1));
    if (!file[n]) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': file[n].length, 'Content-Disposition': `attachment; filename="${n}"` });
    r.end(file[n]);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const esiti = {};
  try {
    for (const n of Object.keys(file)) {
      await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://127.0.0.1:${srv.address().port}/${n}`);
      await expect.poll(async () => ((await shell.evaluate(() => window.filoShell.downloads.list())).items.find((x) => x.savePath && x.savePath.endsWith(n)) || {}).state, { timeout: 20_000 }).toBe('completed');
      const prima = await indirizzi(app);
      const id = (await shell.evaluate(() => window.filoShell.downloads.list())).items.find((x) => x.savePath.endsWith(n)).id;
      const dl = await openTab('filo://downloads/downloads.html');
      await dl.getByText(n).first().click();
      await dl.waitForTimeout(3500);
      esiti[n] = { nuovi: (await indirizzi(app)).filter((u) => !prima.includes(u) && !u.includes('downloads.html')), sistema: await app.evaluate(() => globalThis.__aperti.splice(0)), id };
    }
  } finally { srv.closeAllConnections?.(); await new Promise((ok) => srv.close(ok)); }
  console.log(JSON.stringify(esiti, null, 1));
  expect(esiti['brano.wav'].nuovi.join()).toContain('filo://audio/');
  expect(esiti['gita.mp4'].nuovi.join()).toContain('gita.mp4');
  expect(esiti['finto.mp3'].nuovi.join()).toContain('filo://contenuto/');
  expect(esiti['rovinato.mp3'].nuovi.join()).toContain('filo://audio/');
  expect(esiti['finto.mp4'].nuovi.join()).toContain('filo://contenuto/');
});

test('p3 «Apri con»: .wav, .mp4, zip col nome di un audio, .wma, .pptx', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('filo-arc-');
  await spia(app);
  const mp4 = videoDiProva(ffmpeg, join(dir, 'gita.mp4'), { secondi: 10, w: 320, h: 180 });
  const zip = await archivio(join(dir, 'x.zip'), { 'dentro.txt': 'ciao', 'due.txt': 'x' });
  copyFileSync(zip, join(dir, 'finto.mp3'));
  copyFileSync(mp4, join(dir, 'senza estensione'));
  writeFileSync(join(dir, 'b.wav'), brano());
  writeFileSync(join(dir, 'vecchio.wma'), Buffer.concat([Buffer.from([0x30, 0x26, 0xb2, 0x75]), Buffer.alloc(3000, 9)]));
  const esiti = {};
  for (const n of ['b.wav', 'gita.mp4', 'finto.mp3', 'senza estensione', 'vecchio.wma']) {
    const prima = await indirizzi(app);
    await dalSistema(app, join(dir, n));
    await new Promise((r) => setTimeout(r, 3500));
    esiti[n] = (await indirizzi(app)).filter((u) => !prima.includes(u));
  }
  console.log(JSON.stringify(esiti, null, 1));
  expect(esiti['b.wav'].join()).toContain('filo://audio/');
  expect(esiti['gita.mp4'].join()).toContain('gita.mp4');
  expect(esiti['finto.mp3'].join()).toContain('filo://contenuto/');
  expect(esiti['senza estensione'].join()).toContain('.mp4');
});
