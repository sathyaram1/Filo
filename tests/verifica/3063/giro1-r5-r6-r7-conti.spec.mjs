// #3063 giro 1, r5-r7: il numero scritto dal sito, la sezione vuota, i commenti in un componente chiuso (shadow DOM).
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, ARTICOLO, tuttiICommenti } from './aiuti.mjs';

test('r5 il sito scrive «40 commenti» e se ne raccolgono 2: Filo non dice che erano tutti', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments"><h2>40 commenti</h2><ol class="comment-list"><li class="comment"><p>parere uno</p></li><li class="comment"><p>parere due</p></li></ol></section>`)));
  expect(r.raccolti).toBe(2);
  expect(r.nota).not.toMatch(/non ne dava altri|ci sono tutti/);
});

test('r6 una sezione senza commenti non diventa un commento letto', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments"><h3>Commenti</h3><p>Nessun commento, scrivi il primo</p></section>`)));
  expect(r.raccolti).toBe(0);
});

test('r7 i commenti dentro un componente del sito (shadow DOM aperto) si leggono', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<div id="h"></div><script>document.getElementById('h').attachShadow({ mode: 'open' }).innerHTML = '<div class="comment">parere ombra uno</div><div class="comment">parere ombra due</div>';</script>`)));
  expect(r.testo).toContain('parere ombra due');
});
