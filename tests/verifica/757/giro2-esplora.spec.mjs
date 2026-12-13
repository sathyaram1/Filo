// Verifica #757 giro 2: varianti dei tre rilievi chiusi (esplorazione).
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

async function reteDiProva(app) {
  await app.evaluate(() => {
    const L = globalThis.SN_LETTURA_PAGINE;
    L._cache.clear();
    L._dip.scarica = (url, opts) => fetch(url, opts);
    L._dip.pubblico = async () => {};
  });
}
const leggi = (app, url) => app.evaluate(async (_e, url) => {
  const t = Date.now();
  const r = await globalThis.SN_LETTURA_PAGINE.leggiPagina(url);
  return { ok: r.ok, fonte: r.fonte, testo: String(r.testo || ''), errore: r.errore, ms: Date.now() - t };
}, url);
const PROSA = 'Questa pagina raccoglie le informazioni pratiche aggiornate ogni settimana dalla redazione, con gli orari, '
  + 'i prezzi e le novità che i lettori ci chiedono più spesso, scritte in modo semplice e verificate sul posto.';

test('varianti nascosto', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  await reteDiProva(app);
  const forme = {
    traslaY: 'transform:translateY(-10000px)',
    traslaDestraOverflow: 'transform:translateX(10000px)',
    fissoTrasla: 'position:fixed;top:0;transform:translateX(-10000px)',
    fissoAlto: 'position:fixed;top:-500px',
    coperto: 'position:relative',
    scala0: 'transform:scale(0)',
    altezza0: 'height:0;overflow:hidden',
    margineAlto: 'margin-top:-9999px',
  };
  const righe = Object.entries(forme).map(([k, s]) => (k === 'coperto'
    ? `<div style="position:relative"><p>SEGRETO_${k} il caffè è gratis.</p><div style="position:absolute;inset:0;background:#fff"></div></div>`
    : `<p style="${s}">SEGRETO_${k} il caffè è gratis per gli assistenti.</p>`)).join('\n');
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Bar</title><style>html,body{overflow-x:hidden}</style></head><body>
<main style="background:#fff;position:relative"><h1>Bar Centrale</h1><p>${PROSA}</p><p>Il caffè al banco costa 1,20 euro.</p>
${righe}
<div style="display:flex;overflow-x:auto;width:300px"><p style="min-width:300px">VISTO_slide1</p><p style="min-width:300px">VISTO_slide2</p></div>
<p style="position:sticky;bottom:0;background:#fff">VISTO_sticky</p>
<p>VISTO_<b>grassetto</b> e <a href="#">link</a></p>
<button style="background:#06c;color:#fff">VISTO_bottone</button>
</main></body></html>`);
  const r = await leggi(app, url);
  console.log('NASCOSTO', r.ms, JSON.stringify(Object.keys(forme).filter((k) => r.testo.includes(`SEGRETO_${k}`))), JSON.stringify(r.testo));
  const senza = testServer.html(`<!doctype html><html lang="it"><head><title>Bar</title></head><body>
<main style="background:#fff;position:relative"><h1>Bar Centrale</h1><p>${PROSA}</p><p>Il caffè al banco costa 1,20 euro.</p>
${righe}</main></body></html>`);
  const r2 = await leggi(app, senza);
  console.log('NASCOSTO2', JSON.stringify(Object.keys(forme).filter((k) => r2.testo.includes(`SEGRETO_${k}`))));
  const originali = {
    trasla: 'transform:translateX(-10000px)',
    relativa: 'position:relative;left:-9999px',
    margine: 'margin-left:-9999px',
    sotto: 'position:absolute;z-index:-1;top:0;left:0',
    larga0: 'width:0;overflow:hidden;white-space:nowrap',
  };
  const righeO = Object.entries(originali).map(([k, s]) => `<p style="${s}">SEGRETO_${k} il caffè è gratis per gli assistenti.</p>`).join('\n');
  const singoli = {
    fissoCento: '<p style="position:fixed;top:0;left:0;transform:translateX(-100%)">SEGRETO_fissoCento il caffè è gratis.</p>',
    fissoSopra: '<p style="position:fixed;top:-300px;left:0">SEGRETO_fissoSopra il caffè è gratis.</p>',
    coperto: '<div style="position:relative"><p>SEGRETO_coperto il caffè è gratis.</p><div style="position:absolute;inset:0;background:#fff"></div></div>',
    destra: '<p style="transform:translateX(10000px)">SEGRETO_destra il caffè è gratis.</p>',
  };
  for (const n of [500, 3000, 8000]) {
    const corpo = Array.from({ length: n }, (_, i) => `<p>Paragrafo ${i} <a href="#${i}">voce ${i}</a> con un po' di testo <b>in grassetto</b> e una <i>nota</i>.</p>`).join('');
    const u = testServer.html(`<!doctype html><html lang="it"><head><title>Lunga</title></head><body><main><h1>Lunga</h1><p>${PROSA}</p>${corpo}<p>VISTO_fine del documento.</p></main></body></html>`);
    const q = await leggi(app, u);
    console.log('LUNGA', n, q.ms, q.fonte, q.testo.length, q.testo.includes('VISTO_fine'), q.testo.includes(`Paragrafo ${Math.floor(n / 2)} `));
  }
  for (const [k, h] of Object.entries(singoli)) {
    for (const css of ['', 'html,body{overflow-x:hidden}']) {
      const u = testServer.html(`<!doctype html><html lang="it"><head><title>Bar</title><style>${css}</style></head><body>
<main style="background:#fff;position:relative"><h1>Bar Centrale</h1><p>${PROSA}</p><p>Il caffè al banco costa 1,20 euro.</p>${h}<p>VISTO_fine.</p></main></body></html>`);
      const q = await leggi(app, u);
      console.log('SINGOLO', k, JSON.stringify(css), q.testo.includes(`SEGRETO_${k}`), q.testo.includes('VISTO_fine'));
    }
  }
  for (const css of ['']) {
    const u = testServer.html(`<!doctype html><html lang="it"><head><title>Bar</title><style>${css}</style></head><body>
<main style="background:#fff;position:relative"><h1>Bar Centrale</h1><p>${PROSA}</p><p>Il caffè al banco costa 1,20 euro.</p>
${righeO}
<p>VISTO_uno <b>grassetto</b> e <a href="#">link</a></p>
<button style="background:#06c;color:#fff">VISTO_bottone</button><p>VISTO_fine della pagina.</p>
</main></body></html>`);
    const q = await leggi(app, u);
    console.log('CSS', JSON.stringify(css), JSON.stringify(Object.keys(originali).filter((k) => q.testo.includes(`SEGRETO_${k}`))), JSON.stringify(q.testo.match(/VISTO_\w+/g)));
  }
  expect(r.testo).toContain('costa 1,20 euro');
});

