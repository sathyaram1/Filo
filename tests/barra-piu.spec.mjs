// #4318 — la barra sinistra: il cartellino una volta sola, il «+» da cui le voci entrano ed escono e che resta dopo il
// riavvio, la finestra bassa che nasconde senza scorrere, la batteria, e Ricarica che gira solo se premuta. Il resto della
// barra: barra-laterale*.spec.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { barraPage, comandaBarra, elencoDellaBarra, menuAperto, mettiNellaBarra, pannelloFermo, premi, premiNellaBarra, puntatoreCheSegue, scegliNelMenu, statoBarra } from './helpers/barra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = resolve(APP_ROOT, 'tests', '.shots');
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const ALTO = ['help', 'back', 'forward', 'reload', 'home', 'translate', 'screenshot', 'share', 'saveForLater'];
const SITO = (titolo) => `<!doctype html><title>${titolo}</title><body style="margin:0;padding:80px;height:1400px;font:16px sans-serif"><h1>${titolo}</h1><a id="vai" href="?altra">vai</a></body>`;
const inVista = (barra) => barra.$$eval('#nav .ico:not(.nascosta)', (els) => els.map((e) => e.dataset.id));
const invito = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.barra.invito === true);
const batteriaFinta = (app, batteria) => app.evaluate(async (_e, b) => {
  await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => ({ batteria: b, rete: { online: true }, bluetooth: null, volume: { livello: 40, muto: false } }));
}, batteria);

// Dal centro di `da` al centro di `a`, col mouse vero della vista.
async function porta(barra, da, a) {
  const centro = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const [x, y] = await centro(da);
  const [x2, y2] = await centro(a);
  await barra.mouse.move(x, y);
  await barra.mouse.down();
  await barra.mouse.move(x + 4, y - 8, { steps: 3 });
  await barra.mouse.move(x2, y2, { steps: 12 });
  await barra.mouse.up();
}

test('su un profilo nuovo il primo sito mostra il cartellino: toccato apre la barra di partenza, e al secondo sito non torna', async ({ app, openTab, testServer }) => {
  await puntatoreCheSegue(app);
  await batteriaFinta(app, { livello: 64, inCarica: false, collegata: false });
  // Un'uscita interrotta dalla pagina dopo non conta come vista.
  await testServer.openReady(openTab, SITO('Interrotto'));
  await expect.poll(() => invito(app), { timeout: 8_000, message: 'il cartellino non è uscito' }).toBe(true);
  await pausa(3000);
  await testServer.openReady(openTab, SITO('Primo'));
  await expect.poll(() => invito(app), { timeout: 8_000, message: 'interrotto, il cartellino non è tornato' }).toBe(true);
  const barra = await barraPage(app);
  const tag = barra.locator('.pd-cartellino');
  await pausa(600);
  await barra.screenshot({ path: `${SHOTS}/barra-cartellino.png` });
  const b = await tag.boundingBox();
  const x = Math.max(4, b.x + b.width - 8);
  await barra.mouse.move(x, b.y + b.height / 2, { steps: 2 });
  await barra.mouse.click(x, b.y + b.height / 2);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pannelloFermo(barra);
  expect(await inVista(barra)).toEqual([...ALTO, 'ora', 'batteria', 'impostazioni']);
  await comandaBarra(app, 'chiudi');

  await testServer.openReady(openTab, SITO('Secondo'));
  await pausa(2500);
  expect(await invito(app), 'una volta sola in tutto').toBe(false);
});

