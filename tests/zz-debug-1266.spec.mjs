import { test } from './fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from './helpers/percorsi.mjs';

test('debug fotogramma', async ({ app }) => {
  const dir = cartellaInCasa('filo-dbg-');
  const video = await app.evaluate(async () => {
    const { BrowserWindow } = process.mainModule.require('electron');
    const w = new BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { sandbox: true, partition: 'prova-video-1266', backgroundThrottling: false } });
    await w.loadURL('data:text/html;charset=utf-8,<body></body>');
    const r = await w.webContents.executeJavaScript(`(async () => {
      const c = document.createElement('canvas'); c.width = 96; c.height = 64; const x = c.getContext('2d');
      const tipo = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(c.captureStream(10), { mimeType: tipo }); const pezzi = [];
      r.ondataavailable = (e) => pezzi.push(e.data); r.start();
      for (let i = 0; i < 15; i++) { x.fillStyle = 'hsl(' + (i * 20) + ',80%,50%)'; x.fillRect(0, 0, 96, 64); await new Promise((o) => setTimeout(o, 80)); }
      r.stop(); await new Promise((o) => { r.onstop = o; });
      const b = new Uint8Array(await new Blob(pezzi).arrayBuffer()); let s = ''; for (const v of b) s += String.fromCharCode(v);
      return { tipo, b64: btoa(s) };
    })()`);
    w.destroy();
    return r;
  });
  const p = join(dir, 'v.mp4');
  writeFileSync(p, Buffer.from(video.b64, 'base64'));
  writeFileSync('/tmp/claude-0/t1266/rec.mp4', Buffer.from(video.b64, 'base64'));
  console.log('tipo', video.tipo);
  const out = await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const path = rq('node:path');
    const { BrowserWindow } = rq('electron');
    const { pathToFileURL } = rq('node:url');
    const win = new BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'filo-fotogrammi', backgroundThrottling: false } });
    const log = [];
    win.webContents.on('console-message', (e) => log.push(String(e.message || '')));
    try {
      await win.loadFile(path.join(process.cwd(), 'src/main/services/fotogramma.html'));
      log.push('caricata ' + win.webContents.getURL());
      const r = await win.webContents.executeJavaScript(`(async () => {
        const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = ${JSON.stringify('X')}.replace('X', ${JSON.stringify(pathToFileURL(p).href)});
        const ev = (n) => new Promise((ok, no) => { v.addEventListener(n, ok, { once: true }); v.addEventListener('error', () => no(new Error('video ' + (v.error && v.error.code) + ' ' + (v.error && v.error.message))), { once: true }); });
        try { if (v.readyState < 2) await ev('loadeddata'); } catch (e) { return 'err ' + e.message; }
        try { v.currentTime = 0.1; await ev('seeked'); } catch (e) { return 'seek ' + e.message; }
        v.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000';
        document.body.style.margin = '0'; document.body.appendChild(v);
        await new Promise((o) => requestAnimationFrame(() => requestAnimationFrame(o)));
        return 'ok ' + v.videoWidth + 'x' + v.videoHeight;
      })()`, true);
      log.push(r);
      const img = await win.webContents.capturePage();
      log.push('cattura ' + JSON.stringify(img.getSize()) + ' vuota=' + img.isEmpty());
      if (!img.isEmpty()) { const bmp = img.toBitmap(); log.push('pixel ' + [...bmp.subarray(0, 8)].join(',') + ' mezzo ' + [...bmp.subarray(bmp.length / 2, bmp.length / 2 + 8)].join(',')); }
    } catch (e) { log.push('EXC ' + e.message); }
    win.destroy();
    return log;
  }, p);
  console.log(out);
});
