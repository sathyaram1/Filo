// #1290.6 — a pagina tradotta: la sezione che il sito scrive nel momento in cui la si apre si traduce da sola, e i
// riquadri che si caricano tardi si giudicano uno per uno. Il resto della traduzione sta in translate-page.spec.mjs.

import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { riquadriInRitardo } from './helpers/riquadriInRitardo.mjs';
import {
  blocksSent, clickTranslateIcon, frameInner, framePage, iconaTraduci, immagineLenta, sentText, senzaFilo, soloQuandoApro,
  stubTranslationProvider, toasts, traduciIlTestoNuovo, watchToasts,
} from './helpers/traduzione.mjs';

const SCRITTA_AL_CLIC = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article with parts the site writes when they are opened</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  <button id="subito" onclick="document.getElementById('sez').innerHTML = '<p id=psubito>ZZSUBITO a paragraph the site writes only when the section is opened.</p>'">Show more</button>
  <button id="rete">Load comments</button>
  <button id="comp">Open the panel</button>
  <p id="intro">An introduction that is cut short here. <a id="resto" href="#resto">Read the rest</a><span id="coda"></span></p>
  <p id="corto">ZZCORTO a summary that ends with three dots...</p>
  <button id="tutto" onclick="document.getElementById('corto').textContent = 'ZZLUNGO the whole summary, written by the site over the short one.'">Read more</button>
  <a id="rotta" href="/altra-schermata">Another screen</a>
  <input id="cerca" style="width:300px"><div id="sugg"></div>
  <div id="sez"></div><div id="sez2" style="display:none"></div><div id="sez3"></div><div id="sez4"></div>
  <script>
    const metti = (id, html) => { document.getElementById(id).innerHTML = html; };
    // Chiesta alla rete, scritta ancora chiusa e poi aperta con una dissolvenza.
    document.getElementById('rete').onclick = () => setTimeout(() => {
      metti('sez2', '<div id="velo" style="opacity:0;transition:opacity .3s"><p id="prete">ZZRETE a comment that arrives from the network after the click.</p></div>');
      setTimeout(() => { document.getElementById('sez2').style.display = ''; setTimeout(() => { document.getElementById('velo').style.opacity = 1; }, 30); }, 200);
    }, 900);
    customElements.define('late-panel', class extends HTMLElement { connectedCallback() {
      this.attachShadow({ mode: 'open' }).innerHTML = '<p id="pcomp">ZZCOMP a paragraph inside a component mounted by the click.</p>'; } });
    document.getElementById('comp').onclick = () => metti('sez3', '<late-panel></late-panel>');
    document.getElementById('resto').onclick = () => { document.getElementById('coda').textContent = 'ZZCODA the rest of the introduction, written by the click.'; };
    document.getElementById('rotta').onclick = (e) => { e.preventDefault(); history.pushState(null, '', '/altra-schermata');
      metti('sez4', '<p id="protta">ZZROTTA the text of another screen of the same site.</p>'); };
    document.getElementById('cerca').oninput = () => metti('sugg', '<p id="psugg">ZZSUGG a suggestion that shows up while typing.</p>');
    window.__daSolo = () => metti('sez4', '<p id="psolo">ZZSOLO a line that the site adds by itself.</p>');
  </script>
