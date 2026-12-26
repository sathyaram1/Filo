import { test, expect } from '../../fixtures/electron.mjs';

const doc = (corpo, testa = '') => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prova</title>${testa}</head><body>${corpo}</body></html>`;
const LUNGO = '<p>testo dell\'articolo lungo.</p>'.repeat(30);

test('esplora2', async ({ app, testServer, openTab }) => {
  test.setTimeout(600_000);
  const legge = (url, conScheda) => app.evaluate(async ({ BrowserWindow }, x) => {
    globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {};
    const M = process.mainModule.require(x.file);
    let wc = null;
    if (x.conScheda) for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs?.tabs || [])) if (t.view?.webContents?.getURL() === x.url) wc = t.view.webContents;
    const y = await M.leggiCommenti(x.url, { wc });
    return { scheda: !!wc, ok: y.ok, d: y.dettaglio, c: y.commenti, testo: String(y.testo).slice(0, 700), n: y.totale };
  }, { url, conScheda, file: `${process.cwd()}/src/main/services/commentiTutti.js` });

  // Chi non è entrato vede l'invito ad accedere; la scheda dell'utente (cookie) vede il post coi commenti.
  const social = testServer.html(doc(`<div id="r"></div><script>
    document.getElementById('r').innerHTML = document.cookie.includes('dentro=1')
      ? '<div class="x1">Il post</div>' + Array.from({ length: 6 }, (_, i) => '<div class="x7k"><span>amico' + i + '</span><span> io dico la cosa ' + i + '</span></div>').join('')
      : '<h1>Accedi per continuare</h1><p>Entra con la tua email</p>';</script>`));
  const page = await openTab(social);
  await page.evaluate(() => { document.cookie = 'dentro=1'; location.reload(); });
  await expect(page.locator('body')).toContainText('io dico la cosa 5');
  await page.waitForTimeout(500);
  console.log('SOCIAL', JSON.stringify(await legge(social, true)));

  // La forma vera di WordPress coi commenti divisi in pagine.
  const c = (n) => `<li id="comment-${n}" class="comment even thread-even depth-1"><article id="div-comment-${n}" class="comment-body"><footer class="comment-meta"><div class="comment-author vcard"><b class="fn">Persona ${n}</b></div></footer><div class="comment-content"><p>Opinione ${n}. ${'parole '.repeat(60)}</p></div><div class="reply"><a class="comment-reply-link" href="#r">Rispondi</a></div></article></li>`;
  const wp = (a, b, nav) => doc(`${LUNGO}<div id="comments" class="comments-area"><h2 class="comments-title">40 commenti</h2><ol class="comment-list">${Array.from({ length: b - a + 1 }, (_, i) => c(a + i)).join('')}</ol>${nav}<div id="respond" class="comment-respond"><h3 id="reply-title" class="comment-reply-title">Lascia un commento</h3><form id="commentform" class="comment-form"><textarea id="comment"></textarea></form></div></div>`);
  const vecchia = testServer.html(wp(1, 20, ''));
  const nuova = testServer.html(wp(21, 40, `<nav class="navigation comment-navigation"><div class="nav-links"><div class="nav-previous"><a href="${vecchia}">Commenti meno recenti</a></div></div></nav>`));
  console.log('WP UNA', JSON.stringify(await legge(vecchia)));
  const w = await legge(nuova);
  console.log('WP PAGINE', JSON.stringify(w));
  const nuova2 = testServer.html(wp(21, 40, `<nav class="navigation"><div class="nav-links"><a href="${vecchia}">Commenti meno recenti</a></div></nav>`));
  console.log('WP PAGINE2', JSON.stringify(await legge(nuova2)));

  const di = testServer.html(doc(`${LUNGO}<section id="comments"><div class="list" id="l"></div><button id="b">Mostra di più</button></section><script>let n=0;const l=document.getElementById('l');function m(){for(let i=0;i<5;i++){n++;const d=document.createElement('div');d.className='comment';d.innerHTML='<p>parere '+n+'</p>';l.append(d);}if(n>=25)document.getElementById('b')?.remove();}m();document.getElementById('b').onclick=m;</script>`));
  console.log('MOSTRA DI PIU', JSON.stringify(await legge(di)));
  const link = testServer.html(doc(`${LUNGO}<section id="comments"><div class="list" id="l"></div><a id="b" href="?pagina=2">Carica altri commenti</a></section><script>let n=0;const l=document.getElementById('l');function m(){for(let i=0;i<5;i++){n++;const d=document.createElement('div');d.className='comment';d.innerHTML='<p>parere '+n+'</p>';l.append(d);}if(n>=25)document.getElementById('b')?.remove();}m();document.getElementById('b').onclick=(e)=>{e.preventDefault();m();};</script>`));
  console.log('LINK', JSON.stringify(await legge(link)));
  // Lo stesso sito vero di un pannello, ma con la casella per scrivere in fondo.
  expect(1).toBe(1);
});
