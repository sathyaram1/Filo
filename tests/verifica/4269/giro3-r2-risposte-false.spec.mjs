import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { windowsFinto, chiedi } from './windowsFinto.mjs';

test('r2 con un aggiornamento che Filo lascia fuori, «aggiorna Windows» non risponde «è aggiornato»', async ({ app }) => {
  await windowsFinto(app);
  await home(app);
  for (const altro of [{ aggiornamento: true }, { chiede: true }]) {
    await app.evaluate((_e, a) => { const g = globalThis.__w; g.aggiornamenti = [g.agg('5040001', a)]; }, altro);
    await app.evaluate(() => globalThis.SN_SALUTE_MAIN._azzera());
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('filo_salute', null));
    expect.soft((await chiedi(app, { gruppo: 'windows' })).testo, JSON.stringify(altro)).not.toMatch(/Windows è aggiornato/);
  }
});

test('r2 un programma lasciato una volta, «togli Opera» lo trova o dice perché no', async ({ app }) => {
  await windowsFinto(app);
  await home(app);
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.lascia({ nome: 'Opera' }));
  const r = await chiedi(app, { nome: 'Opera' });
  expect(r.voci.includes('Opera') || /da non toccare|di lasciar/.test(r.testo), r.testo).toBe(true);
});

test('r2 un driver lasciato una volta, «aggiorna i driver» non risponde che non ce n\'è', async ({ app }) => {
  await windowsFinto(app);
  await home(app);
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.lascia({ nome: 'Driver della scheda video Intel' }));
  expect((await chiedi(app, { gruppo: 'driver' })).testo).not.toMatch(/Non trovo driver più nuovi/);
});
