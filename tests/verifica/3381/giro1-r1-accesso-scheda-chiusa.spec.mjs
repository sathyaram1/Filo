// #3381, rilievo 1: un file dietro un accesso, preso da una scheda aperta da un altro paese, si rifà anche dopo aver
// chiuso la scheda: Filo è ancora acceso e l'accesso di quella scheda c'è ancora.
import { test, expect } from '../../fixtures/electron.mjs';
import { sitoOccupato, proxySenzaPassword, elenco, riga, impostaFornitore, conLaScheda, dallaFrancia, riprova, riscarica } from './aiuti.mjs';

for (const azione of ['Riprova', 'Ri-scarica']) {
  test(`r1 file dietro un accesso, scheda da un altro paese chiusa: «${azione}» porta il file`, async ({ app, shell, openTab }) => {
    test.setTimeout(120_000);
    const proxy = await proxySenzaPassword();
    const gia = azione === 'Ri-scarica';
    const sito = await sitoOccupato('accesso.pdf', { biscotto: true, aperto: gia });
    try {
      await impostaFornitore(app, proxy.port);
      const { tabId, id } = await dallaFrancia(app, shell, openTab, `${sito.base}/pagina`, 'accesso.pdf', gia ? 'completed' : 'interrupted');
      await conLaScheda(app, tabId, 'closeTab');
      sito.stato.aperto = true;
      expect(await (gia ? riscarica : riprova)(shell, id)).toMatchObject({ ok: true });
      const nuova = async () => (gia ? (await elenco(shell)).find((x) => x.id !== id) : riga(shell, id));
      await expect.poll(async () => { const s = (await nuova())?.state; return s === 'completed' || s === 'interrupted' ? s : 'attesa'; }, { timeout: 45000 }).toBe('completed');
      expect(sito.stato.viste.at(-1).cookie).toContain('entrato=si');
    } finally { await sito.close(); await proxy.close(); }
  });
}
