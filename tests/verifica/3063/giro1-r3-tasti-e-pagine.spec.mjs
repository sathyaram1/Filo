// #3063 giro 1, r3: gli altri commenti stanno dietro un tasto o un link con un nome comune, o su un'altra pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, ARTICOLO, tuttiICommenti } from './aiuti.mjs';

const CARICA = `<script>let n=0;const l=document.getElementById('l'),b=document.getElementById('b');
function metti(){for(let i=0;i<5;i++){n++;const d=document.createElement('div');d.className='comment';d.innerHTML='<p>parere numero '+n+'.</p>';l.append(d);}if(n>=25)b.remove();}
metti();b.onclick=(e)=>{e.preventDefault();metti();};</script>`;

for (const [nome, tasto] of [
  ['tasto «Mostra di più»', '<button id="b">Mostra di più</button>'],
  ['tasto «Commenti precedenti»', '<button id="b">Commenti precedenti</button>'],
  ['link «Carica altri commenti» con un indirizzo suo', '<a id="b" href="?pagina=2">Carica altri commenti</a>'],
]) {
  test(`r3 ${nome}`, async ({ app, testServer }) => {
    test.setTimeout(90_000);
    const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments"><div id="l"></div>${tasto}</section>${CARICA}`)));
    expect(r.testo).toContain('parere numero 1.');
    expect(r.testo).toContain('parere numero 25.');
  });
}

test('r3 la sezione si apre col tasto «Commenti (2)»', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<button id="b">Commenti (2)</button><ol id="l"></ol><script>
document.getElementById('b').onclick=()=>{document.getElementById('l').innerHTML='<li class="comment"><p>parere nascosto uno</p></li><li class="comment"><p>parere nascosto due</p></li>';};</script>`)));
  expect(r.testo).toContain('parere nascosto due');
});

// La forma dei temi di WordPress coi commenti divisi in pagine.
const voce = (n) => `<li id="comment-${n}" class="comment even depth-1"><article id="div-comment-${n}" class="comment-body"><footer class="comment-meta"><div class="comment-author vcard"><b class="fn">Persona ${n}</b></div></footer><div class="comment-content"><p>Parere numero ${n}. ${'parole '.repeat(60)}</p></div></article></li>`;
const blog = (da, a, nav) => doc(`${ARTICOLO}<div id="comments" class="comments-area"><h2 class="comments-title">40 commenti</h2><ol class="comment-list">${Array.from({ length: a - da + 1 }, (_, i) => voce(da + i)).join('')}</ol>${nav}</div>`);

test('r3 un blog coi commenti divisi in pagine: si leggono tutti, o Filo dice che ne mancano', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const vecchia = testServer.html(blog(1, 20, ''));
  const r = await tuttiICommenti(app, testServer.html(blog(21, 40, `<nav class="navigation comment-navigation"><div class="nav-links"><div class="nav-previous"><a href="${vecchia}">Commenti meno recenti</a></div></div></nav>`)));
  for (const n of [21, 40]) expect(r.testo, 'quelli della pagina aperta ci sono tutti').toContain(`Parere numero ${n}.`);
  if (!r.testo.includes('Parere numero 1.')) expect(r.nota, 'non può dire che erano tutti').not.toMatch(/non ne dava altri|ci sono tutti/);
});
