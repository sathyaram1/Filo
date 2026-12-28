// «Salvo la password?» dopo un accesso riuscito su un sito (#1762): si scrive solo al sì, mai in incognito né senza portachiavi.
import { test, expect } from './fixtures/electron.mjs';
import { impostazioni, riempi, salvate } from './helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from './helpers/avvisiDellaBarra.mjs';

const SEGRETO = 'Gatto-Blu-47!';
// Più della quiete che Filo aspetta prima di chiedere (QUIETE_MS in src/content/credenziali.js), se no il silenzio non prova niente.
const NIENTE_MS = 6000;
const modulo = (invio, campi = '<input id="u" name="username"><input id="p" name="password" type="password">') => `<!doctype html><title>Accedi</title>
  <body style="padding:40px"><form id="f" onsubmit="${invio};return false">${campi}<button>Entra</button></form></body>`;
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';

async function entra(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(v); }
  await page.keyboard.press('Enter');
}
const avviso = (vista, testo) => vista.locator('.shell-notif-msg', { hasText: testo }).last();
const bottone = (vista, nome) => vista.getByRole('button', { name: nome, exact: true });

test('dopo un accesso che cambia pagina Filo chiede, e al sì la password c\'è; la volta dopo non chiede, con una nuova propone di aggiornarla', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, modulo(`location.href='${poi}'`));
  await entra(page, { u: 'anna', p: SEGRETO });
  const vista = await avvisi();
  await expect(bottone(vista, 'Salva')).toBeVisible({ timeout: 15000 });
  await expect(avviso(vista, 'Salvo la password di anna')).toBeVisible();
  await vista.screenshot({ path: 'tests/.shots/password-salva-avviso.png' });
  expect(JSON.stringify(await spia.tutti())).not.toContain(SEGRETO);
  expect((await salvate(app)).accessi, 'prima del sì non è scritto niente').toEqual([]);
  await bottone(vista, 'Salva').click();
  await expect.poll(async () => (await salvate(app)).accessi).toMatchObject([{ origine: testServer.origin, utente: 'anna', password: SEGRETO }]);
  await expect(avviso(vista, 'Password salvata.')).toBeVisible();

  const domande = async () => (await spia.testi()).filter((t) => /\?$/.test(t));
  const ancora = await testServer.openReady(openTab, modulo(`location.href='${poi}'`));
  await entra(ancora, { u: 'anna', p: SEGRETO });
  await ancora.waitForURL(poi);
  await ancora.waitForTimeout(NIENTE_MS);
  expect(await domande()).toHaveLength(1);

  const nuova = await testServer.openReady(openTab, modulo(`location.href='${poi}'`));
  await entra(nuova, { u: 'anna', p: 'Un-Altra-88' });
  await bottone(vista, 'Aggiorna').click({ timeout: 15000 });
  await expect.poll(async () => (await salvate(app)).accessi.map((x) => x.password)).toEqual(['Un-Altra-88']);
  // Quella di prima si ritrova.
  expect((await salvate(app)).cestino.map((c) => c.voce.password)).toEqual([SEGRETO]);
});

test('un sito che non cambia pagina: accesso sbagliato niente domanda, riuscito sì; «Mai per questo sito» vale da lì in poi', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const html = modulo("if(p.value==='Giusta-12!')setTimeout(()=>f.remove(),300);else p.style.color='red'");
  const page = await testServer.openReady(openTab, html);
  await entra(page, { u: 'bruno', p: 'sbagliata' });
  await page.waitForTimeout(NIENTE_MS);
  expect(await spia.testi()).toEqual([]);
  await entra(page, { u: 'bruno', p: 'Giusta-12!' });
  const vista = await avvisi();
  await bottone(vista, 'Mai per questo sito').click({ timeout: 15000 });
  await expect.poll(async () => (await salvate(app)).mai).toEqual([testServer.origin]);
  expect((await salvate(app)).accessi).toEqual([]);
  const quante = (await spia.testi()).length;
  const poi = await testServer.openReady(openTab, html);
  await entra(poi, { u: 'bruno', p: 'Giusta-12!' });
  await poi.waitForTimeout(NIENTE_MS);
  expect((await spia.testi()).slice(quante)).toEqual([]);
});