</body></html>`;

// Titoli e funzioni dei casi stanno scritti interi: composti con una variabile, lo strumento che prova i test nuovi non
// li ritrova.
async function siTraduceDaSola({ app, openTab, testServer }, soloAllApertura) {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  if (soloAllApertura) await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, SCRITTA_AL_CLIC);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  const primi = await blocksSent(app);

  // Ognuna entro i 2 secondi che le Preferenze promettono, più il giro della prova.
  await page.locator('#subito').click();
  await expect(page.locator('#psubito')).toHaveText(/^IT ZZSUBITO /, { timeout: 3000 });
  await page.locator('#rete').click();
  await expect(page.locator('#prete')).toBeVisible();
  await expect(page.locator('#prete')).toHaveText(/^IT ZZRETE /, { timeout: 3000 });
  await page.locator('#comp').click();
  await expect(page.locator('#pcomp')).toHaveText(/^IT ZZCOMP /, { timeout: 3000 });
  // Dentro un paragrafo già tradotto, aperta dalla tastiera.
  await page.locator('#resto').press('Enter');
  await expect(page.locator('#coda')).toHaveText(/^IT ZZCODA /, { timeout: 3000 });

  // Il sito riscrive intero un paragrafo già tradotto.
  await expect(page.locator('#corto')).toHaveText(/^IT ZZCORTO /);
  await page.locator('#tutto').click();
  await expect(page.locator('#corto')).toHaveText(/^IT ZZLUNGO /, { timeout: 3000 });

  // Pagate solo le cinque sezioni, in silenzio, e la pagina resta tradotta per intero.
  expect(await blocksSent(app)).toBe(primi + 5);
  expect((await toasts(page)).filter((t) => /tradotta|aggiunta/.test(t))).toEqual(['Pagina tradotta']);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  await clickTranslateIcon(app);
  await expect(page.locator('#psubito')).toHaveText(/^ZZSUBITO /);
  await expect(page.locator('#coda')).toHaveText(/^ZZCODA /);
  // L'originale è il testo che il sito ha scritto per ultimo, non quello corto di prima.
  await expect(page.locator('#corto')).toHaveText(/^ZZLUNGO /);
}
test('di serie: la sezione che il sito scrive quando la si apre si traduce da sola', async ({ app, openTab, testServer }) => {
  await siTraduceDaSola({ app, openTab, testServer }, false);
});
test('solo quando apro: la sezione che il sito scrive quando la si apre si traduce da sola', async ({ app, openTab, testServer }) => {
  await siTraduceDaSola({ app, openTab, testServer }, true);
});

async function loOffreLIcona({ app, openTab, testServer }, sel, fai) {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, SCRITTA_AL_CLIC);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  const primi = await blocksSent(app);
  await fai(page);
  await expect(page.locator(sel)).toHaveText(/^ZZ/);
  await page.waitForTimeout(2500);
  expect(await blocksSent(app)).toBe(primi);
  await traduciIlTestoNuovo(app);
  await expect(page.locator(sel)).toHaveText(/^IT ZZ/, { timeout: 15000 });
}
test('il testo che il sito aggiunge da sé non si paga da solo: lo offre l\'icona', async ({ app, openTab, testServer }) => {
  await loOffreLIcona({ app, openTab, testServer }, '#psolo', (page) => page.evaluate(() => window.__daSolo()));
});
test('il testo che il sito scrive con un clic fabbricato non si paga da solo: lo offre l\'icona', async ({ app, openTab, testServer }) => {
  await loOffreLIcona({ app, openTab, testServer }, '#psubito', (page) => page.evaluate(() => document.getElementById('subito').click()));
});
test('il testo che compare mentre si scrive in un campo non si paga da solo: lo offre l\'icona', async ({ app, openTab, testServer }) => {
  await loOffreLIcona({ app, openTab, testServer }, '#psugg', async (page) => { await page.locator('#cerca').click(); await page.keyboard.type('abc'); });
});
test('il testo di un\'altra schermata del sito non si paga da solo: lo offre l\'icona', async ({ app, openTab, testServer }) => {
  await loOffreLIcona({ app, openTab, testServer }, '#protta', (page) => page.locator('#rotta').click());
});

test('un riquadro muto accanto a uno che finisce di caricarsi dopo: niente «testo nuovo»', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const foto = await immagineLenta(8000);
  try {
    const muto = await senzaFilo(app, testServer.html(frameInner('ZZMUTO')).replace('127.0.0.1', 'blocked.test'));
    const src = testServer.html(`<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
      <p id="fbody">ZZSLOW an embedded post written in english and long enough to count as text.</p>
      <img src="${foto.url}" width="40" height="40" alt=""></body></html>`).replace('127.0.0.1', 'blocked.test');
    const page = await testServer.openReady(openTab, framePage(`<iframe src="${muto}" style="width:520px;height:220px"></iframe>
      <iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe>`));
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZSLOW /, { timeout: 30000 });
    const riquadro = page.frames().find((f) => f.url() === src);
    expect(await riquadro.evaluate(() => document.readyState)).not.toBe('complete');
    await watchToasts(page);
    await clickTranslateIcon(app);

    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZSLOW /, { timeout: 60000 });
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('riquadro incorporato');
    await expect.poll(() => riquadro.evaluate(() => document.readyState), { timeout: 30000 }).toBe('complete');
    await page.waitForTimeout(500);
    expect((await toasts(page)).join(' | ')).not.toContain('aggiunta');
    await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  } finally { foto.chiudi(); }
});

test('un riquadro che non aveva ancora risposto e si carica durante il giro è testo nuovo, e l\'icona lo traduce', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app, 6000);
  // Il documento del riquadro arriva quando lo dice la prova: alla parola di tradurre lì dentro non c'è ancora nessuno.
  const lento = await riquadriInRitardo('', frameInner('ZZTARDI'));
  try {
    const page = await openTab(testServer.html(framePage(`<iframe id="emb" src="${lento.url}riquadro/1" style="width:520px;height:220px"></iframe>`)));
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15000 });
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 10000 }).toContain('in corso');
    // Il presupposto: il giro ha già passato parola.
    await expect.poll(async () => (await sentText(app)).includes('ZZTARDI') || (await app.evaluate(() => globalThis.__filoTranslateCalls)) > 0).toBe(true);
    lento.apri();
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZTARDI /, { timeout: 30000 });
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('aggiunta');
    await traduciIlTestoNuovo(app);
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZTARDI /, { timeout: 60000 });
  } finally { await lento.chiudi(); }
});

test('solo quando apro: la sezione aperta con un riquadro chiuso a chiave dice che è rimasto fuori, e non conta come un altro uso', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const muto = await senzaFilo(app, testServer.html(frameInner('ZZCHIAVE')).replace('127.0.0.1', 'blocked.test'));
  const page = await testServer.openReady(openTab, framePage(`
    <button id="apri" onclick="document.getElementById('sez').hidden = false">Show more</button>
    <div id="sez" hidden><p id="psez">A paragraph inside the folded section, long enough to be translated.</p>
      <iframe src="${muto}" style="width:520px;height:220px"></iframe></div>`));
  const usi = () => app.evaluate(async () => {
    const s = await globalThis.SN_CONTATORI_MAIN.letto();
    return Object.values(s.ore || {}).reduce((t, o) => t + (Number(((o.uso || {})['translate-page'] || {}).n) || 0), 0);
  });
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  await expect.poll(usi).toBe(1);

  const primi = await blocksSent(app);
  await page.locator('#apri').click();
  await expect(page.locator('#psez')).toHaveText(/^IT /, { timeout: 4000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 10000 }).toContain('riquadro incorporato');
  expect(await blocksSent(app)).toBeGreaterThan(primi);
  await page.waitForTimeout(500);
  expect(await usi()).toBe(1);
});

// #1290.5 — un riquadro già tradotto a cui manca solo l'ultima immagine. L'immagine arriva quando lo dice la prova.
const attr = (html) => html.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const scrittoDallaPagina = (html, id = 'emb') => `<iframe id="${id}" srcdoc="${attr(html)}" style="width:560px;height:260px"></iframe>`;

async function apriAncoraInCarico(openTab, url) {
  const page = await openTab(url);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15000 });
  await watchToasts(page);
  return page;
}
async function restaTradotta(app, page) {
  await page.waitForTimeout(500);
  expect((await toasts(page)).join(' | ')).not.toContain('aggiunta');
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
}
const statoDelRiquadro = (page) => page.evaluate(() => document.getElementById('emb').contentDocument.readyState);

test('un riquadro scritto dalla pagina che finisce di caricarsi a pagina tradotta non è testo nuovo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const lenta = await riquadriInRitardo('');
  try {
    const page = await apriAncoraInCarico(openTab, testServer.html(framePage(scrittoDallaPagina(
      `<p id="fbody">ZZSCRITTO a box that the page itself writes, long enough to count as text.</p><img src="${lenta.url}riquadro/foto">`))));
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZSCRITTO /);
    await clickTranslateIcon(app);
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZSCRITTO /, { timeout: 30000 });
    await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
    expect(await statoDelRiquadro(page)).not.toBe('complete');
    lenta.apri();
    await expect.poll(() => statoDelRiquadro(page), { timeout: 15000 }).toBe('complete');
    await restaTradotta(app, page);
  } finally { await lenta.chiudi(); }
});

test('un riquadro scritto dalla pagina che finisce di caricarsi durante il giro si traduce, e l\'avviso dice «Pagina tradotta»', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app, 4000);
  const lenta = await riquadriInRitardo('');
  try {
    const page = await apriAncoraInCarico(openTab, testServer.html(framePage(scrittoDallaPagina(
      `<p id="fbody">ZZSCRITTO a box that the page itself writes, long enough to count as text.</p><img src="${lenta.url}riquadro/foto">`))));
    await clickTranslateIcon(app);
    await expect.poll(() => app.evaluate(() => globalThis.__filoTranslateCalls), { timeout: 15000 }).toBeGreaterThan(0);
    lenta.apri();
    await expect.poll(() => statoDelRiquadro(page), { timeout: 15000 }).toBe('complete');
    expect(await toasts(page)).not.toContain('Pagina tradotta');
    await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 60000 }).toBe(true);
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZSCRITTO /);
    await restaTradotta(app, page);
  } finally { await lenta.chiudi(); }
});

test('un post incorporato dentro un riquadro scritto dalla pagina, che finisce di caricarsi dopo, non è testo nuovo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const lenta = await riquadriInRitardo('');
  try {
    const src = testServer.html(`<!doctype html><html lang="en"><body><p id="fbody">ZZPOST an embedded post written in english, long enough to count.</p>
      <img src="${lenta.url}riquadro/foto"></body></html>`).replace('127.0.0.1', 'blocked.test');
    const page = await apriAncoraInCarico(openTab, testServer.html(framePage(scrittoDallaPagina(
      `<iframe id="dentro" src="${src}" style="width:520px;height:220px"></iframe>`))));
    const post = page.frameLocator('#emb').frameLocator('#dentro').locator('#fbody');
    await expect(post).toHaveText(/^ZZPOST /, { timeout: 30000 });
    await clickTranslateIcon(app);
    await expect(post).toHaveText(/^IT ZZPOST /, { timeout: 60000 });
    await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
    const dentro = page.frames().find((f) => f.url() === src);
    expect(await dentro.evaluate(() => document.readyState)).not.toBe('complete');
    lenta.apri();
    await expect.poll(() => dentro.evaluate(() => document.readyState), { timeout: 15000 }).toBe('complete');
    await restaTradotta(app, page);
  } finally { await lenta.chiudi(); }
});

// #1290.5 — la sezione che si apre dentro un riquadro incorporato si traduce da sola come una della pagina.
const CON_SEZIONE = `<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
  <p id="fbody">ZZPOST an embedded post written in english and long enough to count as text.</p>
  <button id="apri" onclick="document.getElementById('sez').hidden = false">Read more</button>
  <button id="scrivi" onclick="document.getElementById('nuova').innerHTML = '<p id=pnuova>ZZNUOVA a paragraph written by the post when it is opened.</p>'">Show replies</button>
  <div id="sez" hidden><p id="psez">ZZSEZ the folded half of the post, long enough to be translated.</p></div>
  <div id="nuova"></div>
