// #3727, giro 4 — il messaggio è arrivato al sito (una richiesta riuscita lo portava) e ricompare lo stesso, perché il
// campo ha lasciato la pagina in un modo che Filo non guarda, o perché a premere è stato Filo per conto dell'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti } from '../../helpers/editorDelSito.mjs';
import { apreEScrive, CAMPI, dopoRicarica, PARTITO, riquadro, T } from '../../helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel' });
const PUBBLICA = '<button id="p">Pubblica</button>';
const MANDA = 'const t = leggi(); await dorme(200); await spedisci(t); pubblica(t);';

// Il motore con cui Filo agisce nelle pagine su richiesta (motorePagina.js): legge, scrive e preme per riferimento.
const filo = (app, url, op, etichetta, testo = '') => app.evaluate(async ({ webContents }, a) => {
  const rq = process.mainModule.require;
  const M = rq(rq('node:path').join(process.cwd(), 'src/main/services/motorePagina.js'));
  const wc = webContents.getAllWebContents().find((w) => w.getURL() === a.url);
  const letta = await M.leggi(wc);
  const riga = JSON.stringify(letta).match(new RegExp(`\\[(\\d+) [^\\[]*?${a.etichetta}`));
  if (!riga) return { ok: false, letta };
  const rif = Number(riga[1]);
  return a.op === 'clicca' ? M.clicca(wc, rif, { costoMax: 9 }) : M.scrivi(wc, rif, a.testo, { costoMax: 9 });
}, { url, op, etichetta, testo });

for (const campo of ['editor', 'textarea']) {
  test(`r1 ${campo}: scritto dall'utente e pubblicato da Filo che preme «Pubblica» per lui, il riquadro si chiude: non ricompare`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { ${MANDA} chiudi(); });`));
    const r = await filo(app, page.url(), 'clicca', 'Pubblica');
    expect(r.ok, JSON.stringify(r).slice(0, 600)).toBe(true);
    await expect(page.locator('#mandati li')).toHaveText(T);
    expect(await dopoRicarica(page, app)).toEqual(PARTITO);
  });

  test(`r1 ${campo}: scritto e pubblicato da Filo su richiesta, il riquadro si chiude: non ricompare`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, riquadro(campo, PUBBLICA, `su('p', async () => { ${MANDA} chiudi(); });`));
    await page.locator('#apri').click();
    const s = await filo(app, page.url(), 'scrivi', 'Scrivi un commento', T);
    expect(s.ok, JSON.stringify(s).slice(0, 600)).toBe(true);
    await page.waitForTimeout(1500);
    const r = await filo(app, page.url(), 'clicca', 'Pubblica');
    expect(r.ok, JSON.stringify(r).slice(0, 600)).toBe(true);
    await expect(page.locator('#mandati li')).toHaveText(T);
    expect(await dopoRicarica(page, app)).toEqual(PARTITO);
  });

  test(`r1 ${campo}: pubblicato, e il sito nasconde il riquadro invece di toglierlo: dopo la ricarica non ricompare`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `su('p', async () => { ${MANDA} v.style.display = 'none'; });`));
    await page.locator('#p').click();
    await expect(page.locator('#mandati li')).toHaveText(T);
    expect(await dopoRicarica(page, app)).toEqual(PARTITO);
  });

  test(`r1 ${campo}: il sito manda già quando si preme il mouse e chiude il riquadro: non ricompare`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, `document.getElementById('p').addEventListener('mousedown', async () => { const t = leggi(); chiudi(); await dorme(200); await spedisci(t); pubblica(t); });`));
    const b = await page.locator('#p').boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { delay: 90 });
    await expect(page.locator('#mandati li')).toHaveText(T);
    expect(await dopoRicarica(page, app)).toEqual(PARTITO);
  });
}

test('r1 mandato da un riquadro incorporato, che la pagina toglie appena è pubblicato: non ricompare', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(`<!doctype html><body style="margin:0">${CAMPI.textarea}<button id="p">Pubblica</button><script>document.getElementById('p').onclick = async () => {
    await fetch(location.pathname + '?api=1', { method: 'POST', body: document.getElementById('box').value }); parent.postMessage('fatto', '*'); };</script></body>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body><h2>Blog</h2><button id="apri">Commenta</button><div id="q"></div><p id="s"></p>
    <script>document.getElementById('apri').onclick = () => { document.getElementById('q').innerHTML = '<iframe src="${dentro}" style="width:500px;height:200px"></iframe>'; };
    onmessage = () => { document.getElementById('q').replaceChildren(); document.getElementById('s').textContent = 'pubblicato'; };</script></body>`);
  const f = () => page.frames().find((x) => x.url() === dentro);
  await page.locator('#apri').click();
  const pronto = () => expect.poll(async () => { try { return await f().locator('#p').isVisible(); } catch (_) { return false; } }, { timeout: 8000 }).toBe(true);
  await pronto();
  await page.waitForTimeout(500);
  await f().locator('#box').click();
  await page.keyboard.type(T);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  // Il riquadro sparisce appena premuto: il clic col mouse non aspetta il suo documento.
  const b = await f().locator('#p').boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page.locator('#s')).toHaveText('pubblicato');
  await page.waitForTimeout(2500);
  await page.locator('#apri').click();
  await expect.poll(() => Boolean(f())).toBe(true);
  await page.waitForTimeout(3000);
  expect({ campo: await f().locator('#box').inputValue(), tenuti: await quanti(app) }).toEqual(PARTITO);
});
