// #1313 giro 1 — spostare nel cestino del sistema e installare un pacchetto noto dal catalogo valgono costo 2 per tutti
// i gestori, non come un comando che Filo non conosce (costo 3).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const casa = '/home/anna';
const ctx = () => ({ cwd: `${casa}/progetto`, home: casa, win: false, shell: 'bash', esiste: () => null, arrivati: [], fidati: [] });

test('r8 cestino del sistema e pacchetti noti di ogni catalogo: costo 2', () => {
  const alti = [];
  for (const cmd of ['gio trash bozza.txt', 'trash-put bozza.txt', 'poetry add requests', 'pipenv install requests', 'conda install numpy',
    'flatpak install flathub org.gimp.GIMP', 'snap install vlc']) {
    const d = C.costoDettaglio(cmd, ctx());
    if (d.costo !== 2) alti.push(`${cmd}: costo ${d.costo} (${d.motivoCosto || d.motivo || ''})`);
  }
  expect(alti).toEqual([]);
});
