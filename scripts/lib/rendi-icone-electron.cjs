// Il processo Electron della prova alla cieca delle icone: legge un lavoro JSON ([{ html, larghezza, altezza, file }]),
// fotografa ogni pagina fuori schermo e scrive i PNG. Lo lancia scripts/prova-icone-alla-cieca.mjs, mai l'app.
// Esce 0 se tutti i PNG sono scritti, 1 altrimenti (l'errore su stderr).

const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();

async function fotografa(win, voce) {
  win.setContentSize(voce.larghezza, voce.altezza);
  await win.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(voce.html).toString('base64')}`);
  await new Promise((r) => setTimeout(r, 120));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: voce.larghezza, height: voce.altezza });
  if (img.isEmpty()) throw new Error(`fotografia vuota per ${voce.file}`);
  writeFileSync(voce.file, img.toPNG());
}

app.whenReady().then(async () => {
  const lavoro = JSON.parse(readFileSync(process.argv[process.argv.length - 1], 'utf8'));
  const win = new BrowserWindow({ show: false, width: 800, height: 600, useContentSize: true, webPreferences: { offscreen: true, sandbox: true } });
  try {
    for (const voce of lavoro) await fotografa(win, voce);
    app.exit(0);
  } catch (e) {
    process.stderr.write(`${e && e.stack ? e.stack : e}\n`);
    app.exit(1);
  }
});