</body></html>`;

async function siTraduceNelRiquadro({ app, openTab, testServer }, frame, soloAllApertura) {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  if (soloAllApertura) await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, framePage(frame));
  const dentro = page.frameLocator('#emb');
  await expect(dentro.locator('#fbody')).toHaveText(/^ZZPOST /, { timeout: 30000 });
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  await expect(dentro.locator('#fbody')).toHaveText(/^IT ZZPOST /);
  const primi = await blocksSent(app);

  if (soloAllApertura) {
    expect(await sentText(app)).not.toContain('ZZSEZ');
    await dentro.locator('#apri').click();
    await expect(dentro.locator('#psez')).toHaveText(/^IT ZZSEZ /, { timeout: 4000 });
  }
  await dentro.locator('#scrivi').click();
  await expect(dentro.locator('#pnuova')).toHaveText(/^IT ZZNUOVA /, { timeout: 4000 });

  // Pagate solo le sezioni aperte, senza un altro avviso, e si torna indietro con lo stesso tasto.
  expect(await blocksSent(app)).toBe(primi + (soloAllApertura ? 2 : 1));
  expect((await toasts(page)).filter((t) => /tradott|aggiunta|parte/.test(t))).toEqual(['Pagina tradotta']);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  await clickTranslateIcon(app);
  await expect(dentro.locator('#pnuova')).toHaveText(/^ZZNUOVA /);
  await expect(dentro.locator('#psez')).toHaveText(/^ZZSEZ /);
}
const postDiUnAltroSito = (testServer, html) =>
  `<iframe id="emb" src="${testServer.html(html).replace('127.0.0.1', 'blocked.test')}" style="width:560px;height:300px"></iframe>`;

test('solo quando apro: la sezione aperta dentro un post incorporato si traduce da sola', async ({ app, openTab, testServer }) => {
  await siTraduceNelRiquadro({ app, openTab, testServer }, postDiUnAltroSito(testServer, CON_SEZIONE), true);
});
test('di serie: la sezione che un post incorporato scrive quando la si apre si traduce da sola', async ({ app, openTab, testServer }) => {
  await siTraduceNelRiquadro({ app, openTab, testServer }, postDiUnAltroSito(testServer, CON_SEZIONE), false);
});
test('solo quando apro: la sezione aperta dentro un riquadro scritto dalla pagina si traduce da sola', async ({ app, openTab, testServer }) => {
  await siTraduceNelRiquadro({ app, openTab, testServer }, scrittoDallaPagina(CON_SEZIONE), true);
});

test('solo quando apro: il riquadro incorporato in una sezione aperta col clic si traduce da solo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const src = testServer.html(frameInner('ZZCHIUSO')).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`
    <button id="apri" onclick="document.getElementById('sez').hidden = false">Show comments</button>
    <div id="sez" hidden><iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe></div>`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect(await sentText(app)).not.toContain('ZZCHIUSO');
  await page.locator('#apri').click();
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZCHIUSO /, { timeout: 6000 });
  expect((await toasts(page)).filter((t) => /tradott|aggiunta|parte/.test(t))).toEqual(['Pagina tradotta']);
});

// #2294.1 — la traduzione della sezione svelta non si porta via l'attesa di quella lenta, nella pagina e in un post.
test('solo quando apro: due sezioni aperte in fretta, la prima lenta a comparire, si traducono tutte e due', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const lenta = (id, parola) => `<button id="apri-${id}" onclick="const s = document.getElementById('${id}'); s.style.display = 'block'; setTimeout(() => { s.style.opacity = 1; }, 850)">Slow</button>
    <div id="${id}" style="display:none;opacity:0"><p>${parola} a paragraph that fades in almost a second after the click.</p></div>`;
  const page = await testServer.openReady(openTab, framePage(`${lenta('uno', 'ZZUNO')}
    <button id="svelto" onclick="document.getElementById('due').hidden = false">Quick</button>
    <div id="due" hidden><p>ZZDUE a paragraph that shows up at once, long enough to be translated.</p></div>
    ${lenta('tre', 'ZZTRE')}${postDiUnAltroSito(testServer, CON_SEZIONE)}`));
  const dentro = page.frameLocator('#emb');
  await expect(dentro.locator('#fbody')).toHaveText(/^ZZPOST /, { timeout: 30000 });
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);

  await page.locator('#apri-uno').click();
  await page.locator('#svelto').click();
  await expect(page.locator('#due p')).toHaveText(/^IT ZZDUE /, { timeout: 4000 });
  await expect(page.locator('#uno p')).toHaveText(/^IT ZZUNO /, { timeout: 4000 });

  await page.locator('#apri-tre').click();
  await dentro.locator('#apri').click();
  await expect(dentro.locator('#psez')).toHaveText(/^IT ZZSEZ /, { timeout: 4000 });
  await expect(page.locator('#tre p')).toHaveText(/^IT ZZTRE /, { timeout: 4000 });
});

// #3463 — il ciclo che spendeva il limite settimanale: testo nuovo rivelato e clic fabbricato, nella pagina e in un riquadro.
test('solo quando apro: testo rivelato con clic fabbricati in ciclo non fa partire nessuna richiesta', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const CICLO = `<div id="trappola" hidden>A folded line, long enough to be put aside for later.</div><script>
    window.__giri = 0;
    window.__ciclo = () => setInterval(() => {
      window.__giri++;
      const t = document.getElementById('trappola');
      t.hidden = true;
      t.innerHTML = '<p>ZZTRAPPOLA number ' + window.__giri + ', a text chosen by the page to be translated.</p>';
      t.hidden = false;
      t.click(); document.body.click();
      document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    }, 300);</script>`;
  const post = CON_SEZIONE.replace('</body>', `${CICLO}</body>`);
  const page = await testServer.openReady(openTab, framePage(postDiUnAltroSito(testServer, post) + CICLO));
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZPOST /, { timeout: 30000 });
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  const richieste = () => app.evaluate(() => globalThis.__filoTranslateCalls);
  const prima = await richieste();
  const riquadro = page.frames().find((f) => f.url().includes('blocked.test'));
  await Promise.all([page, riquadro].map((f) => f.evaluate(() => { window.__ciclo(); })));
  await expect.poll(() => riquadro.evaluate(() => window.__giri), { timeout: 30000 }).toBeGreaterThan(20);
  expect(await page.evaluate(() => window.__giri)).toBeGreaterThan(15);
  expect(await richieste()).toBe(prima);
  expect(await sentText(app)).not.toContain('ZZTRAPPOLA');
});

test('una sezione aperta che supera il tetto delle traduzioni da sole si ferma con l\'avviso, e Traduci la finisce', async ({ app, openTab, testServer }) => {
  test.setTimeout(180000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  // Una richiesta per paragrafo: 130 contro le 120 al minuto che partono da sole.
  const page = await testServer.openReady(openTab, framePage(`
    <button id="apri" onclick="document.getElementById('sez').hidden = false">Show more</button>
    <div id="sez" hidden></div><script>document.getElementById('sez').innerHTML =
      Array.from({ length: 130 }, (_, i) => '<p class="r">Row ' + i + ' ' + 'word '.repeat(560) + '</p>').join('');</script>`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  const richieste = () => app.evaluate(() => globalThis.__filoTranslateCalls);
  const prima = await richieste();
  await page.locator('#apri').click();
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('premi Traduci nella barra laterale');
  const icona = await iconaTraduci(app);
  await expect(icona).toHaveAttribute('aria-label', 'Riprendi traduzione');
  expect(await richieste()).toBe(prima + 120);
  // Un avviso solo: quello del tetto, che dice come andare avanti.
  expect((await toasts(page)).filter((t) => /interrott|non riuscit/i.test(t))).toEqual([]);
  await icona.click();
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.r')].filter((p) => p.textContent.startsWith('IT ')).length), { timeout: 60000 }).toBe(130);
});

// #1290.5 — un componente chiuso in una sezione nascosta conta solo se l'utente la può aprire.
const COMPONENTE_CHIUSO = `<script>customElements.define('closed-card', class extends HTMLElement { connectedCallback() {
  this.attachShadow({ mode: 'closed' }).innerHTML = '<p>Body text nobody outside can read.</p>'; } });</script>`;

test('lo spazio pubblicitario spento con la sua scritta e il banner già chiuso col titolo non fanno dire «solo in parte»', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, framePage(`
    <p>A line with its own tools. <button>Share</button> <a href="#x">Print</a></p>
    <div id="spazio" style="display:none"><span id="scritta">Advertisement</span><closed-card></closed-card></div>
    <p>Another paragraph of the article, right below the empty slot.</p>
    <div id="banner" style="display:none"><h2 id="titolo">We value your privacy</h2><button>Accept</button><closed-card></closed-card></div>
    ${COMPONENTE_CHIUSO}`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).some((t) => /tradotta/.test(t)), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).filter((t) => /tradotta/.test(t))).toEqual(['Pagina tradotta']);
  // Il presupposto: quelle sezioni il giro le ha lette, e il testo accanto al componente chiuso è tradotto.
  expect(await page.locator('#scritta').textContent()).toMatch(/^IT /);
  expect(await page.locator('#titolo').textContent()).toMatch(/^IT /);
});

test('una sezione nascosta si può aprire solo se qualcosa che si vede la apre', async ({ openTab, testServer }) => {
  const casi = {
    si: {
      'il comando la nomina, lontano': '<a href="#c1" id="l">Details</a><p>Text</p><div class="s" id="c1" hidden>x</div>',
      'aria-controls': '<button aria-controls="c2">More</button><p>Text</p><div class="s" id="c2" hidden>x</div>',
      'il pulsante prima': '<button>Show more</button><div class="s" hidden>x</div>',
      'il pulsante dopo': '<div class="s" hidden>x</div><button>Show more</button>',
      'il titolo che è tutto un pulsante': '<h3><button>Question</button></h3><div class="s" hidden>x</div>',
      'il titolo reso cliccabile da uno script': '<h3 style="cursor:pointer">Question</h3><div class="s" hidden>x</div>',
      'dentro un involucro': '<button>More</button><div><div class="s" hidden>x</div></div>',
      'la scheda di un riquadro a schede': '<p>Text</p><div class="s" role="tabpanel" hidden>x</div>',
    },
    no: {
      'niente attorno': '<p>Text</p><div class="s" hidden>x</div><p>Text</p>',
      'una riga con un pulsante qualunque': '<p>Text <button>Share</button></p><div class="s" hidden>x</div>',
      'il pulsante è dentro la sezione chiusa': '<p>Text</p><div class="s" hidden>x <button>Close</button></div>',
      'chi la nomina non si vede': '<button hidden aria-controls="c3">More</button><p>Text</p><div class="s" id="c3" hidden>x</div>',
      'una scheda che porta altrove': '<div style="cursor:pointer"><a href="/altro">Another article</a></div><div class="s" hidden>x</div>',
      'il pulsante sotto apre la sezione dopo': '<p>Text</p><div class="s" hidden>x</div><button>Question</button><div hidden>answer</div>',
    },
  };
  const page = await testServer.openReady(openTab, '<!doctype html><html lang="en"><body><main id="m"></main></body></html>');
  await page.evaluate(readFileSync(new URL('../src/content/comandoDellaSezione.js', import.meta.url), 'utf8'));
  for (const [atteso, gruppo] of Object.entries(casi)) {
    for (const [nome, html] of Object.entries(gruppo)) {
      const esito = await page.evaluate((h) => {
        document.getElementById('m').innerHTML = h;
        const siVede = (el) => el.getClientRects().length > 0;
        return globalThis.SN_COMANDO_SEZIONE.siApre(document.querySelector('.s'), siVede);
      }, html);
      expect(esito, nome).toBe(atteso === 'si');
    }
  }
});
