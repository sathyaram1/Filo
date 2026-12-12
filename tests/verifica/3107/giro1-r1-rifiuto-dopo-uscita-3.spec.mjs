// Verifica #3107 giro 1: dopo un'uscita 3 della veglia il biglietto è già rilasciato, e rilanciare la veglia risponde
// «Worker finito, riparti dal passo 0». Il rifiuto di TaskStop non deve mandare chi guida il giro a riaprirlo.
import { test, expect } from '@playwright/test';
import { decidi } from '../../../scripts/lib/orchestratore-cieco.mjs';
import { veglia, TESTO_FINITO } from '../../../scripts/lib/veglia-worker.mjs';

test('r1 TaskStop rifiutato dopo un\'uscita 3: il rifiuto dice di chiudere il giro, non di rilanciare la veglia', async () => {
  const input = { hook_event_name: 'PreToolUse', tool_name: 'TaskStop', session_id: 's1', tool_input: { task_id: 'w1' } };
  const o = decidi(input, { sessione: 's1', creato: Date.now() - 1000, registro: { testo: '{"voci":[]}' }, fermata: { errore: 'ENOENT' } });
  const motivo = o && o.hookSpecificOutput && o.hookSpecificOutput.permissionDecisionReason;
  expect(o.hookSpecificOutput.permissionDecision).toBe('deny');
  // La veglia rilanciata su un biglietto già rilasciato (marcatore morto) dice di ripartire: un giro nuovo, non chiuso.
  const dopo = await veglia({ leggi: async () => ({ mio: true, finito: true, tempi: [] }), rilascia: () => ({ ok: true }) });
  expect(dopo.testo).toBe(TESTO_FINITO);
  expect(motivo, 'il rifiuto deve distinguere il caso in cui la veglia è già uscita con 3').toMatch(/3[\s\S]{0,160}chiudi il giro/);
});
