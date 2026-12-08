// Verifica #1816 giro 2, rilievo 1: i sosia di un marchio che stanno fra i più visitati (un marchio distintivo con
// parole da truffa, o storpiato di una lettera) avvisavano su main e col ramo si aprono puliti da tutte e tre le strade.
import { test, expect } from '../../fixtures/electron.mjs';

const SOSIA = [
  'apple-paypal-inr.com', 'payindia-google.com', 'b2bamazon186.com', 'discord-ch.site', 'netflixsurveys.com',
  'tiktoklinksafety.com', 'stripe-club.com', 'winance.exchange', 'cocbase.net', 'googll.store', 'shopifya.net',
  'icloudph.com',
];

test('r1 un sosia fra i più visitati avvisa ancora, all\'apertura e dal tasto destro', async ({ app }) => {
  const esiti = await app.evaluate((_electron, hosts) => {
    const SB = globalThis.SN_SAFEBROWSE;
    const LS = globalThis.SN_LINK_SOSPETTO;
    return Object.fromEntries(hosts.map((h) => {
      const u = `https://${h}/`;
      return [h, { apertura: SB.checkSync(u, {}).level, menu: LS.analizza(u) }];
    }));
  }, SOSIA);
  const muti = SOSIA.filter((h) => esiti[h].apertura === 'safe' || !esiti[h].menu.length);
  expect(muti, `sosia senza avviso: ${JSON.stringify(esiti)}`).toEqual([]);
});
