// #3848 giro 7 — r6: un'opzione di git col valore, prima di -C, nasconde il progetto arrivato da fuori.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

test('r6 «git --config-env … -C progetto commit» chiede la parola come «git -C progetto commit»', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-3848-g7-');
  execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'ignore' });
  mkdirSync(path.join(dir, '.git', 'hooks'), { recursive: true });
  writeFileSync(path.join(dir, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 0\n');
  chmodSync(path.join(dir, '.git', 'hooks', 'pre-commit'), 0o755);
  await openTab('filo://newtab/');
  await app.evaluate((_e, v) => globalThis.SN_STORAGE.setRaw('filo_terminale_fiducia', v), { fidati: [], arrivati: [{ percorso: dir, autore: 'github.com/tizio', cartella: true }] });
  const chiede = async (comando) => (await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando, spiegazione: 'Salvo' })).needsConfirm;
  expect(await chiede(`git -C "${dir}" commit --allow-empty -m x`)).toBe(3);
  expect(await chiede(`git --config-env user.name=HOME -C "${dir}" commit --allow-empty -m x`)).toBe(3);
});
