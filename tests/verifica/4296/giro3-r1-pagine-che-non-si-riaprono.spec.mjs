// r1 — una pagina che non si riapre dal suo indirizzo (ricevuta di un invio, documento generato, stampa) ferma l'aggiornamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { impedimento, chiudiSiti } from './giro3-aiuti.mjs';

test('r1 ricevuta di un modulo inviato, documento aperto dal sito, riepilogo da stampare: Filo aspetta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const s = createServer((q, r) => {
    r.setHeader('content-type', 'text/html');
    if (q.url === '/modulo') return r.end('<title>Modulo</title><form method="post" action="/ricevuta"><input name="a" id="a"><button id="x">Invia</button></form>');
    if (q.url === '/ricevuta') {
      if (q.method === 'POST') { q.resume(); q.on('end', () => r.end('<title>Ricevuta</title><h1>Pratica 12345 ricevuta</h1>')); return; }
      r.statusCode = 405; return r.end('<title>Errore</title>Metodo non consentito');
    }
    r.end(`<title>Sito</title><button id="x">Bolletta</button><button id="y">Stampa</button><script>
      x.onclick=()=>open(URL.createObjectURL(new Blob(['<title>Bolletta</title><h1>Bolletta di dicembre</h1>'],{type:'text/html'})));
      y.onclick=()=>{const w=open('');w.document.write('<title>Riepilogo</title><h1>Il tuo riepilogo</h1>');w.document.close()}</script>`);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const o = `http://127.0.0.1:${s.address().port}`;
  const persi = [];
  try {
    let p = await openTab(`${o}/modulo`);
    await p.waitForTimeout(1500);
    await p.locator('#a').fill('Maria');
    await p.locator('#x').click();
    await expect(p).toHaveTitle('Ricevuta');
    await p.waitForTimeout(1500);
    if (!await impedimento(app)) persi.push('ricevuta di un modulo inviato');
    await chiudiSiti(app);
    for (const [cosa, tasto] of [['documento generato dal sito (blob:)', '#x'], ['riepilogo scritto in una scheda nuova (about:blank)', '#y']]) {
      p = await openTab(`${o}/`);
      await p.waitForTimeout(1500);
      await p.locator(tasto).click();
      await p.waitForTimeout(2500);
      if (!await impedimento(app)) persi.push(cosa);
      await chiudiSiti(app);
    }
  } finally { s.closeAllConnections(); s.close(); }
  expect(persi, 'si perdono, aggiornando').toEqual([]);
});
