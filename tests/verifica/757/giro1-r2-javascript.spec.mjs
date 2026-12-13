// Verifica #757 giro 1, rilievo 2: una pagina in JavaScript che mostra subito l'intestazione e poi i dati.
import { test, expect } from '../../fixtures/electron.mjs';
import { reteDiProva, leggi, PROSA } from './aiuti.mjs';

test('r2 i dati scritti 1,5 s dopo un\'intestazione arrivano al modello', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Biblioteca</title></head><body>
<header><h1>Biblioteca civica</h1></header>
<main id="m"><p>Caricamento…</p></main>
<script>setTimeout(()=>{document.getElementById('m').innerHTML='<p>La biblioteca chiude alle 19:30.</p><p>${PROSA}</p>'},1500)</script>
</body></html>`);
  const r = await leggi(app, url);
  expect(r.fonte).toBe('resa');
  expect(r.testo).toContain('chiude alle 19:30');
});
