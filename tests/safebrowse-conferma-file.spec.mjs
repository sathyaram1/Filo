// #965.2 — «Continua» su un file travestito vale solo per quel file: accettato fattura.pdf.exe da un sito, la sua pagina
// d'accesso dubbia avvisa ancora, sia per il giudizio AI sia per la password chiesta su una connessione non cifrata.
// Le altre conferme dei file: tests/safebrowse-link-prima-del-clic.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { serviSiti } from './helpers/reteChiusa.mjs';
import { vistaAvviso, copertura } from './helpers/avvisoSito.mjs';
import { scheda, nellaScheda, fuocoAllaPagina, clicVero, finite, MODULO } from './helpers/sitiConNomi.mjs';

for (const schema of ['https', 'http']) {
  test(`accettato un file travestito, la pagina d'accesso dubbia dello stesso sito avvisa ancora (${schema})`, async ({ app, openTab }) => {
    await serviSiti(app, {
      'forum965.com/': `<title>Forum</title><a id="file" style="display:block;padding:20px" href="${schema}://file965.com/fattura.pdf.exe">la fattura</a>`,
      'file965.com/fattura.pdf.exe': { corpo: 'MZ00', tipo: 'application/octet-stream' },
      'file965.com/accesso': MODULO,
    }, { schemi: [schema] });
    await app.evaluate(() => {
      globalThis.SN_SAFEBROWSE.setProviders({
        gsb: null, gsbPeek: null, rdap: null, ct: null, sandbox: null, destinazione: null,
        llm: async (meta) => (meta.host === 'file965.com' && meta.hasPassword
          ? { suspicious: true, reasonKey: null, reason: null, confidence: 'high' } : { suspicious: false, reason: null }),
      });
      globalThis.SN_SAFEBROWSE.configure = () => {};
    });
    const page = await openTab(`${schema}://forum965.com/`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await fuocoAllaPagina(app);
    await clicVero(app, '#file');
    const avviso = await vistaAvviso(app);
    const continua = avviso.getByRole('button', { name: 'Continua' });
    await expect(continua).toBeEnabled({ timeout: 8000 });
    await continua.click();
    await expect.poll(async () => (await copertura(app)).coperta).toBe(false);

    await nellaScheda(app, `location.href = "${schema}://file965.com/accesso"; true`);
    await expect.poll(async () => (await scheda(app)).url).toBe(`${schema}://file965.com/accesso`);
    await finite(app);
    await expect.poll(async () => (await scheda(app)).level, { timeout: 8000 }).toBe('sospetto');
  });
}
