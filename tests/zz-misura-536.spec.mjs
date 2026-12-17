// Esplorazione (si cancella): quanto costa leggere i segreti custoditi.
import { join } from 'node:path';
import { test } from './fixtures/electron.mjs';

test('misura', async ({ app }) => {
  const file = join(process.cwd(), 'src', 'main', 'services', 'porteUscita.js');
  const ms = await app.evaluate(async (_e, file) => {
    const P = process.mainModule.require(file);
    const t0 = Date.now(); await P.segretiCustoditi(); const a = Date.now() - t0;
    const t1 = Date.now(); await P.segretiCustoditi(); return [a, Date.now() - t1];
  }, file);
  console.log('[misura] segretiCustoditi', ms);
});
