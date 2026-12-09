// Verifica #1816 giro 4, rilievo 1: la regola che toglie l'esenzione dei più visitati ai nomi da truffa prende per sosia
// siti veri in elenco: parole comuni a una lettera da un marchio lungo, un altro marchio, una parola italiana che comincia per «promo».
import { test, expect } from '../../fixtures/electron.mjs';

const VERI = ['www.finance.gov.bd', 'www.finance.gov.lb', 'www.finance.si', 'finance.ua', 'www.cloud.sap', 'paypay.ne.jp', 'www.promotorifinecobank.it'];

test('r1 i siti veri fra i più visitati si aprono senza avviso d’imitazione da tutte e tre le strade', async ({ app }) => {
  const esiti = await app.evaluate((_electron, hosts) => {
    const SB = globalThis.SN_SAFEBROWSE;
    const LS = globalThis.SN_LINK_SOSPETTO;
    return Object.fromEntries(hosts.map((h) => {
      const u = `https://${h}/`;
      const c = SB.checkLink(u);
      return [h, { apertura: SB.checkSync(u, {}).level, menu: LS.analizza(u), clic: c ? c.level : null }];
    }));
  }, VERI);
  const accusati = VERI.filter((h) => esiti[h].apertura !== 'safe' || esiti[h].menu.length || esiti[h].clic);
  expect(accusati, `siti veri con l'avviso: ${JSON.stringify(esiti)}`).toEqual([]);
});
