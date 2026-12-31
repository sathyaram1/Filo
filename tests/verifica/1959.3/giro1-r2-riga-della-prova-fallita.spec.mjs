// La riga d'errore del rapporto è quella della prova fallita, nelle due uscite in cui oggi ne prende un'altra.
import { test, expect } from '@playwright/test';
import { rigaErrore } from '../../../scripts/lib/righe-rapporto.mjs';

test('r2 una prova «da fare» (TODO), che non fa fallire la corsa, non copre quella fallita', () => {
  const uscita = [
    'Exit code 1', 'TAP version 13',
    'not ok 1930 - attesa, deve fermare: eval assegnato a un altro nome # TODO la chiude un altro feedback',
    'ok 1931 - passa', 'not ok 1932 - la prova che cade davvero', '# fail 1', '# todo 1',
  ].join('\n');
  expect(rigaErrore(uscita)).toContain('la prova che cade davvero');
});

test('r2 con l\'uscita tagliata nel mezzo, ciò che stampa una prova passata non diventa l\'errore', () => {
  const uscita = [
    'Exit code 1', 'TAP version 13', '# [updater] errore Error: rete caduta', '# Subtest: aggiornamento', 'ok 1 - aggiornamento',
    '... [6155 characters truncated] ...', 'ok 122 - altra prova che passa', '# pass 121', '# fail 1',
  ].join('\n');
  expect(rigaErrore(uscita)).not.toContain('rete caduta');
});
