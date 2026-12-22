// #3381, rilievo 3: la scheda passa a un altro paese dopo lo scaricamento: il file si rifà dal paese scritto sulla riga.
import { test, expect } from '../../fixtures/electron.mjs';
import { sitoOccupato, proxyConPassword, riga, impostaFornitore, conLaScheda, dallaFrancia, riprova } from './aiuti.mjs';

test('r3 scheda passata dalla Francia alla Germania: «Riprova» esce ancora dalla Francia', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const proxy = await proxyConPassword();
  const sito = await sitoOccupato('paese.pdf');
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, id } = await dallaFrancia(app, shell, openTab, `${sito.base}/pagina`, 'paese.pdf');
    expect(await conLaScheda(app, tabId, 'setTabProxy', 'DE')).toMatchObject({ ok: true });
    sito.stato.aperto = true;
    await riprova(shell, id);
    await expect.poll(async () => (await riga(shell, id))?.state, { timeout: 45000 }).toBe('completed');
    expect(proxy.viste.filter((v) => /paese\.pdf/.test(v.url)).at(-1).chi).toBe('utente-fr:segreto');
    expect((await riga(shell, id)).paese).toEqual({ country: 'fr', tier: 'datacenter' });
  } finally { await sito.close(); await proxy.close(); }
});
