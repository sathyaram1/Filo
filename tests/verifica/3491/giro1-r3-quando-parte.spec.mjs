// Giro 1, rilievo 3: un video aperto dietro resta fermo finché non lo si guarda; riaperto con Ctrl+Shift+T parte.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriIndirizzo, aspetta, dormi, sito, video } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const file = videoDiProva(ffmpeg, join(cartellaInCasa('filo-test-r3-'), 'lezione.mp4'), { secondi: 60, w: 640, h: 360 });

test('r3: un link a un video aperto con la rotella non suona da dietro', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await sito({
    file: (n) => (n === 'lezione.mp4' ? file : null),
    risposta: (q, r) => { if (q.url !== '/corso') return false; r.writeHead(200, { 'content-type': 'text/html' }); r.end('<a href="/lezione.mp4">Lezione</a>'); return true; },
  });
  try {
    const corso = await apriIndirizzo(app, `${s.base}/corso`);
    await corso.locator('a').click({ button: 'middle' });
    const p = await aspetta(() => app.windows().find((w) => w.url() === `${s.base}/lezione.mp4`));
    await aspetta(() => p.evaluate(() => document.querySelector('video').readyState >= 2));
    await dormi(2500);
    const attiva = await app.evaluate(({ BrowserWindow }) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return T.tabs.find((t) => t.id === T.activeId).view.webContents.getURL(); });
    expect(attiva).toContain('/corso');
    expect(await video(p)).toEqual({ t: 0, fermo: true });
  } finally { s.chiudi(); }
});
