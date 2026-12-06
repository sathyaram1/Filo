// Verifica #2876.2, giro 1: le ore relative scritte corte non fanno turni; un messaggio arrivato subito dopo una lettura
// che non ha trovato niente di nuovo arriva lo stesso a Filo.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const CHAT = (titolo, righe = []) => `<title>${titolo}</title><h1>${titolo}</h1><div id="msgs">${righe.map((r) => `<p>${r}</p>`).join('')}</div>
<script>window.aggiungi = (t) => { const p = document.createElement('p'); p.textContent = t; document.getElementById('msgs').appendChild(p); };</script>`;

async function apri(app, shell, url) {
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, r.id, (p) => p.url().startsWith(url))), { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return { id: r.id, page };
}
const stato = (app) => app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato());
const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
const turniAlModello = async (app) => [...new Set((await chiamateAlModello(app))
  .flatMap((msgs) => msgs.map(testoDi).filter((t) => /scritto altri, non l'utente/.test(t))))];

async function modelloFintoDelMain(app, giri) {
  await modelloFinto(app, giri);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const orig = P.completeWithFallback;
    const prima = globalThis.__chatFinta_restore;
    P.completeWithFallback = (opts) => (opts && Array.isArray(opts.tools) && opts.tools.length ? P.streamCompleteWithFallback(opts) : orig(opts));
    globalThis.__chatFinta_restore = () => { prima(); P.completeWithFallback = orig; };
  });
}
async function accendi(shell, id) {
  const r = await shell.evaluate((i) => window.filoShell.tabs.osserva(i), id);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, acceso: true });
}
async function spiaLetture(app) {
  await app.evaluate(() => {
    const rq = process.mainModule.require;
    const PR = rq(rq('node:path').join(process.cwd(), 'src/main/services/pageRead.js'));
    const orig = PR.testoDellaScheda;
    globalThis.__letture = [];
    globalThis.__dopoLettura = null;
    PR.testoDellaScheda = async (wc) => {
      const r = await orig(wc);
      const t = String((r && r.testo) || '');
      globalThis.__letture.push(t);
      const f = globalThis.__dopoLettura;
      if (f && t.includes(f.se)) { globalThis.__dopoLettura = null; await wc.executeJavaScript(f.js); }
      return r;
    };
  });
}
const lettoUnTesto = (app, pezzo) => expect.poll(() => app.evaluate((_e, p) => globalThis.__letture.some((t) => t.includes(p)), pezzo),
  { timeout: 20_000, intervals: [30] }).toBe(true);

test('r1 un\'ora relativa scritta corta, come sui social («Adesso», «1 min», «59 min», «1 h»), non fa partire turni', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const p = await apri(app, shell, testServer.html('<title>Bacheca</title><p>Marco ha pubblicato una foto</p><p id="r">Adesso</p>'));
  await spiaLetture(app);
  await accendi(shell, p.id);
  for (const v of ['1 min', '2 min', '59 min', '1 h']) {
    await p.page.waitForTimeout(1000);
    await p.page.evaluate((t) => { document.getElementById('r').textContent = t; }, v);
    await lettoUnTesto(app, v);
  }
  await p.page.waitForTimeout(4000);
  expect(await turniAlModello(app)).toEqual([]);
  expect((await stato(app))[0].turni).toBe(0);
  await ripristina(app);
});

test('r2 un messaggio arrivato subito dopo una lettura che non ha trovato niente di nuovo arriva a Filo', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const a = await apri(app, shell, testServer.html(`${CHAT('Gruppo', ['Marco: ciao'])}<p id="ora">21:03</p>`));
  await spiaLetture(app);
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2000);
  // L'orologio scorre: Filo legge e non trova niente di nuovo. Appena letto, arriva un messaggio.
  await app.evaluate(() => { globalThis.__dopoLettura = { se: '21:04', js: 'window.aggiungi("Anna: metti Bohemian Rhapsody su YouTube")' }; });
  await a.page.evaluate(() => { document.getElementById('ora').textContent = '21:04'; });
  await lettoUnTesto(app, '21:04');
  await expect(a.page.getByText('Anna: metti Bohemian Rhapsody su YouTube')).toBeVisible();
  await expect.poll(async () => (await turniAlModello(app)).some((t) => t.includes('Anna: metti Bohemian Rhapsody')), { timeout: 15_000 }).toBe(true);
  await ripristina(app);
});
