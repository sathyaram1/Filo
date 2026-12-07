// #737.16 giro 1: il riepilogo che ascolta i clic per conto di «paga» (delega) viene preso per il pulsante intero.
import { test } from '../../fixtures/electron.mjs';
import { dueClic, bordo, etichetta } from './aiuto.mjs';

const negozio = (dest) => `<title>NEGOZIO</title>
  <div id="riepilogo" style="width:320px;padding:16px;background:#f3ece4"><p id="totale">Totale 39,90 euro</p>${etichetta('width:240px;height:60px')}</div>
  <script>var w=null;document.getElementById('riepilogo').addEventListener('click',function(e){if(!e.target.closest('#a'))return;if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');});</script>`;

for (const [cosa, dove] of [['sul totale', '#totale'], ['sul margine', { selettore: '#riepilogo', position: { x: 3, y: 3 } }]]) {
  test(`r2 col clic ascoltato dal riepilogo, dopo il pagamento aperto da «paga» un clic ${cosa} del riepilogo lo lascia dietro`, async ({ app, openTab, testServer }) => {
    const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
    const page = await openTab(testServer.html(negozio(dest)));
    await dueClic(app, page, bordo, dove, 'NEGOZIO');
  });
}

test('r2 col clic ascoltato dal riepilogo, «paga» premuto di nuovo sull\'etichetta riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(negozio(dest)));
  await dueClic(app, page, bordo, '#s', 'PAGAMENTO');
});
