// Esplorazione del giro 2 di #3063: non resta nel ramo.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, ARTICOLO, tuttiICommenti } from './aiuti.mjs';

const mostra = (nome, r) => console.log(`[${nome}] raccolti=${r.raccolti} ok=${r.ok} ${r.dettaglio || ''}\n  nota: ${r.nota}\n  testo: ${r.testo.slice(0, 900).replace(/\n/g, '\n         ')}`);

test('etichette dei tasti', async ({ openTab, testServer }) => {
  const page = await openTab(testServer.html(doc(`${ARTICOLO}<section id="comments"></section>`)));
  for (const f of ['commentiPagina.js', 'commentiRaccolta.js']) await page.evaluate(readFileSync(`src/shared/${f}`, 'utf8') + ';0');
  const out = await page.evaluate(() => {
    const R = globalThis.SN_COMMENTI_RACCOLTA;
    const qui = document.getElementById('comments');
    const t = (tag, testo, href) => { const e = document.createElement(tag); e.textContent = testo; if (href) e.setAttribute('href', href); qui.append(e); const x = R.tipoDiTasto(e, { accanto: true }); e.remove(); return x; };
    const bottoni = ['Mostra altri commenti', 'Mostra altri', 'Altri commenti', 'Carica commenti precedenti', 'Visualizza altri 12 commenti', 'Vedi tutti i 24 commenti', 'Mostra commenti', 'Mostra i commenti', 'Leggi i commenti',
      'Leggi altri commenti', 'Mostra altre risposte', 'Visualizza le altre 3 risposte', '3 risposte', 'Vedi risposte (3)', 'Altre 4 risposte', 'Continua', 'Carica ancora', 'Altro', 'Altro…', 'Vedi altro', 'Mostra altro', 'Leggi di più', 'Leggi tutto', 'Mostra tutto',
      'Load more', 'Load More Comments', 'Load 20 more', 'View more comments', 'Show more', 'See more', 'More', 'More replies', 'View 3 replies', '12 more replies', 'View all comments', 'View all 24 comments', 'Show comments', 'Comments', 'Comments 24', '24 Comments', 'Join the discussion', 'View comments', 'Read comments', 'Read 24 comments', 'Newer comments', 'Next', 'Avanti', 'Successivi', '»', 'Pagina successiva',
      'Mark all comments as read', 'Like all comments', 'Resolve 3 comments', '3 commenti da approvare', 'Approva tutti i commenti', 'Rispondi agli altri commenti', 'Rispondi', 'Mi piace 12', 'Segna tutti i commenti come letti', 'Disattiva i commenti', 'Attiva notifiche per altri commenti', 'Get notified of more comments', 'Turn off comments', 'Mute replies', 'Reply to comment', '12 risposte', 'Commenta', 'Vota commento', 'Mostra meno', 'Report comment', 'Show less'];
    const link = ['Leggi i commenti', 'Commenti (24)', '24 commenti', 'Vai a tutti i commenti', 'Vedi tutti i commenti', 'Leggi tutti i commenti', 'Tutti i commenti', 'View all comments', 'Show comments', 'Commenti', 'Leggi tutti i 24 commenti', 'More', 'Avanti', 'Successiva', 'Next', 'More comments', 'Read more', 'Mostra altro'];
    return { bottoni: bottoni.map((b) => `${b} → ${t('button', b) || '-'}`), link: link.map((b) => `${b} → ${t('a', b, '/articolo/commenti') || '-'}`) };
  });
  console.log(out.bottoni.join('\n')); console.log('--- link a un\'altra pagina dello stesso sito'); console.log(out.link.join('\n'));
});

