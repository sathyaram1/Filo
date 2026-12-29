// Giro 1, rilievo 4: quando il link non dà più il video lo dice Filo, non la pagina d'errore del sito.
import { createReadStream, statSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriIndirizzo, aspetta, dormi, scritte, sito, video, voci } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const file = videoDiProva(ffmpeg, join(cartellaInCasa('filo-test-r4-'), 'lezione.mp4'), { secondi: 180, w: 320, h: 180 });

test('r4: riaperto un link scaduto, Filo dice che il video non c’è più e offre «Riprova»', async ({ app }) => {
  test.setTimeout(90_000);
  let scaduto = false;
  const s = await sito({
    file: (n) => (n === 'lezione.mp4' ? file : null),
    risposta: (q, r) => { if (!scaduto) return false; r.writeHead(404, { 'content-type': 'text/html' }); r.end('<h1>Not found</h1>'); return true; },
  });
  try {
    const url = `${s.base}/lezione.mp4`;
    const p = await apriIndirizzo(app, url);
    await aspetta(async () => (await video(p)).t > 0.3);
    await p.evaluate(() => { document.querySelector('video').currentTime = 90; });
    await dormi(3500);
    await app.evaluate(({ BrowserWindow }) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; T.closeTab(T.activeId); });
    await dormi(500);
    scaduto = true;
    const q = await apriIndirizzo(app, url);
    const detto = await aspetta(async () => (await scritte(q)).includes('Riprova'), 8000);
    expect(detto, `si vede: ${(await scritte(q)).join(' · ')}`).toBe(true);
  } finally { s.chiudi(); }
});

test('r4: un video che il sito dà solo dentro la sua pagina non offre «Apri nel lettore di Filo»', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await sito({
    file: () => null,
    risposta: (q, r) => {
      if (q.url === '/corso') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<video src="/v.mp4" width=480 height=270 controls></video>'); return true; }
      if (q.headers['sec-fetch-dest'] !== 'video' || !/\/corso$/.test(q.headers.referer || '')) { r.writeHead(403); r.end('vietato'); return true; }
      r.writeHead(200, { 'content-type': 'video/mp4', 'content-length': statSync(file).size });
      createReadStream(file).pipe(r);
      return true;
    },
  });
  try {
    const p = await apriIndirizzo(app, `${s.base}/corso`);
    await aspetta(() => p.evaluate(() => document.querySelector('video').readyState >= 2));
    await p.locator('video').click({ button: 'right', position: { x: 100, y: 80 } });
    await dormi(600);
    const v = await voci(p);
    expect(v.length).toBeGreaterThan(3);
    expect(v).not.toContain('Apri nel lettore di Filo');
  } finally { s.chiudi(); }
});
