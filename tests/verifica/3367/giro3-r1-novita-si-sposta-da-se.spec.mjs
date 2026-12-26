// #3367, giro dopo il riallineamento: la riga di novità del ramo segue da sé la prossima versione quando main ne pubblica una.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import '../../../src/shared/novitaFusione.js';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const git = (...a) => execFileSync('git', a, { cwd: RADICE, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

test('r1 esce una versione su main: la fusione porta la riga del ramo nel blocco nuovo senza intervento', () => {
  const N = globalThis.SN_NOVITA_FUSIONE;
  const comune = git('merge-base', 'HEAD', 'origin/main').trim();
  const base = git('show', `${comune}:${N.FILE}`);
  const ramo = readFileSync(path.join(RADICE, N.FILE), 'utf8');
  const uscita = /version: '(\d+\.\d+\.\d+)'/.exec(base)[1];
  const u = N.uniscaNovita({ base, main: base, ramo, manifesto: { version: uscita }, oggi: '2026-12-22' });
  expect(u.ok, u.motivo).toBe(true);
  expect(u.aggiunte.some((a) => a.riga.includes('Se una tua segnalazione è stata unita ad altre'))).toBe(true);
});
