// Esplorazione del giro 2 di #3063: non resta nel ramo.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, ARTICOLO, tuttiICommenti } from './aiuti.mjs';

const mostra = (nome, r) => console.log(`[${nome}] raccolti=${r.raccolti} ok=${r.ok} ${r.dettaglio || ''}\n  nota: ${r.nota}\n  testo: ${r.testo.slice(0, 900).replace(/\n/g, '\n         ')}`);

const V = [1, 2, 3];
const FORME = {
  'WP classico con risposte': `<div id="comments"><h3 id="comments-title">4 risposte a Pane</h3><ol class="commentlist">${V.map((i) => `<li class="comment even thread-even depth-1" id="li-comment-${i}"><div id="comment-${i}"><div class="comment-author vcard"><cite class="fn">P${i}</cite></div><div class="comment-meta commentmetadata"><a href="#comment-${i}">2 maggio</a></div><div class="comment-body"><p>wp ${i}</p></div><div class="reply"><a class="comment-reply-link" href="?replytocom=${i}">Rispondi</a></div></div>${i === 1 ? '<ul class="children"><li class="comment depth-2" id="li-comment-9"><div id="comment-9"><div class="comment-body"><p>wp risposta</p></div></div></li></ul>' : ''}</li>`).join('')}</ol></div>`,
  'WP a blocchi': `<div class="wp-block-comments"><h2 class="wp-block-comments-title">3 risposte</h2><ol class="wp-block-comment-template">${V.map((i) => `<li id="comment-${i}" class="comment even depth-1"><div class="wp-block-columns"><div class="wp-block-comment-author-name">P${i}</div><div class="wp-block-comment-date"><time>oggi</time></div><div class="wp-block-comment-content"><p>blocco ${i}</p></div><div class="wp-block-comment-reply-link"><a class="comment-reply-link" href="?r">Rispondi</a></div></div></li>`).join('')}</ol></div>`,
  'BEM comments-list__comment': `<div class="comments-list">${V.map((i) => `<div class="comments-list__comment"><span class="comments-list__author">P${i}</span><p class="comments-list__text">bem ${i}</p></div>`).join('')}</div>`,
  'BEM comments__item uno solo': '<div class="comments"><div class="comments__item"><p class="comments__text">solo uno</p></div></div>',
  'BEM comments-list__comment uno solo': '<div class="comments-list"><div class="comments-list__comment"><p>solo uno bem</p></div></div>',
  'comment uno solo dentro comments': '<div class="comments"><div class="comment"><p>solo uno semplice</p></div></div>',
  'commentText solo': '<div class="post"><div class="commentText">testo solo</div></div>',
  'Drupal': `<section class="comments"><h2>Commenti</h2>${V.map((i) => `<article class="comment js-comment"><footer class="comment__meta"><p class="comment__author">P${i}</p></footer><div class="comment__content"><h3 class="comment__title">Titolo ${i}</h3><p>drupal ${i}</p></div></article>`).join('')}</section>`,
  'Blogger': `<div class="comments" id="comments"><h4>3 commenti:</h4><div id="Blog1_comments-block-wrapper"><dl id="comments-block">${V.map((i) => `<dt class="comment-author" id="c${i}">P${i} ha detto...</dt><dd class="comment-body" id="Blog1_cmt-${i}"><p>blogger ${i}</p></dd><dd class="comment-footer"><span class="comment-timestamp">oggi</span></dd>`).join('')}</dl></div></div>`,
  'StackOverflow': `<div class="comments js-comments-container"><ul class="comments-list js-comments-list">${V.map((i) => `<li id="comment-${i}" class="comment js-comment"><div class="comment-score">3</div><div class="comment-text js-comment-text-and-form"><div class="comment-body js-comment-edit-hide"><span class="comment-copy">so ${i}</span> – <a class="comment-user">P${i}</a> <span class="comment-date">ieri</span></div></div></li>`).join('')}</ul></div>`,
  'sezione senza nomi dentro': `<section id="comments">${V.map((i) => `<article><b>P${i}</b><p>anonima ${i}</p></article>`).join('')}</section>`,
  'nomi di modulo React': `<div class="CommentsSection_root__x1">${V.map((i) => `<div class="Comment_wrapper__a${1}"><div class="Comment_author__b">P${i}</div><div class="Comment_body__c">react ${i}</div></div>`).join('')}</div>`,
  'CommentThread annidati': `<div class="CommentTree">${V.map((i) => `<div class="CommentThread"><div class="Comment"><p>thread ${i}</p></div><div class="CommentThread"><div class="Comment"><p>annidata ${i}</p></div></div></div>`).join('')}</div>`,
  'Instagram-like testid': `<div>${V.map((i) => `<div data-testid="post-comment-root-${i}"><span>ig ${i}</span></div>`).join('')}</div>`,
  'old reddit': `<div class="commentarea"><div class="panestack-title"><span class="title">all 3 comments</span></div><div class="sitetable nestedlisting">${V.map((i) => `<div class="thing noncollapsed comment id-t1_${i}"><div class="entry unvoted"><p class="tagline"><a class="author">P${i}</a></p><form class="usertext"><div class="usertext-body"><div class="md"><p>old ${i}</p></div></div></form><ul class="flat-list buttons"><li class="first"><a href="/r/x/comments/1/_/${i}" class="bylink">permalink</a></li></ul></div><div class="child"></div></div>`).join('')}</div></div>`,
};

