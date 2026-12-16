// Verifica #1816 giro 3, rilievo 2: un link col nome di un sito vero prima della chiocciola è rosso dal tasto destro,
// ma il controllo prima del clic lo lascia aprire senza dire niente.
import { test, expect } from '../../fixtures/electron.mjs';

const LINK = [
  'https://www.paypal.com@accesso-sicuro.net/login',
  'https://www.poste.it%40verifica-conto.net@accesso-sicuro.net/',
];

test('r2 il nome prima della chiocciola avvisa anche al clic, come dal tasto destro', async ({ app }) => {
  const esiti = await app.evaluate((_electron, urls) => {
    const SB = globalThis.SN_SAFEBROWSE;
    const LS = globalThis.SN_LINK_SOSPETTO;
    return Object.fromEntries(urls.map((u) => {
      const c = SB.checkLink(u);
      return [u, { menu: LS.esame(u), clic: c ? c.level : null }];
    }));
  }, LINK);
  for (const u of LINK) expect(esiti[u].menu.grave, `menu: ${JSON.stringify(esiti[u])}`).toBe(true);
  const muti = LINK.filter((u) => !esiti[u].clic);
  expect(muti, `al clic senza avviso: ${JSON.stringify(esiti)}`).toEqual([]);
});
