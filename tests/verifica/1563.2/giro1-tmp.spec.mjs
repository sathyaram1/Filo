import { test } from '../../fixtures/electron.mjs';

test('foto del quaderno', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    const s = await C.carica();
    const ts = new Date(Date.now() - 2 * 864e5).toISOString();
    await globalThis.SN_FILO_CHATS.append('a', { role: 'user', text: 'mail al relatore', ts });
    s.giorni.push({ id: 'g', giorno: ts.slice(0, 10), testo: 'l\'altro ieri: mail al relatore', ore: [], fonti: [`a|${ts}`] });
    s.da = ts; s.a = new Date().toISOString();
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '- Si chiama Marta', PREFERENZE: '- Preferisce risposte corte' });
  });
  const page = await openTab('filo://quaderno/quaderno.html');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/v-prima-dopo.png' });
});
