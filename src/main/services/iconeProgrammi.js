// L'icona vera di un programma per le righe dell'app Batteria (#2407), come immagine da mettere nella pagina. Su Windows e
// Mac la dà il sistema dal percorso del programma, su Linux si cerca nel tema delle icone il nome scritto nella sua voce
// del menu. Prove: tests/unit/iconeProgrammi.test.mjs.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const RIPROVA_MS = 10 * 60 * 1000;
// Le icone dei programmi stanno sotto i 100 KB; oltre questo la riga aspetterebbe un'immagine da fotografia.
const PESO_MAX = 512 * 1024;
const TAGLIE = ['48x48', '64x64', '32x32', '128x128', '96x96', '256x256', 'scalable', '512x512', '24x24', '16x16'];
const TIPI = { '.png': 'image/png', '.svg': 'image/svg+xml' };

function fileIconaLinux(nome, { radice = '/', casa = os.homedir() } = {}) {
  const c = (f) => { try { const s = fs.statSync(f); return s.isFile() && s.size > 0 && s.size <= PESO_MAX && TIPI[path.extname(f).toLowerCase()] ? f : null; } catch (_) { return null; } };
  if (path.isAbsolute(nome)) return c(nome);
  // Un nome del tema, mai un percorso: uno con le barre uscirebbe dalle cartelle delle icone.
  if (!/^[^/\\]+$/.test(nome)) return null;
  const senza = nome.replace(/\.(png|svg|xpm)$/i, '');
  const temi = [path.join(casa, '.local/share/icons/hicolor'), ...['usr/local/share', 'usr/share', 'var/lib/flatpak/exports/share'].map((d) => path.join(radice, d, 'icons/hicolor'))];
  for (const taglia of TAGLIE) {
    for (const t of temi) for (const e of Object.keys(TIPI)) { const f = c(path.join(t, taglia, 'apps', senza + e)); if (f) return f; }
  }
  for (const e of Object.keys(TIPI)) { const f = c(path.join(radice, 'usr/share/pixmaps', senza + e)); if (f) return f; }
  return null;
}
async function daLinux(nome) {
  const f = fileIconaLinux(nome);
  return f ? `data:${TIPI[path.extname(f).toLowerCase()]};base64,${(await fs.promises.readFile(f)).toString('base64')}` : '';
}

const lette = new Map();
// '' se non c'è: chi disegna lascia il posto vuoto invece di mettere un disegno uguale per tutti.
function iconaDi(da) {
  if (!da) return Promise.resolve('');
  const c = lette.get(da);
  if (c && (c.buona || Date.now() - c.quando < RIPROVA_MS)) return c.p;
  const voce = { quando: Date.now(), buona: false, p: null };
  voce.p = (process.platform === 'linux' ? daLinux(da) : require('./barraSiti').iconaDelProgramma(da)).catch(() => '').then((x) => { voce.buona = !!x; return x || ''; });
  lette.set(da, voce);
  return voce.p;
}

module.exports = { iconaDi, fileIconaLinux };