test('un link dentro il commento apre le risposte e cambia nome', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments"><h2>6 commenti</h2><div class="comment-list">${[1, 2].map((i) => `<div class="comment"><p>parere ${i}</p><a href="#" class="apri">Mostra 2 risposte</a><div class="replies"></div></div>`).join('')}</div></section>
<script>document.querySelectorAll('.apri').forEach((a, i) => a.onclick = (e) => { e.preventDefault(); const r = a.nextElementSibling; if (r.innerHTML) { r.innerHTML = ''; a.textContent = 'Mostra 2 risposte'; } else { r.innerHTML = '<div class="comment"><p>risposta A' + i + '</p></div><div class="comment"><p>risposta B' + i + '</p></div>'; a.textContent = 'Nascondi 2 risposte'; } });</script>`)));
  mostra('link risposte', r);
});

test('la scheda aperta e la copia scrivono lo stesso commento in modo diverso', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(doc(`${ARTICOLO}<section id="comments"><h2>5 commenti</h2><ol class="comment-list" id="l"></ol></section><script>
const dentro = document.cookie.includes('dentro=1');
document.getElementById('l').innerHTML = [1,2,3,4,5].map((i) => '<li class="comment"><b>Persona ' + i + '</b> <time>' + (dentro ? '5 minuti fa' : '9 minuti fa') + '</time><p>parere numero ' + i + '</p><a href="#r">' + (dentro ? 'Rispondi' : 'Accedi per rispondere') + '</a></li>').join('');</script>`));
  const page = await openTab(url);
  await page.evaluate(() => { document.cookie = 'dentro=1'; location.reload(); });
  await expect(page.locator('body')).toContainText('5 minuti fa');
  mostra('scheda + copia', await tuttiICommenti(app, url));
});

test('Hacker News', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const riga = (n) => `<tr class="athing comtr" id="${n}"><td><table><tr><td class="ind"></td><td class="default"><div><span class="comhead"><a class="hnuser" href="user?id=u${n}">u${n}</a> <span class="age"><a href="item?id=${n}">2 hours ago</a></span></span></div><br><div class="comment"><div class="commtext c00">hn opinion ${n}</div><div class="reply"><p><u><a href="reply?id=${n}">reply</a></u></p></div></div></td></tr></table></td></tr>`;
  const pag = (a, b, piu) => doc(`<table class="fatitem"><tr><td>Titolo</td><td><span class="subline"><a href="item?id=1">40 comments</a></span></td></tr></table><table class="comment-tree">${Array.from({ length: b - a + 1 }, (_, i) => riga(a + i)).join('')}${piu ? `<tr><td class="title"><a href="${piu}" class="morelink" rel="next">More</a></td></tr>` : ''}</table>`);
  const due = testServer.html(pag(21, 40));
  mostra('HN', await tuttiICommenti(app, testServer.html(pag(1, 20, due))));
});

test('Disqus con carica altri, nella copia del riquadro', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const u = testServer.html(doc(`<div id="layout"><ul id="post-list" class="post-list">${[1, 2, 3].map((i) => `<li class="post"><div class="post-message"><p>disqus opinione ${i}</p></div></li>`).join('')}</ul><div class="load-more"><a href="#" class="btn load-more__button" id="b">Load more comments</a></div></div>
<script>let n=3;document.getElementById('b').onclick=(e)=>{e.preventDefault();for(let i=0;i<3;i++){n++;const l=document.createElement('li');l.className='post';l.innerHTML='<div class="post-message"><p>disqus opinione '+n+'</p></div>';document.getElementById('post-list').append(l);}if(n>=12)document.getElementById('b').remove();};</script>`));
  mostra('disqus', await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<div id="disqus_thread"><iframe src="${u}?disqus" style="width:600px;height:600px"></iframe></div>`))));
});

test('molti commenti già nella pagina', async ({ app, testServer }) => {
  test.setTimeout(150_000);
  const t = Date.now();
  const r = await tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments"><ol class="comment-list">${Array.from({ length: 3000 }, (_, i) => `<li class="comment"><div class="comment-body"><p>parere numero ${i + 1} ${'parola '.repeat(20)}</p></div></li>`).join('')}</ol></section>`)));
  console.log('tempo', Date.now() - t);
  r.testo = r.testo.slice(0, 200); mostra('3000', r);
});

test('un blog col contenitore che nomina i commenti e i link all\'articolo prima e dopo', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const altro = testServer.html(doc(`${ARTICOLO}<div id="comments" class="comments-area"><ol class="comment-list"><li class="comment"><p>commento di un altro articolo</p></li><li class="comment"><p>secondo di un altro articolo</p></li></ol></div>`));
  mostra('articoli vicini', await tuttiICommenti(app, testServer.html(doc(`<div class="post-wrap comments-open">${ARTICOLO}<div id="comments" class="comments-area"><ol class="comment-list"><li class="comment"><p>parere mio uno</p></li><li class="comment"><p>parere mio due</p></li></ol></div><nav class="navigation post-navigation"><a href="${altro}" rel="prev">Articolo precedente</a></nav></div>`))));
});
