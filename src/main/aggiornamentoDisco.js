// L'installatore scaricato sul disco: la sua impronta e il suo lancio. Quando usarlo lo decide updater.js.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

function sha512(file) {
  return new Promise((resolve) => {
    const h = crypto.createHash('sha512');
    fs.createReadStream(file, { highWaterMark: 1024 * 1024 })
      .on('error', () => resolve(null))
      .on('data', (d) => h.update(d))
      .on('end', () => resolve(h.digest('base64')));
  });
}

// L'installatore è quello che electron-updater ha verificato: stesso nome e stessa impronta nella sua cache.
async function installatoreValido(p) {
  try {
    if (!p || !p.file || !fs.statSync(p.file).isFile()) return false;
    const info = JSON.parse(fs.readFileSync(path.join(path.dirname(p.file), 'update-info.json'), 'utf8'));
    if (!info || info.fileName !== path.basename(p.file) || info.sha512 !== p.sha512) return false;
    return (await sha512(p.file)) === p.sha512;
  } catch (_) {
    return false;
  }
}

function avviaProcesso(cmd, argv) {
  return new Promise((resolve) => {
    try {
      const figlio = spawn(cmd, argv, { detached: true, stdio: 'ignore', windowsHide: false });
      figlio.once('spawn', () => { try { figlio.unref(); } catch (_) {} resolve(true); });
      figlio.once('error', (e) => { console.error('[updater] installatore non avviato:', e?.message || e); resolve(false); });
    } catch (e) {
      console.error('[updater] installatore non avviato:', e?.message || e);
      resolve(false);
    }
  });
}

module.exports = { installatoreValido, avviaProcesso };
