import { test } from '../../fixtures/electron.mjs';
import { QUADERNO, semina } from './semina.mjs';

test('foto del quaderno', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await semina(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '- Si chiama Marta', PREFERENZE: '- Preferisce risposte corte' }));
  const page = await openTab(QUADERNO);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/v-prima-dopo.png' });
});
