// Verifica #757 giro 1: casi vicini alla richiesta che funzionano (banner in basso, «continua a leggere»).
import { test, expect } from '../../fixtures/electron.mjs';
import { reteDiProva, leggi, PROSA } from './aiuti.mjs';

test('banner dei cookie in basso con la pagina già visibile: arriva la pagina', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Comune</title></head><body>
<main><h1>Anagrafe</h1><p>L'ufficio anagrafe riceve il martedì dalle 9 alle 12.</p><p>${PROSA}</p></main>
<div id="iubenda-cs-banner" style="position:fixed;bottom:0;left:0;right:0;background:#eee">
<p>Noi e terze parti selezionate utilizziamo cookie o tecnologie simili per finalità tecniche e, con il tuo consenso, anche per altre finalità.</p>
<button class="iubenda-cs-accept-btn">Accetta</button><button class="iubenda-cs-reject-btn">Rifiuta</button></div>
</body></html>`);
  const r = await leggi(app, url);
  expect(r.fonte).toBe('resa');
  expect(r.testo).toContain('martedì dalle 9 alle 12');
});

test('«continua a leggere» espande l\'articolo', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Notizia</title></head><body>
<main><h1>Nuovo orario</h1><p>${PROSA}</p><div id="resto" style="display:none"><p>Dal primo marzo il mercato apre alle 6:30.</p></div>
<button onclick="document.getElementById('resto').style.display='block';this.remove()">Continua a leggere</button></main>
</body></html>`);
  const r = await leggi(app, url);
  expect(r.testo).toContain('apre alle 6:30');
});