test('nome utente e password in due pagine: la proposta li mette insieme', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const fine = testServer.html(dentro);
  const secondo = testServer.html(modulo(`location.href='${fine}'`, '<input id="p" type="password" name="password">'));
  const page = await testServer.openReady(openTab, modulo(`location.href='${secondo}'`, '<input id="u" name="username" autocomplete="username">'));
  await entra(page, { u: 'carla' });
  await page.waitForSelector('#p');
  await entra(page, { p: SEGRETO });
  const vista = await avvisi();
  await bottone(vista, 'Salva').click({ timeout: 15000 });
  await expect.poll(async () => (await salvate(app)).accessi).toMatchObject([{ utente: 'carla', password: SEGRETO }]);
});

test('un indirizzo e una carta usati in una cassa si propongono; il codice di sicurezza non si conserva', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, modulo(`location.href='${poi}'`, `<input id="n" autocomplete="name"><input id="v" autocomplete="street-address"><input id="c" autocomplete="address-level2"><input id="z" autocomplete="postal-code">
    <input id="k" autocomplete="cc-number"><input id="e" autocomplete="cc-exp" placeholder="MM/AA"><input id="s" autocomplete="cc-csc" name="cvc">`));
  await entra(page, { n: 'Anna Rossi', v: 'Via Roma 1', c: 'Forlì', z: '47121', k: '4111 1111 1111 1111', e: '07/31', s: '987' });
  const vista = await avvisi();
  await expect(avviso(vista, 'Salvo la carta Visa •••• 1111')).toBeVisible({ timeout: 15000 });
  await bottone(vista, 'Salva').first().click();
  await bottone(vista, 'Salva').first().click();
  await expect.poll(async () => { const d = await salvate(app); return [d.indirizzi.length, d.carte.length]; }).toEqual([1, 1]);
  const d = await salvate(app);
  expect(d.indirizzi[0]).toMatchObject({ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121' });
  expect(d.carte[0]).toMatchObject({ numero: '4111111111111111', mese: 7, anno: 2031, nome: 'Anna Rossi' });
  expect(Object.values(d.carte[0])).not.toContain('987');
});

test('in incognito, con l\'interruttore spento o senza portachiavi non si salva; senza portachiavi lo dice', async ({ app, shell, avvisi, openTab, testServer }) => {
  await impostazioni(app, { security: {safeBrowse: { trustedSites: ['127.0.0.1'] } } });
  const poi = testServer.html(dentro);
  const html = modulo(`location.href='${poi}'`);
  const senza = await testServer.openReady(openTab, html);
  await entra(senza, { u: 'anna', p: SEGRETO });
  const vista = await avvisi();
  await expect(avviso(vista, 'in chiaro Filo non le scrive')).toBeVisible({ timeout: 15000 });
  expect(await bottone(vista, 'Salva').count()).toBe(0);
  expect((await salvate(app)).accessi).toEqual([]);

  await riempi(app);
  await impostazioni(app, { compilazione: { salva: false } });
  const spenta = await testServer.openReady(openTab, html);
  const spia = await spiaAvvisiDellaBarra(app);
  await entra(spenta, { u: 'anna', p: SEGRETO });
  await spenta.waitForURL(poi);
  await spenta.waitForTimeout(NIENTE_MS);
  expect(await spia.testi()).toEqual([]);

  await impostazioni(app, { compilazione: { salva: true } });
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15000 }).toBe(true);
  const segno = `${html}<!-- privata -->`;
  const url = testServer.html(segno);
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs.openTab(u); }, url);
  await expect.poll(() => app.windows().some((w) => w.url() === url), { timeout: 15000 }).toBe(true);
  const privata = app.windows().find((w) => w.url() === url);
  const spia2 = await spiaAvvisiDellaBarra(app);
  await privata.waitForSelector('#p');
  await entra(privata, { u: 'anna', p: SEGRETO });
  await privata.waitForURL(poi);
  await privata.waitForTimeout(NIENTE_MS);
  expect(await spia2.testi()).toEqual([]);
  expect((await salvate(app)).accessi).toEqual([]);
});
