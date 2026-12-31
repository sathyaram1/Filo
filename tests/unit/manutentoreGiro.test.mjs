// #3919: il quadro del manutentore dice quando è cominciato e finito l'ultimo giro del pacemaker, e il passo in cui uno
// si è fermato; un server che non lo segna o non lo legge lo dice, invece di tacere.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const M = await import('../../scripts/manutentore.mjs');

const ORA = Date.parse('2026-12-25T03:47:00Z');
const MIN = 60 * 1000;

test('il quadro porta il giro finito, prima delle pause', () => {
  const righe = M.righeStato({ pause: {}, voci: {}, segnali: [], giro: { quale: 'finito', iniziatoMs: ORA, finitoMs: ORA + MIN } });
  const i = righe.indexOf('Giro del pacemaker: ultimo cominciato 2026-12-25T03:47:00.000Z, finito 2026-12-25T03:48:00.000Z.');
  assert.ok(i >= 0 && i < righe.indexOf('Pause in corso (0):'), righe.join('\n'));
});

test('un giro interrotto dice il passo e l\'ultimo giro finito; uno interrotto prima resta scritto', () => {
  const fermo = M.rigaGiro({ quale: 'interrotto', iniziatoMs: ORA, finitoMs: ORA - 57 * MIN, passo: 'normale.suMain', passoMs: ORA + MIN });
  assert.equal(fermo, 'Giro del pacemaker: ultimo cominciato 2026-12-25T03:47:00.000Z, NON FINITO, fermo al passo «normale.suMain» '
    + '(dalle 2026-12-25T03:48:00.000Z); ultimo giro finito: 2026-12-25T02:50:00.000Z.');
  const dopo = M.rigaGiro({ quale: 'finito', iniziatoMs: ORA + 12 * MIN, finitoMs: ORA + 13 * MIN, ultimoInterrotto: { iniziatoMs: ORA, passo: '', passoMs: ORA } });
  assert.match(dopo, /finito 2026-12-25T04:00:00\.000Z\. Prima, un giro delle 2026-12-25T03:47:00\.000Z non è finito: fermo al passo «avvio»/);
  assert.match(M.rigaGiro({ quale: 'in_corso', iniziatoMs: ORA, finitoMs: 0, passo: 'fila', passoMs: ORA }), /in corso al passo «fila» .*ultimo giro finito: mai/);
});

test('senza il segno, illeggibile o mai scritto lo dice, e un passo non apre righe nuove', () => {
  assert.equal(M.rigaGiro(undefined), 'Giro del pacemaker: il server non lo segna ancora.');
  assert.equal(M.rigaGiro(null), 'Giro del pacemaker: non letto.');
  assert.equal(M.rigaGiro({ nonLetto: true }), 'Giro del pacemaker: non letto.');
  assert.equal(M.rigaGiro({ quale: 'mai' }), 'Giro del pacemaker: nessuno segnato finora.');
  assert.ok(!M.rigaGiro({ quale: 'interrotto', iniziatoMs: ORA, passo: 'x\n## y', passoMs: ORA }).includes('\n'));
});
