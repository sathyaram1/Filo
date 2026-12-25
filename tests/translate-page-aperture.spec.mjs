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
