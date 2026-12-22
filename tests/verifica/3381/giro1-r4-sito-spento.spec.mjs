// #3381, rilievo 4: «Riprova» verso un sito spento lo dice subito, non dopo venti secondi di riga «in corso».
import { test, expect } from '../../fixtures/electron.mjs';
import { sitoOccupato, elenco, riga, riprova } from './aiuti.mjs';

test('r4 sito spento: «Riprova» dice non riuscito entro pochi secondi', async ({ shell, openTab }) => {
  test.setTimeout(120_000);
  const sito = await sitoOccupato('spento.pdf');
  let chiuso = false;
  try {
    const page = await openTab(`${sito.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell)).find((x) => x.filename === 'spento.pdf'); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
    await sito.close();
    chiuso = true;
    const t0 = Date.now();
    expect(await riprova(shell, r.id)).toMatchObject({ ok: true });
    await expect.poll(async () => (await riga(shell, r.id))?.state, { timeout: 60000, intervals: [100] }).toBe('interrupted');
    expect(Date.now() - t0).toBeLessThan(8000);
  } finally { if (!chiuso) await sito.close(); }
});
