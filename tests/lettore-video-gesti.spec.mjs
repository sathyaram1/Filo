// #3491 — le strade che portano allo stesso esito nel lettore video: il tasto destro come le icone, un video di un sito che
// chiede l'accesso come uno del computer, una registrazione senza durata, il bottone in chat, la colonna di strumenti.

import { test, expect } from './fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { copyFileSync, createReadStream, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { chiedi, home, modelloFinto, ripristina } from './helpers/chatFinta.mjs';
import { comeE, ffmpegDiProva, videoDiProva } from './helpers/ffmpegDiProva.mjs';
import { apriCon, apriPiu, chiudiScheda, conClasse, icona, mostra, pagina, riquadro, scritte, strumento, tasto, usciti, video } from './helpers/lettoreVideo.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { statoDi } from './helpers/riquadri.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });
const ffmpeg = await ffmpegDiProva();
const base = cartellaInCasa('filo-test-gesti-');
const saggio = videoDiProva(ffmpeg, join(base, 'saggio.mp4'), { secondi: 40, w: 640, h: 360 });

test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

async function menuSul(p, x, y) {
  await p.mouse.click(x, y, { button: 'right' });
  const menu = menuDi(p);
  await expect(menu.principale).toBeVisible();
  return menu;
}
const vaiA = async (p, parte) => { await mostra(p); const b = await riquadro(p, conClasse('lv-binario')); await p.mouse.click(b.x + b.w * parte, b.cy); };

test('un video del computer: salva appena aperto e dal tasto destro, si trascrive, e girato si vede e si racconta girato', async ({ app }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry }, models: { ...globalThis.SN_TEST_MODELS.models } });
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: ' ecco le parole ', usage: { seconds: 1, costUsd: 0 }, generationId: null });
  });
  // Nessun gesto prima delle forbici: il primo clic dell'utente è già quello che salva.
  const p = await apriCon(app, saggio);
  await strumento(p, 'pezzo');
  await tasto(p, 'Salva');
  await expect.poll(async () => (await usciti(app)).length, { timeout: 30_000, message: 'il pezzo salvato appena aperto il video' }).toBe(1);

  await p.keyboard.press('Escape');
  await (await menuSul(p, 600, 200)).scegli('Salva video come…');
  await expect.poll(async () => (await usciti(app)).length, { timeout: 20_000, message: '«Salva video come…»' }).toBe(2);
  await (await menuSul(p, 600, 200)).scegli('Trascrivi');
  await expect.poll(async () => (await statoDi(app, p, '.sn-popup-body'))?.testo || '', { timeout: 30_000 }).toContain('ecco le parole');
  await p.keyboard.press('Escape');

  await strumento(p, 'ruota');
  await mostra(p);
  const barra = await riquadro(p, conClasse('lv-binario'));
  await p.mouse.move(barra.cx, barra.cy);
  await expect.poll(async () => { const f = await riquadro(p, conClasse('lv-figurina')); return !!f && f.h > f.w; }, { timeout: 8000, message: 'la figurina di un video in piedi sta in piedi' }).toBe(true);
  await strumento(p, 'condividi');
  await expect.poll(() => scritte(p), { timeout: 10_000 }).toMatch(/[Ll]a rotazione non è nel file/);
});

// Un sito dove il video si vede solo dopo l'accesso, come quello di un corso.
async function corsoConAccesso(file) {
  const s = createServer((q, r) => {
    if (q.url === '/corso') { r.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'dentro=1; Path=/' }); r.end('<a href="/lezione.mp4">Lezione</a>'); return; }
    if (!/dentro=1/.test(q.headers.cookie || '')) { r.writeHead(403); r.end('no'); return; }
    const z = statSync(file).size;
    const [, da, a] = (/bytes=(\d+)-(\d*)/.exec(q.headers.range || '') || [0, 0, '']).map(Number);
    const fine = a || z - 1;
    r.writeHead(q.headers.range ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': fine - da + 1, ...(q.headers.range ? { 'content-range': `bytes ${da}-${fine}/${z}` } : {}) });
    createReadStream(file, { start: da, end: fine }).on('error', () => {}).pipe(r);
  });
  await new Promise((ok) => { s.listen(0, '127.0.0.1', ok); });
  return { sito: `http://127.0.0.1:${s.address().port}`, spegni: () => { s.closeAllConnections?.(); s.close(); } };
}

