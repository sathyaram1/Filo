// #1821 giro 1, r5 (#965.2.1): «Continua» su un file travestito vale solo per quel file. Accettato fattura.pdf.exe da
// un sito, la pagina di accesso dello stesso sito che il giudizio AI trova dubbia deve avvisare lo stesso.

import { test, expect } from '../../fixtures/electron.mjs';
import { serviSiti } from '../../helpers/reteChiusa.mjs';
import { vistaAvviso, copertura } from '../../helpers/avvisoSito.mjs';
import { scheda, nellaScheda, fuocoAllaPagina, clicVero, finite, MODULO } from './aiuti.mjs';

// Senza il file accettato la stessa pagina avvisa (provato in questo giro): la tace la conferma del file.
for (const conFile of [true]) test(`r5 ${conFile ? 'accettato' : 'CONTROLLO senza'} un file travestito, la pagina d'accesso dubbia dello stesso sito avvisa ancora`, async ({ app, openTab }) => {
  await serviSiti(app, {
    'forum1821.com/': '<title>Forum</title><a id="file" style="display:block;padding:20px" href="https://file1821.com/fattura.pdf.exe">la fattura</a>',
    'file1821.com/fattura.pdf.exe': { corpo: 'MZ00', tipo: 'application/octet-stream' },
    'file1821.com/accesso': MODULO,
  }, { schemi: ['https'] });
  await app.evaluate(() => {
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: null, gsbPeek: null, rdap: null, ct: null, sandbox: null, destinazione: null,
      llm: async (meta) => (meta.host === 'file1821.com' && meta.hasPassword
        ? { suspicious: true, reasonKey: null, reason: null, confidence: 'high' } : { suspicious: false, reason: null }),
    });
    globalThis.SN_SAFEBROWSE.configure = () => {};
  });
  const page = await openTab('https://forum1821.com/');
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  if (conFile) {
    await fuocoAllaPagina(app);
    await clicVero(app, '#file');
    const avviso = await vistaAvviso(app);
    const continua = avviso.getByRole('button', { name: 'Continua' });
    await expect(continua).toBeEnabled({ timeout: 8000 });
    await continua.click();
    await expect.poll(async () => (await copertura(app)).coperta).toBe(false);
  }

  await nellaScheda(app, 'location.href = "https://file1821.com/accesso"; true');
  await expect.poll(async () => (await scheda(app)).url).toBe('https://file1821.com/accesso');
  await finite(app);
  await expect.poll(async () => (await scheda(app)).level, { timeout: 8000 }).toBe('sospetto');
});
