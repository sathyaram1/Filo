// #3929, giro 1: esplorazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { blocksSent, clickTranslateIcon, framePage, iconaTraduci, sentText, toasts } from '../../helpers/traduzione.mjs';
import { riquadriInRitardo } from '../../helpers/riquadriInRitardo.mjs';
import { altroSito, attr, doc, richieste, sezione, tradotta } from './pagine.mjs';

test.setTimeout(150000);

for (const solo of [true, false]) {
  test(`sezione in un riquadro dentro un riquadro, solo=${solo}`, async ({ app, openTab, testServer }) => {
    const dentro = doc(`<p id="fb">ZZINNER an embedded comment box, long enough to be text.</p>${sezione('ZZSEZ')}
      <button id="scrivi" onclick="setTimeout(() => { document.getElementById('n').innerHTML = '<p id=pn>ZZNUOVA replies written by the box after a click.</p>' }, 700)">Replies</button><div id="n"></div>`);
    const fuori = doc(`<p id="fo">ZZOUTER an embedded post, long enough to be text.</p>${altroSito(testServer, dentro, 'dentro', '127.0.0.1')}`);
    const page = await tradotta({ app, openTab, testServer }, framePage(altroSito(testServer, fuori)), { solo });
    const f = page.frameLocator('#emb').frameLocator('#dentro');
    await expect(f.locator('#fb')).toHaveText(/^IT ZZINNER/);
    await f.locator('#apri-sez').click();
    await expect(f.locator('#p-sez')).toHaveText(/^IT ZZSEZ/, { timeout: 5000 });
    await f.locator('#scrivi').click();
    await expect(f.locator('#pn')).toHaveText(/^IT ZZNUOVA/, { timeout: 6000 });
    console.log('TOASTS', solo, JSON.stringify(await toasts(page)));
  });
}

test('sezione nel riquadro aperta mentre la traduzione lavora', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer },
    framePage(altroSito(testServer, doc(`<p id="fb">ZZPOST an embedded post, long enough to be text.</p>${sezione('ZZSEZ')}`)) + sezione('ZZTOP', 'top')),
    { solo: true, delay: 3000, attendi: false });
  await page.waitForTimeout(1200);
  await page.frameLocator('#emb').locator('#apri-sez').click();
  await expect(page.frameLocator('#emb').locator('#p-sez')).toHaveText(/^IT ZZSEZ/, { timeout: 25000 });
  console.log('TOASTS mid', JSON.stringify(await toasts(page)));
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale', { timeout: 15000 });
});

test('un clic vero solo, e la pagina riscrive testo senza fine: quante richieste', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, framePage(`<button id="b">Open</button><div id="t" hidden>A folded line, long enough to be put aside.</div>
   <script>document.getElementById('b').onclick = () => { let i = 0; setInterval(() => { i++; const t = document.getElementById('t'); t.hidden = true;
     t.innerHTML = '<p>ZZT ' + i + ' text chosen by the page to be translated.</p>'; t.hidden = false; document.body.click(); }, 200); };</script>`), { solo: true });
  const prima = await richieste(app);
  await page.locator('#b').click();
  await page.waitForTimeout(6000);
  const dopo6 = await richieste(app);
  await page.waitForTimeout(8000);
  const dopo14 = await richieste(app);
  console.log('CICLO', prima, dopo6, dopo14);
  expect(dopo14).toBe(dopo6);
});

test('sezione enorme in un riquadro oltre il tetto', async ({ app, openTab, testServer }) => {
  const righe = `<button id="apri" onclick="document.getElementById('sez').hidden = false">Show more</button><p>ZZPOST an embedded post, long enough to be text.</p>
    <div id="sez" hidden></div><script>document.getElementById('sez').innerHTML =
      Array.from({ length: 130 }, (_, i) => '<p class="r">Row ' + i + ' ' + 'word '.repeat(560) + '</p>').join('');</script>`;
  const page = await tradotta({ app, openTab, testServer }, framePage(altroSito(testServer, doc(righe))), { solo: true });
  const f = page.frames().find((x) => x.url().includes('blocked.test'));
  await page.frameLocator('#emb').locator('#apri').click();
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('premi Traduci nella barra laterale');
  await page.waitForTimeout(3000);
  const fatti = () => f.evaluate(() => [...document.querySelectorAll('.r')].filter((p) => p.textContent.startsWith('IT ')).length);
  const ic = await iconaTraduci(app);
  console.log('TETTO', JSON.stringify(await toasts(page)), await ic.getAttribute('aria-label'), await fatti());
  await ic.click();
  await page.waitForTimeout(8000);
  console.log('DOPO', JSON.stringify(await toasts(page)), await fatti());
  expect(await fatti()).toBe(130);
});

test('sezione del riquadro che non riesce a tradursi: avviso e ripresa', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, framePage(altroSito(testServer, doc(`<p>ZZPOST an embedded post, long enough to be text.</p>${sezione('ZZSEZ')}`))), { solo: true });
  await app.evaluate(() => { const P = globalThis.SN_PROVIDERS; globalThis.__vecchio = P.completeWithFallback;
    P.completeWithFallback = async () => { const e = new Error('fetch failed'); e.code = 'NETWORK'; throw e; }; });
  await page.frameLocator('#emb').locator('#apri-sez').click();
  await page.waitForTimeout(6000);
  const ic = await iconaTraduci(app);
  console.log('GUASTO', JSON.stringify(await toasts(page)), await ic.getAttribute('aria-label'));
  await app.evaluate(() => { globalThis.SN_PROVIDERS.completeWithFallback = globalThis.__vecchio; });
  await page.frameLocator('#emb').locator('#apri-sez').click();
  await page.waitForTimeout(4000);
  console.log('GUASTO2', await page.frameLocator('#emb').locator('#p-sez').textContent());
});

for (const [nome, come] of Object.entries({
  write: (img) => `const d = f.contentDocument; d.open(); d.write(H); d.close();`,
  inner: () => `f.contentDocument.body.innerHTML = H;`,
})) {
  test(`riquadro riempito con ${nome}, immagine tardiva`, async ({ app, openTab, testServer }) => {
    const lenta = await riquadriInRitardo('');
    try {
      const html = `<p id="fbody">ZZAD a box that the page itself writes, long enough to be text.</p>${sezione('ZZSEZ')}<img src="${lenta.url}riquadro/foto">`;
      const page = await openTab(testServer.html(framePage(`<iframe id="emb" style="width:560px;height:260px"></iframe><script>
        const H = ${JSON.stringify(html).replace(/<\/script/g, '<\\/script')}; const f = document.getElementById('emb'); ${come()}</script>`)));
      await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15000 });
      const { stubTranslationProvider, watchToasts } = await import('../../helpers/traduzione.mjs');
      await stubTranslationProvider(app);
      await watchToasts(page);
      await clickTranslateIcon(app);
      const p = page.frameLocator('#emb').locator('#fbody');
      await expect(p).toHaveText(/^IT ZZAD/, { timeout: 30000 });
      await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toMatch(/Pagina tradotta/);
      lenta.apri();
      await page.waitForTimeout(2000);
      console.log('INLINE', nome, JSON.stringify(await toasts(page)));
      await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
    } finally { await lenta.chiudi(); }
  });
}
void attr; void blocksSent; void sentText;
