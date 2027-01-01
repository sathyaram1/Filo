import { test, expect } from '../../fixtures/electron.mjs';
import { computer, DISCO_JS, MB } from './aiuto.mjs';

test('r17: spegnere la lettura del disco ferma quella avviata a mano', async ({ app }) => {
  const pc = await computer(app);
  pc.scrivi('Archivio/a.zip', Buffer.alloc(2 * MB, 'a'), 100);
  await pc.controlla();
  await app.evaluate(async (_e, DISCO_JS) => {
    const D = process.mainModule.require(DISCO_JS);
    // Un disco che non finisce finché qualcuno non ferma.
    D.cammina = async (_st, o) => { while (!o.segnale.aborted) await new Promise((r) => setTimeout(r, 50)); return false; };
    await globalThis.SN_SALUTE_MAIN.leggiTutto();
  }, DISCO_JS);
  const stato = () => app.evaluate(async () => (await globalThis.SN_SALUTE_MAIN.perPreferenze()).lunga.stato);
  await expect.poll(stato).toBe('lavora');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ salute: { spazio: false } }));
  await pc.controlla();
  await expect.poll(stato, { timeout: 5000 }).not.toBe('lavora');
});
