// #2401, giro 5 — la riga di novità promette che passare in rassegna una cartella non chiede niente: le forme più
// comuni con una parola della shell o un `cd` fra parentesi dentro il ciclo chiedono ancora.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

test.skip(process.platform === 'win32', 'sh e bash');

for (const [nome, riga] of [
  ['continue', 'for f in *.txt; do [ -f "$f" ] || continue; cat "$f"; done'],
  ['true', 'for f in *.txt; do grep a "$f" || true; done'],
  ['cd fra parentesi', 'for d in src altra; do (cd "$d" && ls); done'],
]) {
  test(`r2 — un ciclo di sole letture con ${nome} parte da solo`, async ({ app, openTab }) => {
    const dir = mkdtempSync(path.join(homedir(), 'filo-2401-'));
    try {
      for (const d of ['src', 'altra']) { mkdirSync(path.join(dir, d)); writeFileSync(path.join(dir, d, 'a.txt'), 'ciao'); }
      writeFileSync(path.join(dir, 'a.txt'), 'ciao');
      await openTab('filo://newtab/');
      const esegui = (comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando, spiegazione: 'Leggo' });
      const cambio = await esegui(`cd "${dir}"`);
      expect(cambio.executed, 'la cartella di prova si apre').toBe(true);
      const esito = await esegui(riga);
      expect(esito.executed, `parte da solo: ${JSON.stringify(esito.parti || esito.output)}`).toBe(true);
      expect(String(esito.output.stdout)).toMatch(/ciao|a\.txt/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}