test('dal «+» una voce si trascina in barra e dalla barra si toglie; la barra resta mentre il mouse gira sull’elenco, e tutto resta dopo il riavvio', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-barra-piu-');
  const avvia = async () => {
    const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
    await (await primaFinestra(app)).waitForLoadState('domcontentloaded');
    return app;
  };
  try {
    let app = await avvia();
    await puntatoreCheSegue(app);
    const barra = await elencoDellaBarra(app);
    const cosa = (id) => barra.locator(`#elenco .cosa[data-id="${id}"]`);
    const ico = (id) => barra.locator(`#nav .ico[data-id="${id}"]`);
    await expect(cosa('home')).toHaveClass(/ev-dentro/);
    await expect(cosa('memorie')).not.toHaveClass(/ev-dentro/);

    // Dalla barra all'elenco, e fermo lì più della chiusura da mouse via.
    const h = await ico('home').boundingBox();
    const m = await cosa('memorie').boundingBox();
    await barra.mouse.move(h.x + 10, h.y + 10);
    await barra.mouse.move(m.x + 20, m.y + 10, { steps: 10 });
    await pausa(1500);
    expect(await statoBarra(app)).toMatchObject({ aperta: true, elenco: true });

    await porta(barra, cosa('memorie'), ico('home'));
    await expect.poll(async () => (await statoBarra(app)).bar).toContain('memorie');
    await porta(barra, ico('share'), cosa('qrCode'));
    await expect.poll(async () => (await statoBarra(app)).bar).not.toContain('share');
    await expect(cosa('memorie')).toHaveClass(/ev-dentro/);
    await expect(cosa('share')).not.toHaveClass(/ev-dentro/);
    await barra.screenshot({ path: `${SHOTS}/barra-piu-elenco.png` });
    const prima = await statoBarra(app);
    await chiudiApp(app);

    app = await avvia();
    await barraPage(app);
    await expect.poll(async () => (await statoBarra(app)).bar).toEqual(prima.bar);
    expect((await statoBarra(app)).basso).toEqual(prima.basso);
    await chiudiApp(app);
  } finally {
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('a finestra bassa niente scorre né si taglia: escono le voci in alto partendo dal basso, e tornano da sole', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, SITO('Bassa'));
  const altezza = (h) => app.evaluate(({ BrowserWindow }, y) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).setContentSize(1200, y), h);
  const barra = await barraPage(app);
  await altezza(900);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const tutte = await inVista(barra);
  const salvata = (await statoBarra(app)).bar;

  await altezza(400);
  await expect.poll(async () => (await inVista(barra)).length).toBeLessThan(tutte.length);
  const poche = await inVista(barra);
  const quante = poche.filter((id) => ALTO.includes(id)).length;
  expect(poche.slice(0, quante), 'restano le prime').toEqual(ALTO.slice(0, quante));
  expect(quante).toBeGreaterThan(0);
  expect(poche.slice(quante), 'quelle in fondo escono per ultime').toEqual(tutte.slice(ALTO.length));
  const misure = await barra.evaluate(() => {
    const nav = document.getElementById('nav');
    const fondo = document.querySelector('.lucchetto').getBoundingClientRect().bottom;
    return { scorre: nav.scrollHeight > nav.clientHeight, dentro: fondo <= window.innerHeight };
  });
  expect(misure).toEqual({ scorre: false, dentro: true });

  await altezza(900);
  await expect.poll(() => inVista(barra)).toEqual(tutte);
  expect((await statoBarra(app)).bar).toEqual(salvata);
});

test('la batteria: numero, colore e segno seguono la carica, e la pila della home è la stessa', async ({ app, openTab }) => {
  await batteriaFinta(app, { livello: 64, inCarica: false, collegata: false });
  const home = await openTab('filo://newtab/');
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const voce = barra.locator('#nav .ico[data-id="batteria"]');
  // Il riempimento e il segno disegnati, e il colore del numero.
  const pila = (l) => l.evaluate((el) => {
    const s = el.querySelector('svg.pila');
    return s ? { colore: s.querySelectorAll('rect')[1]?.getAttribute('fill') || null, largo: Number(s.querySelectorAll('rect')[1]?.getAttribute('width') || 0), segno: s.querySelectorAll('path').length - 1 } : null;
  });
  const casi = [
    { b: { livello: 64, inCarica: false, collegata: false }, colore: '#7fb877', numero: '' },
    { b: { livello: 18, inCarica: false, collegata: false }, colore: '#e0a23c', numero: 'ambra' },
    { b: { livello: 7, inCarica: false, collegata: false }, colore: '#e8623f', numero: 'rosso' },
    { b: { livello: 18, inCarica: true, collegata: true }, colore: '#e0a23c', numero: 'ambra', segno: true },
  ];
  let largo = Infinity;
  for (const c of casi) {
    await batteriaFinta(app, c.b);
    await expect(voce).toHaveText(`${c.b.livello}%`);
    const v = await pila(voce);
    expect(v.colore, `a ${c.b.livello}`).toBe(c.colore);
    expect(v.segno > 0, 'il segno della corrente').toBe(!!c.segno);
    if (!c.segno) { expect(v.largo).toBeLessThan(largo); largo = v.largo; }
    await expect(voce.locator('span')).toHaveClass(c.numero || /^$/);
    await voce.screenshot({ path: `${SHOTS}/barra-batteria-${c.b.livello}${c.segno ? '-carica' : ''}.png` });
    await expect.poll(async () => pila(home.locator('.dash-altro-app[data-id="batteria"]').first()), { message: 'la home disegna un’altra pila' }).toEqual(v);
    await expect(home.locator('.dash-sis-voce[data-voce="batteria"]'), 'le soglie del colore sono le stesse').toHaveAttribute('data-stato', c.numero);
  }
  // Chi non ha la batteria non ha la voce.
  await batteriaFinta(app, null);
  await expect(voce).toHaveCount(0);
});

