// Verifica #3411, giro 2, rilievo 1: un caso che una corsa completa ha saltato (skip per la macchina di GitHub, o fermo dietro un
// caso rotto dello stesso gruppo) vale verde, e la sua segnalazione va a catalogo senza che nessuno l'abbia provato. Filo non si apre.

import { test, expect } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { righeRegistro, verdetto } = await import('../../../scripts/suite-verdict.mjs');
const { leggiRegistro } = await import('../../../scripts/lib/rossiSuite.mjs');
const { casiDellaSuite } = await import('../../../scripts/lib/giro-suite.mjs');

const SPEC = 'tests/finto-3411.spec.mjs';
const SORGENTE = "test('gira e passa', () => {});\ntest('serve xdotool', () => {});\ntest.describe('in serie', () => {\n  test('il primo', () => {});\n  test('il secondo', () => {});\n});\n";

/** Un caso come lo scrive Playwright nel JSON: lo stato finale e i suoi tentativi. */
const caso = (title, line, status, stati) => ({ title, line, file: 'finto-3411.spec.mjs', tests: [{ status, results: stati.map((s) => ({ status: s, duration: 0 })) }] });

const ESITO = {
  errors: [],
  suites: [{
    title: 'finto-3411.spec.mjs', file: 'finto-3411.spec.mjs',
    specs: [caso('gira e passa', 1, 'expected', ['passed']), caso('serve xdotool', 2, 'skipped', ['skipped'])],
    suites: [{ title: 'in serie', file: 'finto-3411.spec.mjs',
      specs: [caso('il primo', 4, 'unexpected', ['failed', 'failed', 'failed']), caso('il secondo', 5, 'skipped', ['skipped', 'skipped', 'skipped'])] }],
  }],
};

/** Cosa dice il giro di lettura di una segnalazione che nomina `titolo`, davanti a due corse complete con quell'esito. */
function suiteDi(titolo) {
  const main = mkdtempSync(join(tmpdir(), 'filo-3411-'));
  try {
    mkdirSync(join(main, 'tests'));
    writeFileSync(join(main, SPEC), SORGENTE);
    const registro = leggiRegistro(righeRegistro(verdetto(ESITO, [])).join('\n'));
    expect(registro.completo).toBe(true);
    const corse = [11, 12].map((g) => ({ id: g, sha: `s${g}`, url: '', quando: `2026-12-${g}T00:00:00Z`, registro }));
    const { casi } = casiDellaSuite([{ numero: '1', rossi: [SPEC], natoIl: '2026-12-10T00:00:00.000Z' }],
      { leggi: () => corse, main, testo: () => `Rosso su main: ${SPEC} «${titolo}»` });
    return casi.get('1')?.suite || 'non si sa';
  } finally { rmSync(main, { recursive: true, force: true }); }
}

test('controllo: il caso che ha girato è verde, quello rotto è rosso', () => {
  expect([suiteDi('gira e passa'), suiteDi('il primo')]).toEqual(['verde', 'rossa']);
});

test('r1 il caso che la macchina di GitHub salta sempre non è verde', () => {
  expect(suiteDi('serve xdotool')).not.toBe('verde');
});

test('r1 il caso rimasto fermo dietro un altro rotto dello stesso gruppo non è verde', () => {
  expect(suiteDi('il secondo')).not.toBe('verde');
});
