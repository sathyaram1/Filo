// #3496 giro 8, dopo il riallineamento: un audio o un video uscito da un archivio, nei lettori arrivati con main.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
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
async function apri(app, file) {
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), `${file} non si è aperto in Filo`);
  await page.waitForLoadState('domcontentloaded');
  return page;
}
async function lettoreAudio(app) {
  const a = await aspettaFinestra(app, (w) => w.url().startsWith('filo://audio/'), 'l\'audio non si è aperto nel lettore');
  await expect.poll(() => a.evaluate(() => window.SN_LETTORE_PAGINA?.tipo?.() || ''), { timeout: 20_000 }).not.toBe('');
  return a;
}
const chiudi = (shell, che) => shell.evaluate(async (c) => { for (const t of (await window.filoShell.tabs.snapshot()).tabs) if (t.url.includes(c)) await window.filoShell.tabs.close(t.id); }, che);
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
const brano = () => readFileSync(scriviAudio(join(cartellaTemporanea('filo-b-'), 'b.wav'), musica(20)));
const spia = (app) => app.evaluate(({ shell }) => {
  globalThis.__aperti = [];
  globalThis.__mostrati = [];
  shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; };
  shell.showItemInFolder = (p) => { globalThis.__mostrati.push(p); };
});

test('r1 un audio di un archivio con password si ascolta ancora quando l\'archivio si chiude', async ({ app, shell }) => {
  const nome = `memo-${Date.now()}.wav`;
  const file = await archivio(join(cartellaTemporanea('filo-arc-'), 'segreto.7z'), { [nome]: brano(), 'due.txt': 'x' }, ['-pgiusta']);
  const page = await apri(app, file);
  await riga(page, nome).click({ timeout: 15_000 });
  await page.locator('.ct-password input').fill('giusta');
  await page.keyboard.press('Enter');
  const a = await lettoreAudio(app);
  expect(copieDi(nome)).toHaveLength(1);
  await chiudi(shell, 'filo://contenuto/');
  await expect.poll(() => indirizzi(app).then((l) => l.some((u) => u.includes('filo://contenuto/')))).toBe(false);
  await a.waitForTimeout(2500);
  expect.soft(copieDi(nome), 'la copia dell\'audio aperto c\'è ancora').toHaveLength(1);
  await a.reload();
  await expect.poll(() => a.evaluate(() => document.getElementById('suono')?.readyState || 0), { message: 'l\'audio si carica ancora' }).toBeGreaterThan(0);
});

test('r2 un audio di un archivio: «Apri col suo programma» ne fa una copia accanto all\'archivio, «Mostra nella cartella» mostra l\'archivio', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  await spia(app);
  const zip = await archivio(join(dir, 'a.zip'), { 'nota.wav': brano(), 'x.txt': 'x' });
  await riga(await apri(app, zip), 'nota.wav').click();
  const a = await lettoreAudio(app);
  await a.locator('#titolo').click({ button: 'right' });
  await menuDi(a).scegli('Apri col suo programma');
  await expect.poll(() => app.evaluate(() => globalThis.__aperti.length)).toBe(1);
  expect.soft(await app.evaluate(() => globalThis.__aperti)).toEqual([join(dir, 'nota.wav')]);
  await a.locator('#titolo').click({ button: 'right' });
  await menuDi(a).scegli('Mostra nella cartella');
  await expect.poll(() => app.evaluate(() => globalThis.__mostrati.length)).toBe(1);
  expect(await app.evaluate(() => globalThis.__mostrati)).toEqual([zip]);
});

test('r2 un video di un archivio: «Mostra nella cartella» mostra l\'archivio', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  await spia(app);
  const mp4 = videoDiProva(ffmpeg, join(dir, 'x.mp4'), { secondi: 10, w: 640, h: 360 });
  const zip = await archivio(join(dir, 'a.zip'), { 'gita.mp4': readFileSync(mp4), 'x.txt': 'x' });
  await riga(await apri(app, zip), 'gita.mp4').click();
  const v = await aspettaFinestra(app, (w) => w.url().includes('gita.mp4'), 'il video non si è aperto');
  await expect.poll(() => v.evaluate(() => document.querySelector('video')?.currentTime || 0), { timeout: 20_000 }).toBeGreaterThan(0.1);
  await v.mouse.click(600, 200, { button: 'right' });
  await menuDi(v).scegli('Mostra nella cartella');
  await expect.poll(() => app.evaluate(() => globalThis.__mostrati.length)).toBe(1);
  expect(await app.evaluate(() => globalThis.__mostrati)).toEqual([zip]);
});
