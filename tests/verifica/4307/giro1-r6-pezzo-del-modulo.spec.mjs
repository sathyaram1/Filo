// Un file nato da un modulo non si riprende mai: il suo pezzo non serve più a niente.
import { test, expect } from './filo.mjs';
import { corpoACaso, serverCheCade, MB } from '../../helpers/serverCheCade.mjs';

test('r6 caduto il file di un modulo, nella cartella Download non resta il pezzo inutilizzabile', async ({ filo }) => {
  test.setTimeout(150_000);
  const srv = await serverCheCade({ 'ordine.pdf': { corpo: corpoACaso(8), riprese: true, etag: '"o"', pezzo: 32 * 1024 } },
    { pagina: '<form method="post" action="/ordine.pdf"><button id="ordina">ordina</button></form>' });
  try {
    const page = await filo.scheda(`${srv.base}/`);
    await page.locator('#ordina').click();
    await filo.oltre('ordine.pdf', MB);
    srv.cadi();
    await filo.diventa('ordine.pdf', 'interrupted', 75_000);
    expect(await filo.voce('ordine.pdf')).toMatchObject({ causa: 'modulo' });
    await expect.poll(() => filo.pezzi(), { timeout: 10_000 }).toEqual([]);
  } finally { await srv.close(); }
});