test('le forme dei siti, ramo e main', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const main = readFileSync(process.env.MAIN_COMMENTI, 'utf8');
  const ramo = readFileSync('src/shared/commentiPagina.js', 'utf8');
  for (const [nome, corpo] of Object.entries(FORME)) {
    const page = await openTab(testServer.html(doc(ARTICOLO + corpo)));
    const letto = async (codice) => { await page.evaluate(`${codice};0`); return page.evaluate(() => { const r = globalThis.SN_COMMENTI_PAGINA.leggi(document); return { t: r.totale, c: r.commenti.map((c) => (c.risposta ? '↳' : '') + c.testo.slice(0, 60)), pagina: !!r.pagina }; }); };
    const a = await letto(main); const b = await letto(ramo);
    console.log(`## ${nome}\n   main ${JSON.stringify(a)}\n   ramo ${JSON.stringify(b)}`);
    await page.close().catch(() => {});
  }
});

test('commenti che cambiano mentre si legge', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const [ore, tagliati, virtuale] = await Promise.all([
    `<section id="comments"><ol class="comment-list">${[1, 2, 3].map((i) => `<li class="comment"><b>P${i}</b> <time class="t">1 secondo fa</time><p>orologio ${i}</p></li>`).join('')}</ol></section><script>let s=1;setInterval(()=>{s++;document.querySelectorAll('.t').forEach((t)=>t.textContent=s+' secondi fa');},1000);</script>`,
    `<section id="comments"><ol class="comment-list">${[1, 2, 3].map((i) => `<li class="comment"><p class="x">inizio lungo ${i}… </p><span role="button" tabindex="0" class="m">Mostra altro</span></li>`).join('')}</ol></section><script>document.querySelectorAll('.m').forEach((m)=>m.onclick=()=>{m.previousElementSibling.textContent+=' e la fine del commento';m.remove();});</script>`,
    '<section id="comments"><h2>60 commenti</h2><div id="p" style="height:400px;overflow:auto"><div id="i" style="height:6000px;position:relative"></div></div></section><script>const p=document.getElementById("p"),i=document.getElementById("i");function r(){const da=Math.max(0,Math.floor(p.scrollTop/100)-1);let h="";for(let k=da;k<Math.min(60,da+7);k++)h+="<div class=comment style=\'position:absolute;height:100px;top:"+k*100+"px\'>virtuale "+k+".</div>";i.innerHTML=h;}p.onscroll=r;r();</script>',
  ].map((c) => tuttiICommenti(app, testServer.html(doc(ARTICOLO + c)))));
  mostra('orologio', ore); mostra('tagliati', tagliati); mostra('virtuale', virtuale);
});

test('un post non riconosciuto in scheda e copia', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(doc(`${ARTICOLO}<div>${[1, 2, 3, 4].map((i) => `<div class="x${i}"><span>persona ${i}</span><span>frase numero ${i}</span></div>`).join('')}</div>`));
  await openTab(url);
  mostra('riga per riga', await tuttiICommenti(app, url));
});

test('aspetto delle Preferenze', async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, tema);
    await page.locator('#commentiTutti').scrollIntoViewIfNeeded();
    await page.locator('#sec-lettura-pagine').screenshot({ path: `tests/.shots/giro2-pref-${tema}.png` });
  }
});
