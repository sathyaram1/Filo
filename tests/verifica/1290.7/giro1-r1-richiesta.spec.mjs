// #1290.7, giro 1: la richiesta rifatta coi passi dell'utente, in forme diverse da quelle dello spec di chi ha lavorato.
import { test, expect } from '../../fixtures/electron.mjs';
import { blocksSent, clickTranslateIcon, framePage, iconaTraduci, toasts, traduciIlTestoNuovo } from '../../helpers/traduzione.mjs';
import { pagina, tradotta } from '../1290.6/pagine.mjs';

test.setTimeout(120000);

const LEGGI = pagina(`
  <p id="a">ZZA1 a short review of the place... <button id="ba">Read more</button></p>
  <p id="b"><span id="bs">ZZB1 a short review in its own span...</span> <button id="bb">Read more</button></p>
  <p id="c">ZZC1 a short review with dots<span id="cd">...</span><button id="bc">Read more</button></p>
  <div id="d">ZZD1 a comment made of a plain box, cut short...</div><button id="bd">Read more</button>
  <p id="e">x</p><button id="be">Read more</button>`, `
  const $ = (id) => document.getElementById(id);
  const ta = $('a').firstChild, tb = $('bs').firstChild, tc = $('c').firstChild, td = $('d').firstChild;
  // Il bottone sparisce appena premuto.
  $('ba').onclick = () => { ta.nodeValue = 'ZZA2 the whole review of the place, down to the end.'; $('ba').remove(); };
  $('bb').onclick = () => { tb.data = 'ZZB2 the whole review in its own span, down to the end.'; $('bb').textContent = 'Read less'; };
  // Aggiunge in coda allo stesso nodo e toglie i puntini; arriva dalla rete.
  $('bc').onclick = () => setTimeout(() => { tc.appendData(' ZZC2 and here comes the rest of it.'); $('cd').remove(); $('bc').remove(); }, 900);
  // Accorcia e riallunga.
  let lungo = false;
  $('bd').onclick = () => { lungo = !lungo; td.nodeValue = lungo ? 'ZZD2 the whole comment made of a plain box.' : 'ZZD1 a comment made of a plain box, cut short...'; };`);

test('«Read more» in forme diverse: il testo intero compare tradotto, una volta sola', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, LEGGI);
  await page.locator('#ba').click();
  await expect(page.locator('#a')).toHaveText(/^IT ZZA2 .*end\.$/, { timeout: 4000 });
  await page.locator('#bb').click();
  await expect(page.locator('#bs')).toHaveText(/^IT ZZB2 /, { timeout: 4000 });
  await expect(page.locator('#bb')).toHaveText('IT Read less', { timeout: 4000 });
  await page.locator('#bc').click();
  await expect(page.locator('#c')).toHaveText(/^IT ZZC1 .*ZZC2 .*rest of it\.$/, { timeout: 5000 });
  await page.locator('#bd').click();
  await expect(page.locator('#d')).toHaveText(/^IT ZZD2 /, { timeout: 4000 });
  await page.locator('#bd').click();
  await expect(page.locator('#d')).toHaveText(/^IT ZZD1 /, { timeout: 4000 });
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  await clickTranslateIcon(app);
  await expect(page.locator('#a')).toHaveText('ZZA2 the whole review of the place, down to the end.');
  await expect(page.locator('#bs')).toHaveText(/^ZZB2 /);
  await expect(page.locator('#c')).toHaveText('ZZC1 a short review with dots ZZC2 and here comes the rest of it.');
  await expect(page.locator('#d')).toHaveText(/^ZZD1 /);
});

const PRESSIONE = pagina(`
  <button id="m">Menu</button><div id="vm"></div>
  <div id="k" role="button" tabindex="0">Opening hours</div><div id="vk"></div>`, `
  document.getElementById('m').addEventListener('mousedown', () => { document.getElementById('vm').innerHTML = '<p id="pm">ZZM a panel written when the button goes down.</p>'; });
  document.getElementById('k').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') document.getElementById('vk').innerHTML = '<p id="pk">ZZK ' + (e.key === ' ' ? 'space' : 'enter') + ' opened this section of the page.</p>'; });`);

test('il pannello scritto alla pressione si traduce: mouse, pressione lunga, Invio, spazio', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, PRESSIONE);
  await page.locator('#m').click();
  await expect(page.locator('#pm')).toHaveText(/^IT ZZM /, { timeout: 4000 });
  await page.locator('#m').hover();
  await page.mouse.down();
  await expect(page.locator('#pm')).toHaveText(/^IT ZZM /, { timeout: 4000 });
  await page.waitForTimeout(3500);
  await page.mouse.up();
  await page.waitForTimeout(1000);
  await expect(page.locator('#pm')).toHaveText(/^IT ZZM /);
  await page.locator('#k').press('Enter');
  await expect(page.locator('#pk')).toHaveText(/^IT ZZK enter /, { timeout: 4000 });
  await page.locator('#k').press(' ');
  await expect(page.locator('#pk')).toHaveText(/^IT ZZK space /, { timeout: 4000 });
});

