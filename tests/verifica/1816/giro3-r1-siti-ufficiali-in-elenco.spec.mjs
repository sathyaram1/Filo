// Verifica #1816 giro 3, rilievo 1: siti ufficiali dei marchi che stanno fra i più visitati (MyBRT, TikTok Shop) prendono
// ancora l'avviso d'imitazione da tutte e tre le strade; mybrt.it su main si apriva pulito.
import { test, expect } from '../../fixtures/electron.mjs';

const UFFICIALI = ['www.mybrt.it', 'www.tiktokshop.com'];

test('r1 un sito ufficiale di un marchio fra i più visitati si apre senza avviso da tutte e tre le strade', async ({ app }) => {
  const esiti = await app.evaluate((_electron, hosts) => {
    const SB = globalThis.SN_SAFEBROWSE;
    const LS = globalThis.SN_LINK_SOSPETTO;
    return Object.fromEntries(hosts.map((h) => {
      const u = `https://${h}/`;
      const c = SB.checkLink(u);
      return [h, { apertura: SB.checkSync(u, {}).level, menu: LS.analizza(u), clic: c ? c.level : null }];
    }));
  }, UFFICIALI);
  const accusati = UFFICIALI.filter((h) => esiti[h].apertura !== 'safe' || esiti[h].menu.length || esiti[h].clic);
  expect(accusati, `siti ufficiali con l'avviso: ${JSON.stringify(esiti)}`).toEqual([]);
});
