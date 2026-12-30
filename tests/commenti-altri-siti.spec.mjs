// #3063 — tutti i commenti fuori da YouTube, nelle forme in cui i siti li tengono indietro: un pannello con la sua barra,
// un riquadro di un altro servizio, un tasto, un'altra pagina, la scheda di chi è entrato, un componente del sito.
// Le pagine sono finte e con la forma dei temi più usati; i siti veri non si provano da qui.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';

const doc = (corpo) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prova</title></head><body>${corpo}</body></html>`;
const ARTICOLO = '<p>testo dell\'articolo lungo.</p>'.repeat(30);
const commenti = (n, testo) => Array.from({ length: n }, (_, i) => `<li class="comment"><p>${testo} ${i + 1}.</p></li>`).join('');

// La stessa azione che la chat esegue quando il modello chiede tutti i commenti. Il server di prova sta sul computer:
// il controllo della rete di casa qui non c'entra.
const tuttiICommenti = (app, url) => app.evaluate(async (_e, u) => {
  globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {};
  const { output: o } = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'LEGGI_PAGINA', url: u, commenti: true });
  return { ok: o.ok, dettaglio: o.dettaglio, testo: String(o.testo || ''), nota: (o.commenti && o.commenti.nota) || '', raccolti: o.commenti ? o.commenti.raccolti : 0 };
}, url);

const TUTTI = /La pagina non ne dava altri\. .*Qui sotto ci sono tutti/;

test('un pannello con la sua barra di scorrimento si scorre fino in fondo', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const pannello = ({ classe, sentinella, sotto }) => doc(`<h1>Il video</h1>
<div id="p" style="height:400px;overflow-y:auto;width:400px"><div id="l"></div><div style="height:${sotto}px"></div><div id="s" style="height:10px"></div></div>
<script>
let n = 0; const l = document.getElementById('l'); const p = document.getElementById('p'); const s = document.getElementById('s');
function metti() { for (let i = 0; i < 10; i++) { n++; const d = document.createElement('div'); d.className = '${classe}'; d.style.height = '90px'; d.innerHTML = '<span>persona' + n + '</span> <span>opinione numero ' + n + ' sul pane</span>'; l.append(d); } }
metti();
${sentinella
    ? 'const o = new IntersectionObserver((v) => { if (!v.some((x) => x.isIntersecting) || n >= 60) return; setTimeout(() => { metti(); o.unobserve(s); o.observe(s); }, 100); }, { root: p }); o.observe(s);'
    : 'let occupato = false; p.addEventListener("scroll", () => { if (occupato || n >= 60 || p.scrollTop + p.clientHeight < p.scrollHeight - 20) return; occupato = true; setTimeout(() => { metti(); occupato = false; }, 100); });'}
</script>`);
  const forme = [
    { classe: 'comment', sentinella: true, sotto: 60 },
    { classe: 'comment', sentinella: false, sotto: 60 },
    // I nomi generati dal sito (Instagram, i post aperti di Facebook): i commenti non si riconoscono, il pannello sì.
    { classe: 'x1abc', sentinella: true, sotto: 0 },
  ];
  const letti = await Promise.all(forme.map((f) => tuttiICommenti(app, testServer.html(pannello(f)))));
  letti.forEach((r, i) => {
    expect(r.ok, r.dettaglio).toBe(true);
    for (const n of [1, 60]) expect(r.testo, JSON.stringify(forme[i])).toContain(`opinione numero ${n} sul pane`);
  });
  expect(letti[0].raccolti).toBe(60);
});

test('i commenti in un riquadro di un altro servizio (Disqus) si leggono, e se non si aprono Filo lo dice', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const conNome = testServer.html(doc(`<ul>${[0, 1, 2, 3, 4].map((i) => `<li class="comment"><div class="comment-content"><p>parere incorporato ${i}</p></div></li>`).join('')}</ul>`));
  const senzaNome = testServer.html(doc(`<ul>${[0, 1, 2, 3, 4].map((i) => `<li class="post"><div class="post-message"><p>parere incorporato ${i}</p></div></li>`).join('')}</ul>`));
  const riquadro = (u) => `<iframe src="${u}" style="width:600px;height:600px"></iframe>`;
  const [sezione, disqus, insieme, chiuso] = await Promise.all([
    `<section id="comments" class="comments"><h3>Commenti</h3>${riquadro(conNome)}</section>`,
    `<div id="disqus_thread">${riquadro(`${senzaNome}?disqus`)}</div>`,
    `<ol class="comment-list">${commenti(2, 'parere del sito')}</ol><div id="disqus_thread">${riquadro(`${conNome}?disqus`)}</div>`,
    `<ol class="comment-list">${commenti(2, 'parere del sito')}</ol>${riquadro(`${testServer.origin}/manca?disqus`)}`,
  ].map((corpo) => tuttiICommenti(app, testServer.html(doc(ARTICOLO + corpo)))));

  expect(sezione.raccolti).toBe(5);
  for (const i of [0, 4]) for (const r of [sezione, disqus, insieme]) expect(r.testo).toContain(`parere incorporato ${i}`);
  expect(disqus.testo, 'il testo del riquadro, non quello dell\'articolo').not.toContain('testo dell\'articolo');
  expect(disqus.nota).toContain('il testo del riquadro dei commenti');
  expect(insieme.raccolti).toBe(7);
  expect(chiuso.raccolti).toBe(2);
  expect(chiuso.nota).toMatch(/Non sono tutti: il riquadro dei commenti, che sta su un altro sito, non si è lasciato aprire/);
});

test('un tasto o un link con un nome comune porta tutti gli altri commenti', async ({ app, testServer }) => {
  test.setTimeout(150_000);
  const CARICA = `<script>let n=0;const l=document.getElementById('l'),b=document.getElementById('b');
