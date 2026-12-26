// #3063 giro 1, r2: i commenti stanno in un riquadro di un altro sito (Disqus e simili) dentro la pagina dell'articolo.
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, ARTICOLO, tuttiICommenti } from './aiuti.mjs';

const elenco = (voce) => doc(`<ul id="post-list">${[0, 1, 2, 3, 4].map(voce).join('')}</ul>`);
const conNome = (i) => `<li class="comment"><div class="comment-content"><p>parere incorporato ${i}</p></div></li>`;
const senzaNome = (i) => `<li class="post"><div class="post-body"><div class="post-message"><p>parere incorporato ${i}</p></div></div></li>`;
const riquadro = (u) => `<div id="disqus_thread"><iframe src="${u}?disqus" style="width:600px;height:600px"></iframe></div>`;

test('r2 il riquadro sta sotto un titolo «Commenti», dentro la sezione dei commenti', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const u = testServer.html(elenco(conNome));
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments" class="comments"><h3>Commenti</h3>${riquadro(u)}</section>`)));
  for (const i of [0, 4]) expect(r.testo).toContain(`parere incorporato ${i}`);
});

test('r2 i commenti del riquadro non si chiamano «comment» nel suo codice', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const u = testServer.html(elenco(senzaNome));
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}${riquadro(u)}`)));
  for (const i of [0, 4]) expect(r.testo).toContain(`parere incorporato ${i}`);
});
