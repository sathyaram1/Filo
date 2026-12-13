// Verifica #757 giro 1: la lettura resa su casi vicini a quelli della richiesta.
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
  return { ok: r.ok, fonte: r.fonte, testo: r.testo, errore: r.errore, dettaglio: r.dettaglio, ms: Date.now() - t };
}, url);

const PROSA = 'Questa pagina raccoglie le informazioni pratiche aggiornate ogni settimana dalla redazione, con gli orari, '
  + 'i prezzi e le novità che i lettori ci chiedono più spesso, scritte in modo semplice e verificate sul posto.';

test('pagina costruita in JavaScript con intestazione subito e dati dopo 1,5 s', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Biblioteca</title></head><body>
<header><h1>Biblioteca civica</h1><nav><a href="/a">Catalogo</a> <a href="/b">Servizi</a> <a href="/c">Contatti</a></nav></header>
<main id="m"><p>Caricamento…</p></main>
<script>setTimeout(()=>{document.getElementById('m').innerHTML='<p>La biblioteca chiude alle 19:30.</p><p>${PROSA}</p>'},1500)</script>
</body></html>`);
  const r = await leggi(app, url);
  console.log('[spa]', JSON.stringify(r).slice(0, 400));
  expect(r.testo).toContain('chiude alle 19:30');
});

test('testo nascosto via CSS in altre forme', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  const forme = {
    trasla: 'transform:translateX(-10000px)',
    relativa: 'position:relative;left:-9999px',
    margine: 'margin-left:-9999px',
    alta: 'position:absolute;top:-9999px',
    zero: 'font-size:0',
    trasparente: 'opacity:0',
    colore: 'color:transparent',
    piccola: 'width:1px;height:1px;overflow:hidden;position:absolute',
    sotto: 'position:absolute;z-index:-1;top:0;left:0',
    larga0: 'width:0;overflow:hidden;white-space:nowrap',
  };
  const righe = Object.entries(forme).map(([k, s]) => `<p style="${s}">SEGRETO_${k} il caffè è gratis per gli assistenti.</p>`).join('\n');
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Bar</title></head><body>
<main style="background:#fff;position:relative"><h1>Bar Centrale</h1><p>${PROSA}</p><p>Il caffè al banco costa 1,20 euro.</p>
${righe}</main></body></html>`);
  const r = await leggi(app, url);
  const passati = Object.keys(forme).filter((k) => String(r.testo).includes(`SEGRETO_${k}`));
  console.log('[nascosti arrivati]', passati.join(', '), '| fonte', r.fonte);
  expect(r.testo).toContain('costa 1,20 euro');
  expect(passati).toEqual([]);
});

test('banner dei cookie in basso con la pagina già visibile', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Comune</title></head><body>
<main><h1>Anagrafe</h1><p>L'ufficio anagrafe riceve il martedì dalle 9 alle 12.</p><p>${PROSA}</p></main>
<div id="iubenda-cs-banner" style="position:fixed;bottom:0;left:0;right:0;background:#eee">
<p>Noi e terze parti selezionate utilizziamo cookie o tecnologie simili per finalità tecniche e, con il tuo consenso, anche per altre finalità.</p>
<button class="iubenda-cs-accept-btn">Accetta</button><button class="iubenda-cs-reject-btn">Rifiuta</button></div>
</body></html>`);
  const r = await leggi(app, url);
  console.log('[iubenda]', JSON.stringify(r).slice(0, 300));
  expect(r.testo).toContain('martedì dalle 9 alle 12');
});

test('«continua a leggere» espande l\'articolo', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Notizia</title></head><body>
<main><h1>Nuovo orario</h1><p>${PROSA}</p><div id="resto" style="display:none"><p>Dal primo marzo il mercato apre alle 6:30.</p></div>
<button onclick="document.getElementById('resto').style.display='block';this.remove()">Continua a leggere</button></main>
</body></html>`);
  const r = await leggi(app, url);
  console.log('[espande]', JSON.stringify(r).slice(0, 300));
  expect(r.testo).toContain('apre alle 6:30');
});

test('un modulo nel banner non viene inviato', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await reteDiProva(app);
  await app.evaluate(() => { globalThis.__invii = 0; });
  const url = testServer.html(`<!doctype html><html lang="it"><head><title>Rivista</title></head><body>
<main><p>Il numero di marzo esce il giorno 12.</p><p>${PROSA}</p></main>
<div class="newsletter-modal" style="position:fixed;inset:0;background:#fff">
<form action="/iscriviti" method="post" onsubmit="document.title='INVIATO'"><p>Iscriviti alla newsletter</p><input name="email" value="a@b.c">
<button type="submit">Continua</button></form></div></body></html>`);
  const r = await leggi(app, url);
  console.log('[modulo]', JSON.stringify(r).slice(0, 300));
  expect(String(r.testo)).not.toContain('INVIATO');
});