function metti(){for(let i=0;i<5;i++){n++;const d=document.createElement('div');d.className='comment';d.innerHTML='<p>parere numero '+n+'.</p>';l.append(d);}if(n>=25)b.remove();}
metti();b.onclick=(e)=>{e.preventDefault();metti();};</script>`;
  const nomi = ['Mostra di più', 'Load more', 'Commenti precedenti', 'Older comments'];
  const tasti = [...nomi.map((t) => `<button id="b">${t}</button>`), '<a id="b" href="?pagina=2">Carica altri commenti</a>'];
  const letti = await Promise.all(tasti.map((t) => tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<section id="comments"><div id="l"></div>${t}</section>${CARICA}`)))));
  letti.forEach((r, i) => {
    expect(r.raccolti, tasti[i]).toBe(25);
    expect(r.testo).toContain('parere numero 25.');
  });
});

test('la sezione chiusa si apre una volta sola, e un secondo clic non la richiude', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  // Il secondo clic richiude: una sezione che si riapre e richiude a ogni giro perderebbe quello che arriva scorrendo.
  const sezione = (nome) => doc(`${ARTICOLO}<button id="b">${nome}</button><ol id="l"></ol><script>window.volte=0;
document.getElementById('b').onclick=()=>{const l=document.getElementById('l');l.innerHTML=(volte++%2)?'':'${commenti(2, 'parere nascosto')}';};</script>`);
  const nomi = ['Commenti (2)', 'Apri i commenti', 'Comments (2)', 'Mostra tutti i commenti'];
  const letti = await Promise.all(nomi.map((n) => tuttiICommenti(app, testServer.html(sezione(n)))));
  letti.forEach((r, i) => {
    expect(r.raccolti, nomi[i]).toBe(2);
    expect(r.testo, nomi[i]).toContain('parere nascosto 2.');
  });
});

// La forma dei temi di WordPress coi commenti divisi in pagine.
const voce = (n) => `<li id="comment-${n}" class="comment even depth-1"><article id="div-comment-${n}" class="comment-body"><footer class="comment-meta"><div class="comment-author vcard"><b class="fn">Persona ${n}</b></div></footer><div class="comment-content"><p>Parere numero ${n}. ${'parole '.repeat(30)}</p></div></article></li>`;
const blog = (da, a, nav = '') => doc(`${ARTICOLO}<div id="comments" class="comments-area"><h2 class="comments-title">60 commenti su “Il pane”</h2><ol class="comment-list">${Array.from({ length: a - da + 1 }, (_, i) => voce(da + i)).join('')}</ol>${nav}</div>`);
const nav = (u, testo = 'Commenti meno recenti') => `<nav class="navigation comment-navigation"><div class="nav-links"><div class="nav-previous"><a href="${u}">${testo}</a></div></div></nav>`;

test('un blog coi commenti divisi in pagine: si leggono tutte, e una che non si apre si dice', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const prima = testServer.html(blog(1, 20));
  const seconda = testServer.html(blog(21, 40, nav(prima)));
  const [intero, rotto] = await Promise.all([
    tuttiICommenti(app, testServer.html(blog(41, 60, nav(seconda)))),
    tuttiICommenti(app, testServer.html(blog(41, 60, nav(`${testServer.origin}/manca`, '1')))),
  ]);
  expect(intero.raccolti).toBe(60);
  for (const n of [1, 40, 60]) expect(intero.testo).toContain(`Parere numero ${n}.`);
  expect(intero.nota).toMatch(TUTTI);
  expect(rotto.raccolti).toBe(20);
  expect(rotto.nota).toMatch(/Non sono tutti: 1 pagina di commenti non è stata letta/);
});