test('l’elenco del «+» è lo stesso nella home e nella barra: gruppi, aspetto delle voci e arancione su ciò che è dentro', async ({ app, openTab }) => {
  await batteriaFinta(app, { livello: 64, inCarica: false, collegata: false });
  const home = await openTab('filo://newtab/');
  await home.locator('#altroPiu').click();
  const barra = await elencoDellaBarra(app);
  const aspetto = (p, elenco, id) => p.locator(`${elenco} [data-id="${id}"]`).evaluate((b) => {
    const s = getComputedStyle(b);
    const h = getComputedStyle(b.closest('.ev-griglia').previousElementSibling);
    return { alta: s.height, testo: s.fontSize, verso: s.flexDirection, fondo: s.backgroundColor, titolo: [h.fontSize, h.fontWeight] };
  });
  const gruppi = (p, elenco) => p.locator(`${elenco} h2`).allTextContents();
  expect(await gruppi(home, '#altroFuori')).toEqual(['App', 'Il computer']);
  expect((await gruppi(barra, '#elenco')).slice(-2)).toEqual(['App', 'Il computer']);
  expect(await aspetto(home, '#altroFuori', 'mazzi')).toEqual(await aspetto(barra, '#elenco', 'memorie'));
  const colore = (id) => home.locator(`#altroFuori [data-id="${id}"]`).evaluate((b) => getComputedStyle(b).color);
  expect(await colore('editor'), 'l’Editor è nella home, i Mazzi no').not.toBe(await colore('mazzi'));
});

test('a elenco aperto: il sito che cambia indirizzo da sé non lo chiude; la partenza, l’annulla e «Rimetti la mia» ridanno la disposizione fatta a mano', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO('Video'));
  await mettiNellaBarra(app, ['memorie']);
  const mia = (await statoBarra(app)).bar;
  const barra = await elencoDellaBarra(app);
  await page.evaluate(() => history.pushState({}, '', '?video=2'));
  await pausa(1000);
  expect(await statoBarra(app)).toMatchObject({ aperta: true, elenco: true });

  const dalPiu = async (voce) => {
    await barra.locator('.piu').click({ button: 'right' });
    await scegliNelMenu(await menuAperto(app), voce);
  };
  const bar = async () => (await statoBarra(app)).bar;
  await dalPiu('Disposizione di partenza');
  await expect.poll(bar).toEqual(ALTO);
  await premi(app, 'barra', 'z', ['control']);
  await expect.poll(bar, { message: 'Ctrl+Z non ha rimesso la mia' }).toEqual(mia);
  await dalPiu('Disposizione di partenza');
  await expect.poll(bar).toEqual(ALTO);
  await dalPiu('Rimetti la mia');
  await expect.poll(bar).toEqual(mia);
});

