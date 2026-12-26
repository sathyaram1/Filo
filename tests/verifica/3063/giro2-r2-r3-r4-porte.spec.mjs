// #3063 giro 2, r2-r4: i tasti e i link scelti da un elenco di parole (ne mancano di comuni, ne passano di sbagliati), i
// commenti di un altro articolo, i blog di Blogger.
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, ARTICOLO, tuttiICommenti } from './aiuti.mjs';

const elenco = (n, testo) => `<ol class="comment-list">${Array.from({ length: n }, (_, i) => `<li class="comment"><p>${testo} ${i + 1}.</p></li>`).join('')}</ol>`;

test('r2 il link alla pagina dei commenti ha un nome comune', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const tutti = testServer.html(doc(`<h1>I commenti</h1><section id="comments">${elenco(12, 'parere lontano')}</section>`));
  const nomi = ['Vai a tutti i commenti', 'Leggi i commenti', 'Commenti (12)'];
  const letti = await Promise.all(nomi.map((n) => tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<div class="article-comments"><a href="${tutti}">${n}</a></div>`)))));
  letti.forEach((r, i) => expect.soft(r.raccolti, nomi[i]).toBe(12));
});

test('r2 le pagine di commenti si cambiano con dei tasti', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const pagina = (tasti) => doc(`${ARTICOLO}<section id="comments"><ol class="comment-list" id="l"></ol><div class="comments-pagination" id="t">${tasti}</div></section>
<script>let p = 1; const vai = (n) => { p = Math.max(1, Math.min(3, n)); document.getElementById('l').innerHTML = [1, 2, 3, 4, 5].map((i) => '<li class="comment"><p>parere numero ' + ((p - 1) * 5 + i) + '.</p></li>').join(''); };
vai(1); document.getElementById('t').onclick = (e) => { const x = e.target.textContent; if (/^\\d$/.test(x)) vai(Number(x)); else if (e.target.tagName === 'BUTTON') vai(p + 1); };</script>`);
  const forme = ['<button>1</button><button>2</button><button>3</button>', '<button>Avanti</button>', '<button>Carica ancora</button>', '<button>Next</button>'];
  const letti = await Promise.all(forme.map((f) => tuttiICommenti(app, testServer.html(pagina(f)))));
  letti.forEach((r, i) => {
    if (r.raccolti !== 15) expect.soft(r.nota, `${forme[i]}: letti ${r.raccolti} su 15`).not.toMatch(/non ne dava altri|ci sono tutti/);
  });
});

test('r2 la copia non preme i tasti che cambiano le impostazioni dell\'utente', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const nomi = ['Attiva notifiche per altri commenti', 'Get notified of more comments', 'Mark all comments as read', 'Rispondi agli altri commenti'];
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments">${elenco(2, 'parere')}<ol class="comment-list" id="l"></ol>
${nomi.map((n) => `<button class="c">${n}</button>`).join('')}</section>
<script>document.querySelectorAll('.c').forEach((b) => b.onclick = () => { const l = document.createElement('li'); l.className = 'comment'; l.innerHTML = '<p>PREMUTO ' + b.textContent + '</p>'; document.getElementById('l').append(l); b.remove(); });</script>`)));
  expect(r.raccolti, r.testo).toBe(2);
});

test('r3 i commenti dell\'articolo prima non finiscono fra quelli di questo', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const altro = testServer.html(doc(`${ARTICOLO}<div id="comments" class="comments-area">${elenco(2, 'commento di un altro articolo')}</div>`));
  const r = await tuttiICommenti(app, testServer.html(doc(`<div class="post-wrap comments-open">${ARTICOLO}<div id="comments" class="comments-area">${elenco(2, 'parere mio')}</div><nav class="navigation post-navigation"><a href="${altro}" rel="prev">Articolo precedente</a></nav></div>`)));
  expect(r.testo).toContain('parere mio 2.');
  expect(r.testo).not.toContain('altro articolo');
});

test('r4 un blog di Blogger nella forma classica: arriva il testo dei commenti, non solo i nomi', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<div class="comments" id="comments"><h4>3 commenti:</h4><div id="Blog1_comments-block-wrapper"><dl id="comments-block">${[1, 2, 3].map((i) => `<dt class="comment-author" id="c${i}">P${i} ha detto...</dt><dd class="comment-body" id="Blog1_cmt-${i}"><p>parere blogger ${i}</p></dd><dd class="comment-footer"><span class="comment-timestamp">oggi</span></dd>`).join('')}</dl></div></div>`)));
  expect(r.testo).toContain('parere blogger 3');
});