test('un social che mostra i commenti solo a chi è entrato: arrivano quelli già caricati nella scheda aperta', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(doc(`<div id="r"></div><script>
    document.getElementById('r').innerHTML = document.cookie.includes('dentro=1')
      ? '<div class="x1">Il post</div>' + [0, 1, 2, 3, 4, 5].map((i) => '<div class="x7k"><span>amico' + i + '</span><span> io dico la cosa ' + i + '</span></div>').join('')
      : '<h1>Accedi per continuare</h1><p>Entra con la tua email</p>';</script>`));
  const page = await openTab(url);
  await page.evaluate(() => { document.cookie = 'dentro=1'; location.reload(); });
  await expect(page.locator('body')).toContainText('io dico la cosa 5');
  const r = await tuttiICommenti(app, url);
  for (const i of [0, 5]) expect(r.testo).toContain(`io dico la cosa ${i}`);
  expect(r.testo.indexOf('io dico la cosa 5'), 'prima la scheda, poi la copia').toBeLessThan(r.testo.indexOf('Accedi per continuare') >>> 0);
  expect(r.nota).toContain('la scheda dell\'utente aveva già caricato');
});

test('il conto del sito, la sezione vuota, il commento solo e i componenti del sito', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const sezione = (corpo) => testServer.html(doc(`${ARTICOLO}<section id="comments">${corpo}</section>`));
  const [mancano, vuota, solo, ombra] = await Promise.all([
    tuttiICommenti(app, sezione(`<h2>40 commenti</h2><ol class="comment-list">${commenti(2, 'parere')}</ol>`)),
    tuttiICommenti(app, sezione('<h3>Commenti</h3><p class="no-comments">Nessun commento, scrivi il primo</p>')),
    tuttiICommenti(app, sezione('<h3>1 commento</h3><ol class="comment-list"><li class="comment"><p>Parere solitario</p></li></ol>')),
    tuttiICommenti(app, testServer.html(doc(`${ARTICOLO}<div id="h"></div><script>document.getElementById('h').attachShadow({ mode: 'open' }).innerHTML = '<div class="comment">parere ombra uno</div><div class="comment">parere ombra due</div>';</script>`))),
  ]);
  expect(mancano.raccolti).toBe(2);
  expect(mancano.nota).toContain('Non sono tutti: ne mancano 38');
  expect(mancano.nota).not.toMatch(/non ne dava altri|ci sono tutti/);
  expect(vuota.raccolti).toBe(0);
  expect(solo.raccolti).toBe(1);
  expect(solo.nota).toMatch(TUTTI);
  expect(ombra.raccolti).toBe(2);
  expect(ombra.testo).toContain('parere ombra due');
});

// Un sito che conta ogni richiesta: chi legge può avere gli accessi dell'utente, quindi un voto o un link seguito si vede.
async function sitoCheConta(pagine) {
  const colpi = {};
  const srv = createServer((req, res) => {
    const via = req.url.split('?')[0];
    colpi[via] = (colpi[via] || 0) + 1;
    res.writeHead(pagine[via] ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(pagine[via] || '');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { colpi, origine: `http://127.0.0.1:${srv.address().port}`, chiudi: () => { srv.closeAllConnections?.(); return new Promise((r) => srv.close(r)); } };
}

test('la copia non vota, non segue i collegamenti e un tasto non la porta altrove', async ({ app }) => {
  test.setTimeout(90_000);
  const fuori = await sitoCheConta({ '/altrove': doc('<p>altrove</p>') });
  const pagine = {};
  const sito = await sitoCheConta(pagine);
  const vota = `<button onclick="fetch('/voto', { method: 'POST' })">Mi piace</button><a href="/voto-link">Mi piace</a>`;
  const riga = (t) => `<li class="comment"><p>${t}</p>${vota}<a href="/profilo">persona</a><a href="/rispondi">Rispondi al commento</a><a href="/singolo">Mostra altro</a></li>`;
  pagine['/post'] = doc(`${ARTICOLO}<div class="consigliati"><a href="/altro-articolo#commenti">12 commenti</a></div>
    <section id="comments"><ol class="comment-list">${riga('parere uno')}${riga('parere due')}</ol>
      <button onclick="location.href='${fuori.origine}/altrove'">Mostra altri commenti</button>
      <button onclick="location.href='/post-2'">Carica altri commenti</button></section>`);
  pagine['/post-2'] = doc(`${ARTICOLO}<section id="comments"><ol class="comment-list">${riga('parere tre')}${riga('parere quattro')}</ol></section>`);
  try {
    const r = await tuttiICommenti(app, `${sito.origine}/post`);
    for (const t of ['uno', 'due', 'tre', 'quattro']) expect(r.testo, 'la pagina resta quella, e l\'altra di commenti la legge una copia sua').toContain(`parere ${t}`);
    expect(r.raccolti).toBe(4);
    for (const via of ['/voto', '/voto-link', '/profilo', '/rispondi', '/singolo', '/altro-articolo']) expect(sito.colpi[via], via).toBeUndefined();
    expect(sito.colpi['/post-2']).toBe(1);
    expect(fuori.colpi['/altrove'], 'un altro sito non si apre').toBeUndefined();
  } finally { await Promise.all([sito.chiudi(), fuori.chiudi()]); }
});
