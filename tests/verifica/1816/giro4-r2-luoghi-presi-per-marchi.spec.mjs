// Verifica #1816 giro 4, rilievo 2: i marchi nuovi che sono anche nomi di luoghi (Aruba l'isola, Mediolanum il nome latino
// di Milano) fanno avvisare i siti che parlano del luogo; su main si aprivano puliti.
import { test, expect } from '../../fixtures/electron.mjs';

const LUOGHI = [
  'www.cbaruba.org', 'www.arubaairport.com', 'www.arubatoday.com', 'www.visit-aruba.com', 'www.arubahotels.com', 'www.arubabank.com',
  'www.hotelmediolanum.com', 'www.mediolanum-hotel.it',
];

test('r2 i siti di un luogo che porta il nome di un marchio non prendono l’avviso d’imitazione', async ({ app }) => {
  const esiti = await app.evaluate((_electron, hosts) => {
    const SB = globalThis.SN_SAFEBROWSE;
    const LS = globalThis.SN_LINK_SOSPETTO;
    return Object.fromEntries(hosts.map((h) => {
      const u = `https://${h}/`;
      const c = SB.checkLink(u);
      return [h, { apertura: SB.checkSync(u, {}).level, menu: LS.analizza(u), clic: c ? c.level : null }];
    }));
  }, LUOGHI);
  const accusati = LUOGHI.filter((h) => esiti[h].apertura !== 'safe' || esiti[h].menu.length || esiti[h].clic);
  expect(accusati, `siti del luogo con l'avviso: ${JSON.stringify(esiti)}`).toEqual([]);
});