const BLOCCO = `<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
  <p id="f">ZZF1 a comment of another site, cut short...</p><button id="bf">Read more</button>
  <h3 id="t" tabindex="0">Replies</h3><div id="r"></div><button id="lento">Load comments</button><div id="l"></div>
  <script>const t = document.getElementById('f').firstChild;
    document.getElementById('bf').onclick = () => { t.nodeValue = 'ZZF2 the whole comment of another site.'; };
    document.getElementById('t').onkeydown = (e) => { if (e.key === 'Enter') document.getElementById('r').innerHTML = '<p id="pr">ZZR a reply written from the keyboard.</p>'; };
    document.getElementById('lento').onclick = () => setTimeout(() => { document.getElementById('l').innerHTML = '<p id="pl">ZZL comments that took a long time to arrive.</p>'; }, 4500);
  </script></body></html>`;

test('dentro il blocco commenti di un altro sito: «Read more», Invio, e i commenti arrivati tardi dal menu', async ({ app, openTab, testServer }) => {
  const src = testServer.html(BLOCCO).replace('127.0.0.1', 'blocked.test');
  const page = await tradotta({ app, openTab, testServer }, framePage(`<iframe id="emb" src="${src}" style="width:520px;height:320px"></iframe>`));
  const box = page.frameLocator('#emb');
  await expect(box.locator('#f')).toHaveText(/^IT ZZF1 /);
  await box.locator('#bf').click();
  await expect(box.locator('#f')).toHaveText(/^IT ZZF2 /, { timeout: 4000 });
  await box.locator('#t').press('Enter');
  await expect(box.locator('#pr')).toHaveText(/^IT ZZR /, { timeout: 4000 });
  await box.locator('#lento').click();
  await expect(box.locator('#pl')).toHaveText(/^ZZL /, { timeout: 8000 });
  await page.waitForTimeout(1500);
  await traduciIlTestoNuovo(app);
  await expect(box.locator('#pl')).toHaveText(/^IT ZZL /, { timeout: 15000 });
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
});

const POSTA = pagina(`<main id="v"></main>`, `
  const righe = (n, q) => Array.from({ length: n }, (_, i) => '<p class="r">ZZ' + q + ' line ' + i + ' of the message that was opened.</p>').join('');
  const elenco = '<p id="el">ZZELENCO the list of the messages of this mailbox.</p><a id="m1" href="#inbox/uno">First</a> <a id="v1" href="?v=uno">Video</a> <a id="lenta" href="#inbox/lenta">Slow</a>';
  document.getElementById('v').innerHTML = elenco;
  const vista = () => { const q = location.hash || location.search;
    const scrivi = (h) => { document.getElementById('v').innerHTML = h; };
    if (!q || q === '#inbox') scrivi(elenco);
    else setTimeout(() => scrivi(righe(40, 'RIGA') + '<a id="altro" href="#inbox/due">Next</a>'), /lenta/.test(q) ? 4500 : 700); };
  addEventListener('hashchange', vista); addEventListener('popstate', vista);
  document.addEventListener('click', (e) => { if (e.target.id === 'v1') { e.preventDefault(); history.pushState(null, '', '?v=uno'); vista(); } });`);

for (const [nome, sel] of [['#inbox/uno', '#m1'], ['?v=uno', '#v1']]) {
  test(`una schermata nuova che arriva dalla rete (${nome}) e quella dopo non partono da sole`, async ({ app, openTab, testServer }) => {
    const page = await tradotta({ app, openTab, testServer }, POSTA);
    const n = await blocksSent(app);
    await page.locator(sel).click();
    await expect(page.locator('.r')).toHaveCount(40);
    await page.waitForTimeout(4000);
    expect(await blocksSent(app)).toBe(n);
    await page.locator('#altro').click();
    await page.waitForTimeout(5000);
    expect(await blocksSent(app)).toBe(n);
    await traduciIlTestoNuovo(app);
    await expect(page.locator('.r').last()).toHaveText(/^IT ZZRIGA /, { timeout: 15000 });
    expect((await toasts(page)).filter((t) => t === 'Pagina tradotta').length).toBe(2);
  });
}

test('r1 una schermata lenta, con un secondo clic mentre la si aspetta, non parte da sola', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, POSTA);
  const n = await blocksSent(app);
  await page.locator('#lenta').click();
  await page.waitForTimeout(3400);
  await page.locator('#p1').click();
  await expect(page.locator('.r')).toHaveCount(40);
  await page.waitForTimeout(4000);
  expect(await blocksSent(app)).toBe(n);
});
