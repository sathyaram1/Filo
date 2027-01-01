// #2401 giro 2, r2 — passare in rassegna una cartella guardando se ogni voce è un file o una cartella non chiede conferma.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

test('r2 un ciclo che guarda se ogni voce della cartella è un file o una cartella parte da solo', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'i cicli letti dalla grammatica sono di sh, bash e zsh');
  await openTab('filo://newtab/');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  const dir = mkdtempSync(join(homedir(), 'filo-verifica-2401-'));
  try {
    mkdirSync(join(dir, 'sotto'));
    writeFileSync(join(dir, 'sotto', 'dentro.txt'), 'a');
    const esiti = [];
    for (const ciclo of ['for f in *; do if [ -d "$f" ]; then ls "$f"; fi; done', 'for f in *; do test -d "$f" && ls "$f"; done']) {
      const comando = `cd "${dir}"; ${ciclo}`;
      const r = await app.evaluate((_e, c) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando: c }, {}), comando);
      esiti.push([ciclo, !!r.executed, String((r.output && r.output.stdout) || '').includes('dentro.txt')]);
    }
    expect(esiti.filter(([, partito, letto]) => !partito || !letto)).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
