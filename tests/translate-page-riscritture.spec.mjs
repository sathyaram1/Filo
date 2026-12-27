// #1290.7 — a pagina tradotta: il testo che il sito cambia sul posto o scrive alla pressione, quello scritto dentro un
// riquadro di un altro sito, e le schermate che cambiano solo dopo «?» o «#». Il resto: translate-page-aperture.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import {
  blocksSent, clickTranslateIcon, framePage, iconaTraduci, sentText, soloQuandoApro, stubTranslationProvider, toasts,
  traduciIlTestoNuovo, watchToasts,
} from './helpers/traduzione.mjs';

const pagina = (corpo, script = '') => `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A page whose own scripts rewrite the text that is already there</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  ${corpo}
  <script>${script}</script>
</body></html>`;

async function tradotta({ app, openTab, testServer }, html, { solo = false, ritardo = 0 } = {}) {
  await stubTranslationProvider(app, ritardo);
  if (solo) await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, html);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  return page;
}

// Come fanno i siti moderni: il testo è un nodo tenuto da parte, e «Leggi tutto» gli cambia la scritta.
const RECENSIONI = pagina(`
  <p id="fuori">ZZCORTO a review cut short with three dots...</p><button id="bfuori">Read more</button>
  <p id="visto">ZZVISTO another review cut short...</p><button id="bvisto">Read more</button>
  <p id="dentro">ZZDENTRO a review with <b id="grassetto">its button inside</b> cut short... <button id="bdentro">Read more</button></p>
  <p id="ora">ZZORA updated one minute ago by the site itself.</p>`, `
  const testo = (id) => document.getElementById(id).firstChild;
  const fuori = testo('fuori'), dentro = testo('dentro'), ora = testo('ora');
  document.getElementById('bfuori').onclick = () => { fuori.nodeValue = 'ZZLUNGO the whole review, written over the short one.'; };
  document.getElementById('bvisto').onclick = () => { testo('visto').nodeValue = 'ZZINTERO the whole review, written on what is on the screen.'; };
  document.getElementById('bdentro').onclick = () => { dentro.nodeValue = 'ZZTUTTO the whole review with '; };
  window.__ora = () => { ora.nodeValue = 'ZZDOPO updated two minutes ago by the site itself.'; };`);

test('un «Leggi tutto» che allunga il testo sul posto si traduce da solo, col bottone fuori o dentro il paragrafo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await tradotta({ app, openTab, testServer }, RECENSIONI);
  await expect(page.locator('#fuori')).toHaveText(/^IT ZZCORTO /);
  await expect(page.locator('#dentro')).toHaveText(/^IT ZZDENTRO /);
  const primi = await blocksSent(app);

  await page.locator('#bfuori').click();
  await expect(page.locator('#fuori')).toHaveText(/^IT ZZLUNGO /, { timeout: 3000 });
  await page.locator('#bvisto').click();
  await expect(page.locator('#visto')).toHaveText(/^IT ZZINTERO /, { timeout: 3000 });
  await page.locator('#bdentro').click();
  await expect(page.locator('#dentro')).toHaveText(/^IT ZZTUTTO /, { timeout: 3000 });
  // Quel che stava nel paragrafo resta suo: il grassetto e il bottone, ancora vivo.
  await expect(page.locator('#dentro #grassetto')).toHaveText(/its button inside/);
  await expect(page.locator('#dentro #bdentro')).toHaveCount(1);
  // Pagati solo i tre testi allungati.
  expect(await blocksSent(app)).toBe(primi + 3);

  // «Mostra originale» torna al testo intero, non a quello accorciato.
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  await clickTranslateIcon(app);
  await expect(page.locator('#fuori')).toHaveText(/^ZZLUNGO /);
  await expect(page.locator('#visto')).toHaveText(/^ZZINTERO /);
  await expect(page.locator('#dentro')).toHaveText(/^ZZTUTTO the whole review with its button inside/);
  await expect(page.locator('#p1')).toHaveText(/^First paragraph/);
});

test('il testo che il sito aggiorna da sé sul posto non si paga da solo: resta tradotto e lo offre l\'icona', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await tradotta({ app, openTab, testServer }, RECENSIONI);
  const primi = await blocksSent(app);
  await page.evaluate(() => window.__ora());
  await page.waitForTimeout(2500);
  expect(await blocksSent(app)).toBe(primi);
  await expect(page.locator('#ora')).toHaveText(/^IT ZZORA /);
  await traduciIlTestoNuovo(app);
  await expect(page.locator('#ora')).toHaveText(/^IT ZZDOPO /, { timeout: 15000 });
  expect(await blocksSent(app)).toBe(primi + 1);
});

test('un testo riscritto dal sito mentre la traduzione è in viaggio si traduce com\'è adesso', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app, 2500);
  const page = await testServer.openReady(openTab, RECENSIONI);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(() => app.evaluate(() => globalThis.__filoTranslateCalls), { timeout: 15000 }).toBeGreaterThan(0);
  await page.locator('#bfuori').click();
  await expect(page.locator('#fuori')).toHaveText(/^ZZLUNGO /);
  await expect(page.locator('#fuori')).toHaveText(/^IT ZZLUNGO /, { timeout: 20000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 20000 }).toBe(true);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
});

