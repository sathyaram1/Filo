// #3802, giro 1: gli esiti che il sistema registra davvero arrivano al controllo di sicurezza, non solo «fail» con motivi.
import { test, expect } from '@playwright/test';
import { serverCtx } from '../../../scripts/lib/dispatch-run.mjs';
import { buildPayload } from '../../../scripts/lib/dispatch-payload.mjs';

const SHA = 'a'.repeat(40);
const AT = '2026-12-24T10:00:00.000Z';
const MOTIVI = [{ tipo: 'allargamento_manutentore', voci: ['leggiRapporti'] }];
const fascicolo = (controlloPrecedente) => {
  const bucket = { role: 'secaudit', id: 'A', num: '#1', branch: 'worker/A' };
  return buildPayload(bucket, serverCtx(bucket, { payload: { controlloPrecedente } }, 'DIFF')).controlloPrecedente;
};

test('r1: un controllo saltato dall\'owner arriva coi motivi già accettati', () => {
  const p = fascicolo({ esito: 'saltato', sha: SHA, at: AT, motivi: MOTIVI, saltoDellOwner: { at: AT, motivi: MOTIVI } });
  expect(p && p.sha).toBe(SHA);
  expect(p.saltoDellOwner.motivi).toContain('leggiRapporti');
});

test('r1: un controllo passato, che non ha motivi, arriva anche se il campo dei motivi manca', () => {
  const p = fascicolo({ esito: 'pass', sha: SHA, at: AT });
  expect(p && [p.esito, p.sha]).toEqual(['pass', SHA]);
});
