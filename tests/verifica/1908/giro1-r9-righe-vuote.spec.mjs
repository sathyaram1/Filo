// Verifica #1908 giro 1, r9: un fatto che ripete il titolo («Diventa: disattivato» sotto «Spegnere il blocco dei popup?»).
import { test, expect } from '../../fixtures/electron.mjs';

test('r9 nessun fatto ripete il titolo', async ({ app }) => {
  for (const chiave of ['blocco_popup', 'aggiornamenti_automatici', 'navigazione_sicura']) {
    const r = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'IMPOSTA_PREFERENZA', chiave, valore: 'no' });
    expect(r.needsConfirm, chiave).toBe(3);
    expect(r.riquadro.fatti.join('\n'), `«Spegnere …» dice già che si spegne (${chiave})`).not.toMatch(/^Diventa: (disattivat|spent)/m);
  }
});
