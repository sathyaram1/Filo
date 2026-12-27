import { test, expect } from '@playwright/test';
import { contoSessioni, righeSessioni } from '../../../scripts/lib/manutentore-rapporti.mjs';

test('r1 la spesa di Opus 5.6 non porta accanto il nome di Opus 5.5', () => {
  const righe = righeSessioni(contoSessioni([
    { ticket: 'a', role: 'verifier', report: { costUsd: 3, models: ['claude-opus-5-6'] } },
  ]));
  const riga = righe.find((r) => r.includes('claude-opus-5-6'));
  expect(riga).toContain('3.00 $');
  expect(riga).not.toContain('Opus 5.5');
});
