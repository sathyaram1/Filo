// #1290.7, dopo il riallineamento: l'incontro fra la sezione aperta in un riquadro, che la pagina traduce per tutti, e la
// schermata che l'utente non ha chiesto di tradurre.
import { test, expect } from '../../fixtures/electron.mjs';
import { blocksSent, iconaTraduci, sentText, stubTranslationProvider, toasts, traduciIlTestoNuovo } from '../../helpers/traduzione.mjs';
import { pagina, tradotta } from '../1290.6/pagine.mjs';

test.setTimeout(120000);

const righe = (nome) => `Array.from({ length: 40 }, (_, i) => '<p class="riga">${nome} number ' + i + ' of the screen just drawn.</p>').join('')`;
const riquadro = (testServer, nome) => testServer.html(`<!doctype html><html lang="en"><body style="font:16px sans-serif">
  <p id="f">ZZF${nome} a comments box of another site, long enough to count.</p>
  <button id="b">Show more</button><a id="vai" href="#inbox/${nome}">Open the thread</a><div id="s"></div><main id="v"></main>
  <script>document.getElementById('b').onclick = () => { document.getElementById('s').innerHTML = '<p id="t">ZZT${nome} a comment opened with a click.</p>'; };
  addEventListener('hashchange', () => { document.getElementById('v').innerHTML = ${righe('ZZTHREAD')}; });</script>
  </body></html>`).replace('127.0.0.1', 'blocked.test');
const iframe = (id, src) => `<iframe id="${id}" src="${src}" style="width:520px;height:200px;display:block"></iframe>`;

test('schermata non chiesta nella pagina, poi sezione aperta nel riquadro: non parte niente, l\'icona le offre tutte e due', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina(`<a id="posta" href="#inbox/abc">Open the message</a>${iframe('emb', riquadro(testServer, 'A'))}`,
    `addEventListener('hashchange', () => metti(${righe('ZZSCREEN')}));`));
  const box = page.frameLocator('#emb');
  await expect(box.locator('#f')).toHaveText(/^IT ZZFA /);
  const n = await blocksSent(app);
  await page.locator('#posta').click();
  await expect(page.locator('#sez .riga')).toHaveCount(40);
  await page.waitForTimeout(1500);
  await box.locator('#b').click();
  await page.waitForTimeout(3500);
  expect(await blocksSent(app)).toBe(n);
  await traduciIlTestoNuovo(app);
  await expect(page.locator('#sez .riga').last()).toHaveText(/^IT ZZSCREEN /, { timeout: 15000 });
  await expect(box.locator('#t')).toHaveText(/^IT ZZTA /, { timeout: 15000 });
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  // Chiesta, la schermata è quella tradotta: la sezione del riquadro torna a partire da sola.
  await box.locator('#b').click();
  await expect(box.locator('#t')).toHaveText(/^IT ZZTA /, { timeout: 4000 });
});

test('il riquadro senza testo all\'inizio: quello scritto al clic si traduce da solo, e torna all\'originale', async ({ app, openTab, testServer }) => {
  const src = testServer.html(`<!doctype html><html lang="en"><body><button id="b" style="width:80px;height:30px"></button><div id="s"></div>
    <script>document.getElementById('b').onclick = () => { document.getElementById('s').innerHTML = '<p id="t">ZZT a comment opened with a click.</p>'; };</script>
    </body></html>`).replace('127.0.0.1', 'blocked.test');
  const page = await tradotta({ app, openTab, testServer }, pagina(iframe('emb', src)));
  const box = page.frameLocator('#emb');
  await box.locator('#b').click();
  await expect(box.locator('#t')).toHaveText(/^IT ZZT /, { timeout: 4000 });
  await (await iconaTraduci(app)).click();
  await expect(box.locator('#t')).toHaveText(/^ZZT /);
});

test('sezione del riquadro che il modello non traduce: un avviso solo, e l\'icona la offre', async ({ app, openTab, testServer }) => {
  const src = testServer.html(`<!doctype html><html lang="en"><body><p id="f">ZZF a comments box of another site, long enough.</p><button id="b">Show more</button><div id="s"></div>
    <script>document.getElementById('b').onclick = () => { document.getElementById('s').innerHTML = '<p id="t">ZULU a comment opened with a click.</p>'; };</script>
    </body></html>`).replace('127.0.0.1', 'blocked.test');
  const page = await tradotta({ app, openTab, testServer }, pagina(iframe('emb', src)));
  const box = page.frameLocator('#emb');
  await expect(box.locator('#f')).toHaveText(/^IT ZZF /);
  const prima = (await toasts(page)).length;
  await box.locator('#b').click();
  await expect.poll(async () => (await toasts(page)).length, { timeout: 15000 }).toBe(prima + 1);
  await page.waitForTimeout(2500);
  expect((await toasts(page)).length).toBe(prima + 1);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', /Traduci il testo nuovo|Riprendi/);
});

test('r1 nel riquadro: aperta una sezione, la schermata in cui si passa mentre si traduce non parte da sola', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina(iframe('emb', riquadro(testServer, 'A'))));
  const box = page.frameLocator('#emb');
  await expect(box.locator('#f')).toHaveText(/^IT ZZFA /);
  await stubTranslationProvider(app, 2500);
  await box.locator('#b').click();
  await expect.poll(() => app.evaluate(() => globalThis.__filoTranslateCalls), { timeout: 5000 }).toBeGreaterThan(0);
  await box.locator('#vai').click();
  await expect(box.locator('.riga')).toHaveCount(40);
  await expect(box.locator('#t')).toHaveText(/^IT ZZTA /, { timeout: 8000 });
  await page.waitForTimeout(5000);
  expect(await sentText(app)).not.toContain('ZZTHREAD');
});

test('r1 in un riquadro: la sezione aperta non porta con sé la schermata non chiesta di un altro riquadro', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina(iframe('uno', riquadro(testServer, 'A')) + iframe('due', riquadro(testServer, 'B'))));
  const [uno, due] = [page.frameLocator('#uno'), page.frameLocator('#due')];
  await expect(uno.locator('#f')).toHaveText(/^IT ZZFA /);
  await expect(due.locator('#f')).toHaveText(/^IT ZZFB /);
  await uno.locator('#vai').click();
  await expect(uno.locator('.riga')).toHaveCount(40);
  await page.waitForTimeout(3500);
  expect(await sentText(app)).not.toContain('ZZTHREAD');
  await due.locator('#b').click();
  await expect(due.locator('#t')).toHaveText(/^IT ZZTB /, { timeout: 4000 });
  await page.waitForTimeout(1500);
  expect(await sentText(app)).not.toContain('ZZTHREAD');
});
