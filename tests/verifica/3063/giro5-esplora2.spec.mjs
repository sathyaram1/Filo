// #3063 giro 5: esplorazione. Non resta nel ramo.
import { test } from '../../fixtures/electron.mjs';

const doc = (corpo) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prova</title></head><body>${corpo}</body></html>`;
const leggi = (app, url) => app.evaluate(async (_e, u) => {
  globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {};
  const t0 = Date.now();
  const { output: o } = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'LEGGI_PAGINA', url: u, commenti: true });
  return { ok: o.ok, errore: o.errore, dettaglio: o.dettaglio, testo: String(o.testo || ''), nota: (o.commenti && o.commenti.nota) || '', raccolti: o.commenti ? o.commenti.raccolti : 0, ms: Date.now() - t0 };
}, url);
const mostra = (n, r) => console.log(`[${n}] ${r.ms} ms raccolti=${r.raccolti} ok=${r.ok} ${r.errore || ''} ${r.dettaglio || ''}\n   ${r.nota}\n   ${r.testo.slice(0, 500).replace(/\n/g, ' | ')}`);

test('forme', async ({ app, testServer }) => {
  test.setTimeout(240_000);
  // Una lista che tiene solo i commenti vicini, ognuno col suo nodo finché resta in vista (come le liste dei siti veri).
  const conNodi = '<section id="comments"><h2>60 commenti</h2><div id="i" style="height:6000px;position:relative"></div></section><script>const i=document.getElementById("i"),m=new Map();function r(){const da=Math.max(0,Math.floor(scrollY/100)-2),a=Math.min(60,da+12);for(const [k,e] of m)if(k<da||k>=a){e.remove();m.delete(k);}for(let k=da;k<a;k++)if(!m.has(k)){const e=document.createElement("div");e.className="comment";e.style.cssText="position:absolute;height:100px;top:"+k*100+"px";e.textContent="virtuale "+k+".";const dopo=[...m].filter(([x])=>x>k).sort((x,y)=>x[0]-y[0])[0];i.insertBefore(e,dopo?dopo[1]:null);m.set(k,e);}}addEventListener("scroll",r);r();</script>';
  const reddit = `<shreddit-app><shreddit-post comment-count="7"></shreddit-post><shreddit-comment-tree>${[1, 2, 3].map((i) => `<shreddit-comment author="u${i}" score="${i}0" depth="0"><div slot="comment"><p>parere reddit ${i}</p></div></shreddit-comment>`).join('')}<div id="l"></div><button id="b">View more comments</button></shreddit-comment-tree></shreddit-app><script>b.onclick=()=>{l.innerHTML=[4,5,6,7].map((i)=>'<shreddit-comment author="u'+i+'" score="1" depth="1"><div slot="comment"><p>parere reddit '+i+'</p></div></shreddit-comment>').join('');b.remove();};</script>`;
  const infinitoArticoli = '<article><p>testo lungo</p></article><section id="comments"><h2>3 commenti</h2><ol class="comment-list"><li class="comment"><p>uno</p></li><li class="comment"><p>due</p></li><li class="comment"><p>tre</p></li></ol></section><div id="altri"></div><div id="s" style="height:10px"></div><script>let n=0;new IntersectionObserver((v)=>{if(v[0].isIntersecting&&n<9){n++;const a=document.createElement("article");a.innerHTML="<h2>Altro articolo "+n+"</h2><div style=\'height:1500px\'>testo</div>";document.getElementById("altri").append(a);}}).observe(document.getElementById("s"));</script>';
  const [a, b, c] = await Promise.all([conNodi, reddit, infinitoArticoli].map((x) => leggi(app, testServer.html(doc(x)))));
  mostra('virtuale coi nodi', a); mostra('reddit', b); mostra('articoli senza fine', c);
});
