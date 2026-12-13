// Verifica #757 giro 1, rilievo 3: la pagina aperta da Filo fa richieste a indirizzi della rete di casa.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { reteDiProva, leggi, PROSA } from './aiuti.mjs';

test('r3 una pagina pubblica letta da Filo non raggiunge localhost', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  let colpi = 0;
  const casa = createServer((_req, res) => { colpi++; res.writeHead(200); res.end('router'); });
  await new Promise((r) => casa.listen(0, '127.0.0.1', r));
  const porta = casa.address().port;
  // La pagina sta su un nome pubblico: il controllo della rete locale ferma solo gli indirizzi di casa.
  await app.evaluate(() => {
    globalThis.SN_LETTURA_PAGINE._dip.pubblico = async (h) => { if (/^(127\.|localhost)/.test(h)) throw new Error('locale'); };
  });
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Ricette</title></head><body>
<main><p>La torta cuoce per 40 minuti.</p><p>${PROSA}</p></main>
<script>fetch('http://127.0.0.1:${porta}/admin?cambia=dns',{mode:'no-cors'}).catch(()=>{});
fetch('http://localhost:${porta}/x',{mode:'no-cors'}).catch(()=>{});</script></body></html>`, { pubblico: true });
  try {
    const r = await leggi(app, url);
    expect(r.testo).toContain('40 minuti');
    expect(colpi).toBe(0);
  } finally { casa.close(); }
});
