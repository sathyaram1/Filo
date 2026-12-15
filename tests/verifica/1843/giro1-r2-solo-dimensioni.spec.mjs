// #1843 giro 1 — chiedere quanto occupano le cartelle non legge nessun file: `du` con un ordinamento o su un jolly
// che comprende la cartella dati non deve fermarsi col motivo delle chiavi, come non si ferma `du -sh ~/*` da solo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/urlNav.js');
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;

const LINUX = {
  win: false, maiuscole: false, shell: 'bash', home: '/home/mario', cwd: '/home/mario',
  datiFilo: ['/home/mario/.config/Filo'], variabili: { HOME: '/home/mario' },
};
const MAC = {
  win: false, maiuscole: true, shell: 'zsh', home: '/Users/mario', cwd: '/Users/mario',
  datiFilo: ['/Users/mario/Library/Application Support/Filo'], variabili: { HOME: '/Users/mario' },
};

test('r2 le dimensioni delle cartelle si chiedono anche con la cartella dati nel conto', () => {
  // Il confronto: senza ordinamento passa già.
  expect(C.toccaDatiFilo('du -sh ~/*', LINUX)).toBe(false);
  for (const [ctx, cmd] of [
    [LINUX, 'du -sh ~/* | sort -h'],
    [LINUX, 'du -ah ~ | sort -h | tail'],
    [LINUX, 'du -sh ~/.config/*'],
    [MAC, 'du -sh ~/Library/Application\\ Support/*'],
  ]) expect(C.toccaDatiFilo(cmd, ctx), `${ctx.shell}: ${cmd}`).toBe(false);
});
