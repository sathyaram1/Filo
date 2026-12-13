// #3131 giro 1 — un disegno cambiato di significato non resta dove serviva quello vecchio: «terminal» ora è Ispeziona
// (il riquadro col puntatore), «readAloud» ora è Leggi (la A che parla).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
globalThis.self = globalThis;
require(join(ROOT, 'src', 'shared', 'nomiPermessi.js'));
const P = globalThis.SN_NOMI_PERMESSI;

test('r1 il permesso degli strumenti musicali non ha l\'icona di Leggi', () => {
  const parte = P.PARTI && P.PARTI.strumenti;
  expect(parte, 'il permesso degli strumenti c\'è').toBeTruthy();
  expect(parte.icona, 'nella lista dei permessi').not.toBe('readAloud');
  const shell = readFileSync(join(ROOT, 'src', 'renderer', 'shell.js'), 'utf8');
  const riga = shell.split('\n').find((r) => r.includes('strumenti musicali collegati')) || '';
  expect(riga, 'nella domanda del sito').not.toContain('\'readAloud\'');
});

test('r1 la carta «Comando in corso» della home non ha l\'icona di Ispeziona', () => {
  const carte = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard-carte.js'), 'utf8');
  const riga = carte.split('\n').find((r) => r.includes('tipo: \'lavoro\'') && r.includes('icona:')) || '';
  expect(riga, 'la carta del lavoro c\'è').not.toBe('');
  expect(riga).not.toContain('\'terminal\'');
});