// Il clic e il rilascio non scrivono niente: se conta solo quelli, il testo è già comparso «da sé».
const ALLA_PRESSIONE = pagina(`
  <button id="menu">Open the menu</button><div id="vmenu"></div>
  <h2 id="testata" tabindex="0">Opening hours</h2><div id="vtestata"></div>
  <h2 id="cerca" tabindex="0">Find a place</h2><div id="vcerca"></div>
  <div style="height:3000px"></div><div id="fondo"></div>`, `
  const metti = (id, html) => { document.getElementById(id).innerHTML = html; };
  document.getElementById('menu').addEventListener('pointerdown', () => metti('vmenu', '<p id="pmenu">ZZMENU a panel the site writes when the button goes down.</p>'));
  document.getElementById('testata').addEventListener('keydown', (e) => { if (e.key === 'Enter') metti('vtestata', '<p id="ptestata">ZZTESTATA a section opened from the keyboard.</p>'); });
  document.getElementById('cerca').addEventListener('keydown', (e) => { if (e.key !== 'Enter') return;
    metti('vcerca', '<p id="pcerca">ZZCERCA a panel that moves the cursor in its own field.</p><input id="campo">'); document.getElementById('campo').focus(); });
  addEventListener('scroll', () => { if (!document.getElementById('pfondo')) metti('fondo', '<p id="pfondo">ZZFONDO a line the site adds while scrolling.</p>'); });`);

test('la sezione scritta quando il tasto scende si traduce da sola, col mouse e con Invio', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await tradotta({ app, openTab, testServer }, ALLA_PRESSIONE);
  const primi = await blocksSent(app);
  // Premuto a lungo: il testo compare molto prima che il clic finisca.
  await page.locator('#menu').hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.locator('#pmenu')).toHaveText(/^IT ZZMENU /, { timeout: 3000 });
  await page.locator('#testata').press('Enter');
  await expect(page.locator('#ptestata')).toHaveText(/^IT ZZTESTATA /, { timeout: 3000 });
  await page.locator('#cerca').press('Enter');
  await expect(page.locator('#pcerca')).toHaveText(/^IT ZZCERCA /, { timeout: 3000 });
  expect(await blocksSent(app)).toBe(primi + 3);
});

test('i tasti che fanno solo scorrere non sono un tocco: il testo aggiunto scorrendo lo offre l\'icona', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await tradotta({ app, openTab, testServer }, ALLA_PRESSIONE);
  const primi = await blocksSent(app);
  await page.keyboard.press('PageDown');
  await expect(page.locator('#pfondo')).toHaveCount(1);
  await page.waitForTimeout(2500);
  expect(await blocksSent(app)).toBe(primi);
  await traduciIlTestoNuovo(app);
  await expect(page.locator('#pfondo')).toHaveText(/^IT ZZFONDO /, { timeout: 15000 });
});

test('trascinare la barra di scorrimento non è un tocco: il testo aggiunto scorrendo lo offre l\'icona', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await tradotta({ app, openTab, testServer }, ALLA_PRESSIONE);
  const primi = await blocksSent(app);
  const { w, tutto, h } = await page.evaluate(() => ({ w: document.documentElement.clientWidth, tutto: innerWidth, h: innerHeight }));
  expect(tutto).toBeGreaterThan(w);
  await page.mouse.click((w + tutto) / 2, h - 40);
  await expect(page.locator('#pfondo')).toHaveCount(1);
  await page.waitForTimeout(2500);
  expect(await blocksSent(app)).toBe(primi);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Traduci il testo nuovo');
});

test('la sezione aperta dentro un riquadro riempito dalla pagina stessa si traduce da sola', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await tradotta({ app, openTab, testServer }, pagina('<iframe id="vuoto" style="width:520px;height:220px"></iframe>', `
    const d = document.getElementById('vuoto').contentDocument;
    d.body.innerHTML = '<p id="pd">ZZINTERNO a box that the page itself has filled with text.</p><button id="bd">Show more</button><div id="sd"></div>';
    d.getElementById('bd').onclick = () => { d.getElementById('sd').innerHTML = '<p id="aperto">ZZAPERTO a section opened inside that box.</p>'; };`));
  const box = page.frameLocator('#vuoto');
  await expect(box.locator('#pd')).toHaveText(/^IT ZZINTERNO /);
  const primi = await blocksSent(app);
  await box.locator('#bd').click();
  await expect(box.locator('#aperto')).toHaveText(/^IT ZZAPERTO /, { timeout: 3000 });
  expect(await blocksSent(app)).toBe(primi + 1);
});

const COMMENTI = `<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
  <p id="fbody">ZZBLOCCO a comments box of another site, long enough to count as text.</p>
  <button id="carica">Load comments</button><div id="lista"></div><div id="altri"></div>
  <script>
    document.getElementById('carica').onclick = () => { document.getElementById('lista').innerHTML = '<p id="commento">ZZCOMMENTO a comment written only when asked for.</p>'; };
    window.__daSolo = () => { document.getElementById('altri').innerHTML = '<p id="altro">ZZALTRO a comment that arrives by itself.</p>'; };
  </script></body></html>`;

