// La regola delle uscite provata senza aprire Filo: il file col codice si apre in un programma e si mette nel cestino.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

test('r2 il file col codice si apre in un editor e si mette nel cestino', async () => {
  test.skip(process.platform === 'win32', 'i comandi di prova sono per bash');
  for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil']) require(join(ROOT, 'src', 'shared', `${f}.js`));
  const Dopo = require(join(ROOT, 'src', 'main', 'services', 'usciteDopoUnCodice.js'));
  const casa = realpathSync(mkdtempSync(join(tmpdir(), 'filo-apre-')));
  const letti = [{ valore: '482913', regola: 'codice', fonte: 'da una mail' }];
  const fermato = async (comando) => {
    const action = { type: 'ESEGUI_COMANDO', comando };
    const base = { home: casa, cwd: casa, win: false, maiuscole: false, reti: [], esiste: () => null };
    return globalThis.SN_URL_EXFIL.valutaUscita(action, { letti, ...await Dopo.delComando(action, base, 'bash', { appunti: async () => '' }) }).blocca;
  };
  try {
    expect(await fermato("echo '482913' > ~/codice.txt")).toBe(false);
    writeFileSync(join(casa, 'codice.txt'), '482913\n');
    const fermi = [];
    for (const c of ['xdg-open ~/codice.txt', 'gedit ~/codice.txt', 'nano ~/codice.txt', 'code ~/codice.txt', 'open -e ~/codice.txt', 'open -a TextEdit ~/codice.txt', 'gio trash ~/codice.txt']) if (await fermato(c)) fermi.push(c);
    expect(fermi).toEqual([]);
  } finally { rmSync(casa, { recursive: true, force: true }); }
});
