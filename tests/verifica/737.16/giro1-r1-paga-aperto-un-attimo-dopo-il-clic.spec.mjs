// #737.16 giro 1: il negozio che apre il pagamento un attimo dopo il clic (prima registra l'ordine) perde l'elemento
// che ascolta il clic, e le due porte dell'impaginazione si riaprono.
import { test } from '../../fixtures/electron.mjs';
import { dueClic, bordo, etichetta } from './aiuto.mjs';

const apreDopo = (dest) => `<script>var w=null;document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed){w.focus();return;}setTimeout(function(){w=window.open(${JSON.stringify(dest)},'pagamento')},300);});</script>`;

test('r1 «paga» con l\'etichetta bianca in una fila centrata, aperto un attimo dopo il clic: etichetta e poi bordo riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${etichetta('width:240px;height:60px;display:flex;align-items:center;justify-content:center')}${apreDopo(dest)}`));
  await dueClic(app, page, '#s', bordo, 'PAGAMENTO');
});

test('r1 «paga» in riga nella barra color sabbia, aperto un attimo dopo il clic: bordo e poi margine della barra lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="barra" style="width:400px;padding:30px;background:#f3ece4;text-align:center">${etichetta('display:inline-block')}</div>${apreDopo(dest)}`));
  await dueClic(app, page, bordo, { selettore: '#barra', position: { x: 5, y: 5 } }, 'NEGOZIO');
});