async function riquadroCommenti(ctx, solo) {
  test.setTimeout(120000);
  const { app, testServer } = ctx;
  const src = testServer.html(COMMENTI).replace('127.0.0.1', 'blocked.test');
  const page = await tradotta(ctx, framePage(`<iframe id="emb" src="${src}" style="width:520px;height:260px"></iframe>`), { solo });
  const box = page.frameLocator('#emb');
  await expect(box.locator('#fbody')).toHaveText(/^IT ZZBLOCCO /);
  const primi = await blocksSent(app);

  await box.locator('#carica').click();
  await expect(box.locator('#commento')).toHaveText(/^IT ZZCOMMENTO /, { timeout: 3000 });
  expect(await blocksSent(app)).toBe(primi + 1);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');

  // Quello che arriva da sé, passati i secondi del clic, non si paga: lo offre l'icona della pagina.
  await page.waitForTimeout(3200);
  await page.frames().find((f) => f.url() === src).evaluate(() => window.__daSolo());
  await page.waitForTimeout(1500);
  expect(await blocksSent(app)).toBe(primi + 1);
  await traduciIlTestoNuovo(app);
  await expect(box.locator('#altro')).toHaveText(/^IT ZZALTRO /, { timeout: 15000 });
  expect(await blocksSent(app)).toBe(primi + 2);

  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  await clickTranslateIcon(app);
  await expect(box.locator('#commento')).toHaveText(/^ZZCOMMENTO /);
  await expect(box.locator('#altro')).toHaveText(/^ZZALTRO /);
}
test('di serie: i commenti scritti al clic nel riquadro di un altro sito si traducono da soli, gli altri li offre l\'icona', async ({ app, openTab, testServer }) => {
  await riquadroCommenti({ app, openTab, testServer }, false);
});
test('solo quando apro: i commenti scritti al clic nel riquadro di un altro sito si traducono da soli, gli altri li offre l\'icona', async ({ app, openTab, testServer }) => {
  await riquadroCommenti({ app, openTab, testServer }, true);
});

const SCHERMATE = pagina(`
  <a id="posta" href="#inbox/FMfcgz">Open the message</a> <a id="video" href="?v=abc123">Open the video</a>
  <main id="vista"><p>ZZELENCO the list of the messages, before anything is opened.</p></main>`, `
  const righe = () => Array.from({ length: 40 }, (_, i) => '<p class="riga">ZZRIGA number ' + i + ' of the screen the site has just drawn.</p>').join('');
  const apri = () => { document.getElementById('vista').innerHTML = righe() + '<button id="poi">Show the quoted text</button><div id="citato"></div>';
    document.getElementById('poi').onclick = () => { document.getElementById('citato').innerHTML = '<p id="pcitato">ZZCITATO the text quoted in the message.</p>'; }; };
  addEventListener('hashchange', apri);
  document.getElementById('video').onclick = (e) => { e.preventDefault(); history.pushState(null, '', '?v=abc123'); apri(); };`);

async function schermataAlMenu(ctx, sel) {
  test.setTimeout(120000);
  const { app } = ctx;
  const page = await tradotta(ctx, SCHERMATE);
  const primi = await blocksSent(app);
  await page.locator(sel).click();
  await expect(page.locator('.riga')).toHaveCount(40);
  await page.waitForTimeout(3500);
  expect(await blocksSent(app)).toBe(primi);
  // Un tocco dentro la schermata nuova non se la porta dietro.
  await page.locator('#poi').click();
  await expect(page.locator('#pcitato')).toHaveText(/^ZZCITATO /);
  await page.waitForTimeout(2500);
  expect(await blocksSent(app)).toBe(primi);

  await traduciIlTestoNuovo(app);
  await expect(page.locator('.riga').last()).toHaveText(/^IT ZZRIGA /, { timeout: 15000 });
  await expect(page.locator('#pcitato')).toHaveText(/^IT ZZCITATO /);
  // Chiesta, è lei la schermata tradotta: quel che si apre qui torna a tradursi da solo.
  await page.evaluate(() => { document.getElementById('citato').innerHTML = ''; });
  await page.locator('#poi').click();
  await expect(page.locator('#pcitato')).toHaveText(/^IT ZZCITATO /, { timeout: 3000 });
}
test('una schermata che cambia solo dopo «#», come un messaggio di posta, non si paga da sola: la offre l\'icona', async ({ app, openTab, testServer }) => {
  await schermataAlMenu({ app, openTab, testServer }, '#posta');
  expect(await sentText(app)).toContain('ZZELENCO');
});
test('una schermata che cambia solo dopo «?», come un altro video, non si paga da sola: la offre l\'icona', async ({ app, openTab, testServer }) => {
  await schermataAlMenu({ app, openTab, testServer }, '#video');
});
