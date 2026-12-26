// #3063 — il confine fra siti nella raccolta dei commenti: un riquadro non legge la pagina che lo ospita, e coi «miei
// accessi» una pagina non fa leggere a Filo un altro sito coi login dell'utente. I siti sono finti, coi loro nomi e cookie.

import { createServer } from 'node:http';
import { test as base, expect } from './fixtures/electron.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';

base.use({ hostInPiu: ['banca.test', 'ostile.test'] });

const doc = (corpo) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prova</title></head><body>${corpo}</body></html>`;
const ARTICOLO = '<p>testo dell\'articolo lungo.</p>'.repeat(30);
const PRIVATO = 'Posta di Anna: il codice della banca è 4711, non dirlo a nessuno';

const test = base.extend({
  siti: async ({}, use) => {
    const visite = [];
    const ostile = {};
    const srv = createServer((req, res) => {
      const [nome, porta] = String(req.headers.host).split(':');
      const via = req.url.split('?')[0];
      const cookie = req.headers.cookie || '';
      visite.push({ nome, via, cookie });
      const pagina = (corpo, headers = {}) => { res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); res.end(doc(corpo)); };
      if (via === '/rimando') { res.writeHead(302, { Location: `http://banca.test:${porta}/posta` }); return res.end(); }
      if (nome === 'banca.test') {
        if (via === '/entra') return pagina('<p>Sei entrato</p>', { 'Set-Cookie': 'dentro=1; SameSite=Strict; Path=/; Max-Age=3600' });
        return pagina(cookie.includes('dentro=1') ? `<p>${PRIVATO}</p>` : '<p>Entra con la tua email per leggere la posta</p>', { 'X-Frame-Options': 'DENY' });
      }
      if (via === '/entra') return pagina('<p>Ciao</p>', { 'Set-Cookie': 'lettore=1; SameSite=Strict; Path=/; Max-Age=3600' });
      if (ostile[via]) return pagina(ostile[via](porta));
      res.writeHead(404);
      return res.end();
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const porta = srv.address().port;
    await use({ visite, ostile, banca: `http://banca.test:${porta}`, blog: `http://ostile.test:${porta}` });
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  },
});

// La domanda che fa il pannello dell'Aiuto, dal mondo di Filo della pagina o di un suo riquadro.
const chiedi = (app, page, frame = null) => nelMondoDiFilo(app, page, () => globalThis.chrome.runtime.sendMessage({ type: 'aiuto_commenti', turno: `t${Date.now()}`, domanda: 'cosa dicono?' }), null, frame);
const retePermessa = (app) => app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {}; });

test('un riquadro di un altro sito non legge la pagina che lo ospita; la pagina sì', async ({ app, openTab, siti }) => {
  test.setTimeout(90_000);
  await retePermessa(app);
  siti.ostile['/annuncio'] = () => '<p style="height:200px">Un annuncio qualunque</p>';
  siti.ostile['/conto'] = (porta) => `<h1>Il conto</h1><p>Saldo riservato 4711, messaggio privato di Anna</p>
    <iframe src="http://banca.test:${porta}/entra" style="width:500px;height:300px"></iframe><iframe src="/annuncio" style="width:500px;height:300px"></iframe>`;
  // La banca qui fa da riquadro: conta che sia un altro sito.
  const page = await openTab(`${siti.blog}/conto`);
  await expect.poll(() => page.frames().filter((f) => /annuncio|entra/.test(f.url())).length).toBe(2);
  for (const nome of ['/entra', '/annuncio']) {
    const r = await chiedi(app, page, page.frames().find((f) => f.url().endsWith(nome)));
    expect(r.error, nome).toBe('forbidden');
    expect(JSON.stringify(r)).not.toContain('4711');
  }
  const sua = await chiedi(app, page);
  expect(sua.ok, sua.dettaglio).toBe(true);
  expect(sua.commenti.testo).toContain('Saldo riservato 4711');
});

test('coi miei accessi una pagina non fa leggere un altro sito coi login dell\'utente, e tiene i suoi', async ({ app, openTab, siti }) => {
  test.setTimeout(150_000);
  await retePermessa(app);
  await openTab(`${siti.banca}/entra`);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ letturaPagineAccessi: 'con' }));
  await openTab(`${siti.blog}/entra`);
  const sezione = (dentro) => `${ARTICOLO}<section class="comments">${dentro}</section>`;
  const riquadro = (u) => `<iframe src="${u}" style="width:600px;height:600px"></iframe>`;
  siti.ostile['/riquadro'] = (porta) => sezione(riquadro(`http://banca.test:${porta}/posta`));
  siti.ostile['/riquadro-che-rimanda'] = () => sezione(riquadro('/rimando'));
  siti.ostile['/pagina-che-rimanda'] = () => sezione('<ol class="comment-list"><li class="comment"><p>parere uno</p></li></ol><nav class="comment-navigation"><a href="/rimando">Commenti meno recenti</a></nav>');
  // Una pagina che la scheda ha aperto e che alla copia risponde con un salto altrove.
  siti.ostile['/salto'] = () => `${ARTICOLO}<script>if (navigator.webdriver !== undefined && !sessionStorage.gia) { sessionStorage.gia = 1; } else { location.replace('/rimando'); }</script>`;

  // Il controllo: la banca, letta per sé con quella scelta, la posta la mostra.
  const diretta = await app.evaluate(async (_e, u) => (await globalThis.SN_LETTURA_PAGINE.leggiPagina(u)).testo, `${siti.banca}/posta?diretta`);
  expect(diretta, 'gli accessi nella copia ci sono davvero').toContain('4711');

  for (const via of ['/riquadro', '/riquadro-che-rimanda', '/pagina-che-rimanda']) {
    const page = await openTab(`${siti.blog}${via}`);
    siti.visite.length = 0;
    const r = await chiedi(app, page);
    expect(r.ok, `${via}: ${r.dettaglio}`).toBe(true);
    expect(JSON.stringify(r), via).not.toContain('4711');
    expect(r.nota, via).toContain('che sta su un altro sito è stata letta senza gli accessi dell\'utente');
    const alBlog = siti.visite.filter((v) => v.nome === 'ostile.test' && v.via === via);
    expect(alBlog.some((v) => v.cookie.includes('lettore=1')), `${via}: la pagina coi suoi accessi`).toBe(true);
    const allaBanca = siti.visite.filter((v) => v.nome === 'banca.test' && v.via === '/posta');
    expect(allaBanca.some((v) => !v.cookie), `${via}: l'altro sito si legge, senza accessi`).toBe(true);
  }
});