test('la lezione di un corso con l’accesso: se ne salva un pezzo, e spento il sito resta la copia tenuta', async ({ app }) => {
  test.setTimeout(150_000);
  const lezione = videoDiProva(ffmpeg, join(base, 'lezione.mp4'), { secondi: 1300, w: 160, h: 90, fps: 5 });
  const { sito, spegni } = await corsoConAccesso(lezione);
  const apri = (url) => app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, {}); }, url);
  try {
    await home(app);
    await apri(`${sito}/corso`);
    const corso = await pagina(app, '/corso');
    let p = null;
    await expect(async () => { await corso.locator('a').click(); p = await pagina(app, '/lezione.mp4'); }).toPass({ timeout: 20_000 });
    await expect.poll(async () => (await video(p)).t, { timeout: 15_000 }).toBeGreaterThan(0.3);
    await p.keyboard.press(' ');
    await strumento(p, 'pezzo');
    await tasto(p, 'Salva');
    await expect.poll(async () => (await usciti(app)).length, { timeout: 30_000 }).toBe(1);
    await p.keyboard.press('Escape');
    await tasto(p, 'Tieni una copia');
    await expect.poll(async () => (await usciti(app)).length, { timeout: 30_000 }).toBe(2);
    await expect.poll(() => scritte(p), { timeout: 15_000 }).toContain('Salvat');
    spegni();

    // Girato sta stretto in mezzo alla finestra: è lì che un avviso lungo finiva sopra la casella.
    await strumento(p, 'ruota');
    await strumento(p, 'copia');
    await expect.poll(() => scritte(p), { timeout: 30_000 }).toContain('Riprova');
    await mostra(p);
    await p.screenshot({ path: join(SHOTS, 'lettore-video-avviso-in-piedi.png') });
    const [n, c] = [await riquadro(p, conClasse('lv-nota')), await riquadro(p, conClasse('lv-casella'))];
    expect(n.x < c.x + c.w && n.x + n.w > c.x && n.y < c.y + c.h && n.y + n.h > c.y, 'l’avviso sta sopra la casella').toBe(false);

    await chiudiScheda(app);
    await expect.poll(() => app.windows().some((w) => w.url().endsWith('/lezione.mp4'))).toBe(false);
    await apri(`${sito}/lezione.mp4`);
    await expect(async () => { expect(await scritte(app.windows().filter((w) => /lezione\.mp4/.test(w.url())).pop())).toMatch(/copia/i); }).toPass({ timeout: 20_000 });
  } finally { spegni(); }
});

test('una registrazione lunga senza durata scritta: la barra porta al punto e un pezzo di 23 minuti si salva', async ({ app }) => {
  test.setTimeout(150_000);
  // Come la lascia un registratore del browser: in un flusso, senza la durata nel file.
  const riunione = join(base, 'riunione.webm');
  writeFileSync(riunione, execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=5', '-t', '1500', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '100k', '-f', 'webm', '-live', '1', '-'], { maxBuffer: 1e9 }));
  const p = await apriCon(app, riunione);
  await p.keyboard.press(' ');
  await expect.poll(() => scritte(p), { timeout: 15_000 }).toMatch(/\b2[45]:\d\d\b/);
  await vaiA(p, 0.02);
  await expect.poll(async () => (await video(p)).t).toBeGreaterThan(15);
  await p.keyboard.press('r');
  await vaiA(p, 0.95);
  await expect.poll(async () => (await video(p)).t).toBeGreaterThan(1350);
  await p.keyboard.press('r');
  await strumento(p, 'pezzo');
  await tasto(p, 'Salva');
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  await expect.poll(async () => { const [f] = await usciti(app); return f ? comeE(ffmpeg, join(dir, f)).secondi : 0; }, { timeout: 90_000 }).toBeGreaterThan(1300);
});

test('il bottone di un video trovato in chat lo apre nel lettore', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Video');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'recita.mp4');
  copyFileSync(saggio, file);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: file, etichetta: 'Recita' }) }] },
      { text: 'Ecco il video.' },
    ]);
    const h = await home(app);
    await chiedi(h, 'trovami il video della recita');
    await h.locator('.dash-file-btn').first().click({ timeout: 20_000 });
    const p = await pagina(app, 'recita.mp4');
    await expect.poll(async () => (await video(p)).t, { timeout: 15_000 }).toBeGreaterThan(0.1);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('la colonna è quella degli altri lettori: il «+» ha i nomi, un’icona portata fuori ci finisce, il tasto destro la riporta', async ({ app }) => {
  test.setTimeout(90_000);
  let p = await apriCon(app, saggio);
  await p.keyboard.press(' ');
  await apriPiu(p);
  expect(await scritte(p)).toMatch(/Specchia[\s\S]*Ruota[\s\S]*Condividi/);
  await p.keyboard.press('Escape');

  const inColonna = async (id) => { await mostra(p); const [b, c] = [await riquadro(p, icona(id)), await riquadro(p, conClasse('cs-colonna'))]; return !!b && b.x >= c.x; };
  expect(await inColonna('fotogramma')).toBe(true);
  const f = await riquadro(p, icona('fotogramma'));
  await p.mouse.move(f.cx, f.cy);
  await p.mouse.down();
  await p.mouse.move(f.cx - 200, f.cy + 40, { steps: 6 });
  await p.screenshot({ path: join(SHOTS, 'lettore-video-colonna-trascina.png') });
  await p.mouse.move(500, 300, { steps: 4 });
  await p.mouse.up();
  await expect.poll(() => inColonna('fotogramma')).toBe(false);

  // La scelta resta, e la voce del tasto destro nel «+» la disfa.
  await chiudiScheda(app);
  await expect.poll(() => app.windows().some((w) => w.url().endsWith('saggio.mp4'))).toBe(false);
  p = await apriCon(app, saggio);
  await p.keyboard.press(' ');
  expect(await inColonna('fotogramma')).toBe(false);
  await apriPiu(p);
  await p.screenshot({ path: join(SHOTS, 'lettore-video-colonna-piu.png') });
  const g = await riquadro(p, icona('fotogramma'));
  await (await menuSul(p, g.cx, g.cy)).scegli('Aggiungi alla colonna');
  await expect.poll(() => inColonna('fotogramma')).toBe(true);
});
