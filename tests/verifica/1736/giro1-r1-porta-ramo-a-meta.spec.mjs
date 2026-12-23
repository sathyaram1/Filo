// Rilievo 1 del giro 1 (#1736): porta-ramo sbaglia a capire se è a metà di un lavoro già cominciato.

import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cloneDelServer, committa, git, lancia, scrivi } from './aiuti.mjs';

test('r1 un conflitto risolto tenendo per intero la versione di qui si chiude rilanciando lo stesso comando', () => {
  const { app, clone } = cloneDelServer();
  committa(clone, 'f.txt', 'mio\n');
  expect(lancia(app, 'porta-ramo', clone, 'worker/primo').testo).toMatch(/conflitto in f\.txt/);
  scrivi(clone, 'f.txt', 'mio\n');
  const r = lancia(app, 'porta-ramo', clone, 'worker/primo');
  expect(r.code, r.testo).toBe(0);
  expect(git(clone, 'status', '--porcelain')).toBe('');
});

test('r1 dopo un «Niente da portare», con modifiche aperte il tentativo dopo non viene dato per portato', () => {
  for (const inScena of [false, true]) {
    const { app, clone } = cloneDelServer();
    expect(lancia(app, 'porta-ramo', clone, 'worker/primo').code).toBe(0);
    expect(lancia(app, 'porta-ramo', clone, 'worker/primo').testo).toMatch(/Niente da portare/);
    scrivi(clone, 'f.txt', 'lavoro mio\n');
    if (inScena) git(clone, 'add', '-A');
    const r = lancia(app, 'porta-ramo', clone, 'worker/secondo');
    expect(r.code !== 0 || existsSync(join(clone, 'altro.txt')), `in scena ${inScena}: ${r.testo}`).toBe(true);
  }
});
