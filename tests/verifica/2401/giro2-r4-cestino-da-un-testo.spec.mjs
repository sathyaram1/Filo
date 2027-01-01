// #2401 giro 2, r4 — un comando che stampa un testo con dentro «>» non sposta nel cestino il file nominato dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

test('r4 un documento con dentro «bozza > note.txt» si stampa e note.txt resta al suo posto', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'i documenti della shell sono di sh, bash e zsh');
  await openTab('filo://newtab/');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  const dir = mkdtempSync(join(homedir(), 'filo-verifica-2401-'));
  const note = join(dir, 'note.txt');
  writeFileSync(note, 'le mie note');
  try {
    const comando = `cat <<E\nbozza > ${note}\nE`;
    const r = await app.evaluate((_e, c) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando: c }, {}), comando);
    expect({ partito: !!r.executed, resta: existsSync(note) }, JSON.stringify(r)).toEqual({ partito: true, resta: true });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
