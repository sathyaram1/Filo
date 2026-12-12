// Verifica #3110, giro 2, rilievo 1: i comandi in sottofondo che il battito porta al recupero sono i primi tre processi
// della cartella, e il primo è sempre l'involucro della shell di Claude Code: la seconda prova lanciata insieme non arriva.
import { test, expect } from './../../fixtures/electron.mjs';
import { attivitaPerBattito } from '../../../scripts/lib/veglia-worker.mjs';

test('r1 il battito dice tutte le prove lanciate in sottofondo, non l\'involucro della shell', () => {
  const adesso = Date.parse('2026-12-10T10:07:00Z');
  // I processi come li legge la veglia in un contenitore delle routine: finish:check e una prova del giro lanciati
  // insieme, ognuno dentro il suo involucro della shell (testo già tagliato dalla lettura dei processi).
  const involucro = '/bin/bash -c source /root/.claude/shell-snapshots/snapsh….sh 2>/dev/null || true && \\builtin export BUN_OPTIONS="--smol${BUN_OPTIONS:+ $BUN_OPTIONS}" && \\built…';
  const comandi = [
    involucro,
    'npm run finish:check',
    'sh -c node scripts/finish-local.mjs --check',
    'node scripts/finish-local.mjs --check',
    '/opt/node22/bin/node /tmp/filo-fusione-g4MpNe/ramo/scripts/run-unit-tests.mjs',
    involucro,
    'npm exec playwright test tests/verifica/3110',
    '/opt/node22/bin/node /tmp/filo-lavori/1/node_modules/.bin/playwright test tests/verifica/3110',
  ];
  const segni = {
    mio: true, finito: false, processi: comandi.length, processiLetti: true, comandi,
    tempi: [adesso - 60_000],
    tracce: { viste: true, lancio: null, attesa: { nome: 'Bash', comando: 'node routine-channel.mjs aspetta abc', ms: adesso - 120_000 } },
  };
  const sottofondo = String(attivitaPerBattito(segni, adesso).inSottofondo || '');
  expect(sottofondo, 'il primo posto va all\'involucro della shell, che non dice niente').not.toMatch(/shell-snapshots/);
  expect(sottofondo, 'la prova del giro lanciata accanto a finish:check finisce in «e altri»').toMatch(/playwright test tests\/verifica\/3110/);
  expect(sottofondo).toMatch(/finish:check/);
});