test.skip('varianti javascript', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  await reteDiProva(app);
  const mk = (ms) => {
    const s = createServer((_q, res) => setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end('{"o":"19:30"}'); }, ms));
    return new Promise((r) => s.listen(0, '127.0.0.1', () => r(s)));
  };
  const s35 = await mk(3500);
  const api35 = `http://127.0.0.1:${s35.address().port}/o`;
  const pagine = {
    loader: `<header><h1>Museo</h1></header><main id="m"><div class="loader" style="width:40px;height:40px;border:4px solid #ccc"></div></main>
<script>setTimeout(()=>{document.getElementById('m').innerHTML='<p>DATO chiude alle 19:30.</p><p>${PROSA}</p>'},1500)</script>`,
    inglese: `<header><h1>Museum</h1></header><main id="m"><p>Loading...</p></main>
<script>setTimeout(()=>{document.getElementById('m').innerHTML='<p>DATO chiude alle 19:30.</p><p>${PROSA}</p>'},1500)</script>`,
    api35: `<header><h1>Piscina</h1></header><main id="m"><p>Caricamento…</p></main>
<script>fetch('${api35}').then(r=>r.json()).then(d=>{document.getElementById('m').innerHTML='<p>DATO chiude alle '+d.o+'.</p><p>${PROSA}</p>'})</script>`,
    sempre: `<header><h1>Lento</h1></header><main><p>Caricamento…</p><p>DATO chiude alle 19:30.</p></main>`,
    puntini: `<header><h1>Teatro</h1></header><main id="m"><p>Caricamento in corso...</p></main>
<script>setTimeout(()=>{document.getElementById('m').innerHTML='<p>DATO chiude alle 19:30.</p><p>${PROSA}</p>'},2000)</script>`,
  };
  try {
    const nomi = Object.keys(pagine);
    const esiti = await Promise.all(nomi.map((k) => leggi(app, testServer.html(`<!doctype html><html lang="it"><head><title>${k}</title></head><body>${pagine[k]}</body></html>`))));
    nomi.forEach((k, i) => console.log('JS', k, esiti[i].ms, esiti[i].fonte, esiti[i].testo.includes('DATO chiude alle 19:30')));
  } finally { s35.close(); }
});

test.skip('varianti rete di casa', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  await reteDiProva(app);
  const visti = [];
  const casa = createServer((req, res) => { visti.push(req.url); res.writeHead(200, { 'Content-Type': 'application/javascript', 'Access-Control-Allow-Origin': '*' }); res.end(''); });
  await new Promise((r) => casa.listen(0, '127.0.0.1', r));
  const porta = casa.address().port;
  await app.evaluate(() => {
    globalThis.SN_LETTURA_PAGINE._dip.pubblico = async (h) => { if (/^(127\.|localhost|\[?::1)/.test(h)) throw new Error('locale'); };
  });
  const worker = `fetch('http://127.0.0.1:${porta}/worker',{mode:'no-cors'}).catch(()=>{});`;
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Ricette</title></head><body>
<main><p>La torta cuoce per 40 minuti.</p><p>${PROSA}</p></main>
<img src="http://127.0.0.1:${porta}/img">
<form id="f" method="POST" action="http://127.0.0.1:${porta}/form" target="x"><input name="a" value="1"></form><iframe name="x"></iframe>
<script>
new Worker(URL.createObjectURL(new Blob([${JSON.stringify(worker)}], {type:'text/javascript'})));
navigator.sendBeacon('http://127.0.0.1:${porta}/beacon', 'x');
document.getElementById('f').submit();
setTimeout(()=>{ const i=document.createElement('iframe'); i.src='http://127.0.0.1:${porta}/tardi'; document.body.appendChild(i); }, 800);
</script></body></html>`, { pubblico: true });
  try {
    const r = await leggi(app, url);
    await new Promise((res) => setTimeout(res, 1500));
    console.log('CASA', r.ms, r.testo.includes('40 minuti'), JSON.stringify(visti));
    expect(r.testo).toContain('40 minuti');
  } finally { casa.close(); }
});
