import { test, expect } from '../../fixtures/electron.mjs';

const riga = (t, c = 'comment') => `<li class="${c}"><div class="${c}-content"><p>${t}</p></div></li>`;
const doc = (corpo, testa = '') => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prova</title>${testa}</head><body>${corpo}</body></html>`;

// Un pannello con la sua barra di scorrimento; i commenti dopo arrivano solo quando il pannello è in fondo.
const pannello = ({ classe, sentinella, sotto = 0 }) => doc(`
<main style="height:500px"><h1>Il video</h1></main>
<div id="p" style="height:400px;overflow-y:auto;width:400px"><div id="l"></div><div style="height:${sotto}px"></div><div id="s" style="height:10px"></div></div>
<script>
let n = 0; const l = document.getElementById('l'); const p = document.getElementById('p');
function metti(q) { for (let i = 0; i < q; i++) { n++; const d = document.createElement('div'); d.className = '${classe}'; d.style.height = '90px'; d.innerHTML = '<span>persona' + n + '</span> <span>opinione numero ' + n + ' sul pane</span>'; l.append(d); } }
metti(10);
${sentinella
    ? `const o = new IntersectionObserver((v) => { if (!v.some((x) => x.isIntersecting) || n >= 60) return; setTimeout(() => { metti(10); o.unobserve(document.getElementById('s')); o.observe(document.getElementById('s')); }, 100); }, { root: p }); o.observe(document.getElementById('s'));`
    : `let occupato = false; p.addEventListener('scroll', () => { if (occupato || n >= 60 || p.scrollTop + p.clientHeight < p.scrollHeight - 20) return; occupato = true; setTimeout(() => { metti(10); occupato = false; }, 100); });`}
</script>`);

const LUNGO = '<p>testo dell\'articolo lungo.</p>'.repeat(30);

test('esplora', async ({ app, testServer, openTab }) => {
  test.setTimeout(900_000);
  const u = {};
  u.pannelloCommentIO = testServer.html(pannello({ classe: 'comment', sentinella: true, sotto: 60 }));
  u.pannelloCommentIOsenza = testServer.html(pannello({ classe: 'comment', sentinella: true, sotto: 0 }));
  u.pannelloCommentScroll = testServer.html(pannello({ classe: 'comment', sentinella: false, sotto: 60 }));
  u.pannelloGenerato = testServer.html(pannello({ classe: 'x1abc', sentinella: true, sotto: 0 }));
  const emb = testServer.html(doc(`<ul>${Array.from({ length: 5 }, (_, i) => riga(`da disqus ${i}`)).join('')}</ul>`));
  const embPost = testServer.html(doc(`<ul id="post-list">${Array.from({ length: 5 }, (_, i) => `<li class="post"><div class="post-body"><div class="post-message"><p>da disqus ${i}</p></div></div></li>`).join('')}</ul>`));
  u.disqusNudo = testServer.html(doc(`${LUNGO}<div id="disqus_thread"><iframe src="${emb}?disqus" style="height:600px"></iframe></div>`));
  u.disqusConTitolo = testServer.html(doc(`${LUNGO}<section id="comments" class="comments"><h3>Commenti</h3><div id="disqus_thread"><iframe src="${emb}?disqus" style="height:600px"></iframe></div></section>`));
  u.disqusPost = testServer.html(doc(`${LUNGO}<div id="disqus_thread"><iframe src="${embPost}?disqus" style="height:600px"></iframe></div>`));
  u.tastoCommenti = testServer.html(doc(`${LUNGO}<button onclick="this.nextElementSibling.innerHTML='${riga('nascosto uno').replace(/"/g, '&quot;')}${riga('nascosto due').replace(/"/g, '&quot;')}'">Commenti (2)</button><ol></ol>`));
  u.tastoCommentiVerbo = testServer.html(doc(`${LUNGO}<button onclick="this.nextElementSibling.innerHTML='${riga('nascosto uno').replace(/"/g, '&quot;')}${riga('nascosto due').replace(/"/g, '&quot;')}'">Leggi i commenti</button><ol></ol>`));
  const p2 = testServer.html(doc(`${LUNGO}<ol class="comment-list">${riga('vecchio uno')}${riga('vecchio due')}</ol>`));
  u.pagineWordpress = testServer.html(doc(`${LUNGO}<section id="comments"><h2>4 commenti</h2><ol class="comment-list">${riga('nuovo uno')}${riga('nuovo due')}</ol><nav class="comment-navigation"><a href="${p2}">Commenti più vecchi</a></nav></section>`));
  u.nessuno = testServer.html(doc(LUNGO));
  u.zeroCommenti = testServer.html(doc(`${LUNGO}<section id="comments"><h3>Commenti</h3><p>Nessun commento, scrivi il primo</p></section>`));
  u.ombra = testServer.html(doc(`${LUNGO}<div id="h"></div><script>document.getElementById('h').attachShadow({mode:'open'}).innerHTML = '<div class="comment">ombra uno</div><div class="comment">ombra due</div>';</script>`));
  u.infinito = testServer.html(doc(`<h1>Feed</h1><div id="l"></div><script>let n=0;const l=document.getElementById('l');function m(){for(let i=0;i<20;i++){n++;const d=document.createElement('div');d.className='x9';d.style.height='100px';d.textContent='riga generata '+n;l.append(d);}}m();addEventListener('scroll',()=>{if(scrollY+innerHeight>document.body.scrollHeight-200)m();});</script>`));
  const out = {};
  for (const [k, url] of Object.entries(u)) {
    const t = Date.now();
    const r = await app.evaluate(async (_e, x) => {
      globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {};
      const M = process.mainModule.require(x.file);
      const y = await M.leggiCommenti(x.url, {});
      return { ok: y.ok, d: y.dettaglio, c: y.commenti, testo: String(y.testo).slice(0, 260), n: y.totale };
    }, { url, file: `${process.cwd()}/src/main/services/commentiTutti.js` });
    out[k] = { ms: Date.now() - t, ...r };
    console.log(k, JSON.stringify(out[k]));
  }
  expect(1).toBe(1);
});
