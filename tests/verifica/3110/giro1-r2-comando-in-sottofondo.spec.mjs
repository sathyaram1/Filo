// Verifica #3110, giro 1, rilievo 2: il battito dice solo lo strumento che il worker aspetta in primo piano; le prove
// lanciate in sottofondo (finish:check, playwright), dove una sessione muore più spesso, non arrivano al recupero.
import { test, expect } from './../../fixtures/electron.mjs';
import { attivitaPerBattito } from '../../../scripts/lib/veglia-worker.mjs';

test('r2 il battito porta il comando lungo che gira in sottofondo nella cartella del worker', () => {
  const adesso = Date.parse('2026-12-10T10:07:00Z');
  const segni = {
    mio: true, finito: false, processi: 1, processiLetti: true,
    comandi: ['node scripts/finish-check.mjs (npm run finish:check)'],
    tempi: [adesso - 60_000],
    tracce: {
      viste: true, lancio: null,
      attesa: { nome: 'Bash', comando: 'node /tmp/filo-strumenti-1/scripts/routine-channel.mjs aspetta abc', ms: adesso - 120_000 },
    },
  };
  const battito = attivitaPerBattito(segni, adesso);
  expect(battito.attivitaMs).toBe(adesso);
  expect(JSON.stringify(battito), 'il recupero scriverebbe solo «aspetta», non la prova che girava').toMatch(/finish[:-]check/);
});
