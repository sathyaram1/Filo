// Giro 3, rilievi nuovi: un pezzo di un video che chiede l'accesso, la barra di un video senza durata, l'avviso lungo sopra la casella.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon, apriIndirizzo, aspetta, box, classe, dormi, mostra, nodi, scritte, sito, trova, usa, video } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const base = cartellaInCasa('filo-test-g3-');
const file = videoDiProva(ffmpeg, join(base, 'lezione.mp4'), { secondi: 60, w: 640, h: 360 });
// Come la lascia un registratore del browser: in un flusso, senza la durata nel file.
const riunione = join(base, 'riunione.webm');
writeFileSync(riunione, execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10', '-t', '60', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '200k', '-f', 'webm', '-live', '1', '-'], { maxBuffer: 1e9 }));
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

const usciti = async (app) => { const d = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR); return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.mp4')) : []; };
const tasto = (re) => (n) => n.tag === 'button' && re.test(n.testo);

// Un sito dove il video si vede solo dopo l'accesso, come quello di un corso.
const conAccesso = () => sito({ file: () => null, risposta: (q, r) => {
  if (q.url === '/corso') { r.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'dentro=1; Path=/' }); r.end('<a id="a" href="/lezione.mp4">Lezione</a>'); return true; }
  if (q.url !== '/lezione.mp4') return false;
  if (!/dentro=1/.test(q.headers.cookie || '')) { r.writeHead(403); r.end('no'); return true; }
  const z = statSync(file).size;
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  const da = m ? Number(m[1]) : 0;
  const a = m && m[2] ? Number(m[2]) : z - 1;
  r.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': a - da + 1, ...(m ? { 'content-range': `bytes ${da}-${a}/${z}` } : {}) });
  createReadStream(file, { start: da, end: a }).on('error', () => {}).pipe(r);
  return true;
} });

async function lezione(app, s) {
  const corso = await apriIndirizzo(app, `${s.base}/corso`);
  await dormi(800);
  await corso.click('#a');
  const p = await aspetta(() => app.windows().find((w) => w.url().endsWith('/lezione.mp4')));
  await aspetta(async () => (await video(p)).t > 0.3);
  await p.keyboard.press(' ');
  return p;
}

test('r8: un pezzo di un video che il sito dà solo a chi è entrato si salva', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await conAccesso();
  try {
    const p = await lezione(app, s);
    await usa(p, 'pezzo');
    const b = await aspetta(() => trova(p, tasto(/^Salva$/)), 5000);
    await p.mouse.click(b.cx, b.cy);
    expect(await aspetta(async () => (await usciti(app)).length, 15000), `si legge: ${(await scritte(p)).join(' · ')}`).toBeTruthy();
  } finally { s.chiudi(); }
});

test('r9: in un video senza durata scritta la barra porta al punto', async ({ app }) => {
  test.setTimeout(90_000);
  const p = await apriCon(app, riunione);
  await dormi(2500);
  await p.keyboard.press(' ');
  const b = await trova(p, classe('lv-binario'));
  await p.mouse.click(b.x + b.w * 0.8, b.cy);
  await dormi(1500);
  expect((await video(p)).t, `si legge: ${(await scritte(p)).join(' · ')}`).toBeGreaterThan(30);
});

test('r10: un avviso lungo non copre la casella', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await conAccesso();
  try {
    const p = await lezione(app, s);
    await usa(p, 'ruota');
    // Il sito cade: la copia ruotata non può riuscire, e l'avviso lungo compare.
    s.chiudi();
    await usa(p, 'copia');
    expect(await aspetta(async () => (await scritte(p)).includes('Riprova'), 15000)).toBeTruthy();
    await mostra(p);
    const c = await trova(p, classe('lv-casella'));
    const r = await trova(p, tasto(/^Riprova$/));
    await p.screenshot({ path: 'tests/.shots/giro3-r12.png' });
    const testi = [];
    for (const n of await nodi(p)) if (/^Non /.test(n.testo) || n.testo === 'Riprova') { const q = await box(p, n); if (q) testi.push(q); }
    const sopra = [r, ...testi].some((q) => q.x < c.x + c.w && q.x + q.w > c.x && q.y < c.y + c.h && q.y + q.h > c.y);
    expect(sopra, 'l’avviso sta sopra la casella').toBe(false);
  } finally { s.chiudi(); }
});