test('il volume da tastiera a barra chiusa apre la barra col cursore, e il cursore cambia il volume del computer', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    globalThis.__volume = { livello: 40, muto: false };
    const C = process.mainModule.require(`${process.cwd()}/src/main/services/comandiSistema.js`);
    C.comanda = async (r) => { Object.assign(globalThis.__volume, { livello: r.livello ?? globalThis.__volume.livello, muto: r.muto === true }); return { ok: true }; };
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => ({ rete: { online: true }, volume: { ...globalThis.__volume } }));
  });
  await testServer.openReady(openTab, SITO('Musica'));
  const barra = await barraPage(app);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.barra.esegui('volume', { via: 'scorciatoia' }));
  await pannelloFermo(barra);
  const cursore = barra.locator('#riquadro input[type="range"]');
  await expect(cursore).toHaveValue('40');
  await barra.screenshot({ path: `${SHOTS}/barra-volume.png` });
  const b = await cursore.boundingBox();
  await barra.mouse.click(b.x + b.width * 0.8, b.y + b.height / 2);
  await expect.poll(() => app.evaluate(() => globalThis.__volume.livello)).toBeGreaterThan(65);
  await premi(app, 'barra', 'Escape');
  await expect.poll(async () => (await statoBarra(app)).aperta, { message: 'aperta dal tasto per il riquadro, se ne va con lui' }).toBe(false);
});

test('«Riapri» dal «+» riapre la scheda appena chiusa; l’ora della barra apre l’app Ora nella home', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, SITO('Resta'));
  const page = await testServer.openReady(openTab, SITO('Chiusa per sbaglio'));
  const indirizzo = page.url();
  const schede = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.map((t) => t.view?.webContents.getURL() || t.url));
  await (await premiNellaBarra(app, 'closeTab')).locator('#nav').waitFor({ state: 'attached' });
  await expect.poll(schede).not.toContain(indirizzo);
  await premiNellaBarra(app, 'riapri');
  await expect.poll(schede).toContain(indirizzo);

  await premiNellaBarra(app, 'ora');
  const riquadri = () => Promise.all(app.windows().map((w) => w.locator('.dash-sis-box[data-voce="ora"]').isVisible().catch(() => false)));
  await expect.poll(async () => (await riquadri()).includes(true), { timeout: 15_000 }).toBe(true);
  await app.windows()[(await riquadri()).indexOf(true)].screenshot({ path: `${SHOTS}/barra-ora.png` });
});

test('mentre Filo ascolta, «Detta» nella barra si chiama «Ferma» e ferma', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' } });
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: ' ciao mondo ', usage: { seconds: 1, costUsd: 0 }, generationId: null });
  });
  await shell.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      gain.gain.value = 0.4;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      return dest.stream;
    };
  });
  const page = await testServer.openReady(openTab, '<!doctype html><title>Detta</title><textarea id="t"></textarea>');
  await page.locator('#t').click();
  await mettiNellaBarra(app, ['detta']);
  const barra = await premiNellaBarra(app, 'detta');
  const detta = barra.locator('#nav .ico[data-id="detta"]');
  await expect(detta).toHaveAttribute('aria-label', /Ferma/);
  // Il tempo di dire qualcosa: fermata all'istante non c'è niente da trascrivere.
  await pausa(1500);
  await detta.click();
  await expect.poll(() => page.locator('#t').inputValue(), { timeout: 10_000 }).toContain('ciao mondo');
  await expect(detta).not.toHaveAttribute('aria-label', /Ferma/);
});

test('Ricarica sta ferma su un link premuto e gira quando la premo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO('Link'));
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const ricarica = barra.locator('#nav .ico[data-id="reload"]');
  // Ogni volta che la freccia parte, anche per un attimo.
  await ricarica.evaluate((b) => {
    window.__giri = 0;
    new MutationObserver(() => { if (b.hasAttribute('data-in-corso')) window.__giri++; }).observe(b, { attributes: true, attributeFilter: ['data-in-corso'] });
  });
  await page.evaluate(() => document.getElementById('vai').click());
  await expect.poll(() => page.url()).toContain('altra');
  await page.waitForLoadState('load');
  await pausa(500);
  expect(await barra.evaluate(() => window.__giri)).toBe(0);
  await comandaBarra(app, 'clic');
  await ricarica.click();
  await expect.poll(() => barra.evaluate(() => window.__giri)).toBeGreaterThan(0);
  await expect(ricarica).not.toHaveAttribute('data-in-corso', '');
});
