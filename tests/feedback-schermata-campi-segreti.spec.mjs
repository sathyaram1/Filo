// #2116 — lo screenshot del riquadro «Invia feedback» copre password e carta come la foto per un modello: due valori
// diversi nel campo danno la stessa immagine. Una password ancora coi puntini resta com'è, come per il modello: si
// prova quella resa visibile. Se coprirli non riesce, o la pagina sotto lo strato non dice dove stanno, la pagina non
// parte e il riquadro dice perché.
// Finta è solo la rete (la submit nel main).

import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { vistaAvviso, copertura } from './helpers/avvisoSito.mjs';
import { nelMondoDiFilo, nelloStrato, paginaDelloStrato } from './helpers/riquadri.mjs';

async function reteFinta(app) {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => {
      globalThis.__rete.payload.push(p);
      return { id: `fb-${globalThis.__rete.payload.length}`, seq: 1, failed: [] };
    };
  });
}

// Su http un modulo con password o carta apre l'avviso del sito sospetto: l'utente sceglie «Continua» prima di scrivere.
// Senza `obbligatorio` si supera solo se compare: dipende dai campi che la pagina stessa dichiara.
async function superaAvviso(app, { obbligatorio = true } = {}) {
  const coperta = async () => (await copertura(app).catch(() => null))?.coperta === true;
  if (!obbligatorio) {
    const fine = Date.now() + 4_000;
    while (!(await coperta())) {
      if (Date.now() > fine) return;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  await expect.poll(coperta, { timeout: 10_000 }).toBe(true);
  const avviso = await vistaAvviso(app);
  await avviso.getByRole('button', { name: 'Continua' }).click();
  await expect.poll(coperta, { timeout: 6_000 }).toBe(false);
}

const MODULO = `<!doctype html><html><head><meta charset="utf-8"><title>Accesso</title></head><body><h1>Area clienti</h1>
  <form>
    <p><label for="p">Password</label> <input id="p" type="password" style="width:300px;font-size:20px;outline:0;caret-color:transparent"></p>
    <p><label for="c">Numero della carta</label> <input id="c" autocomplete="cc-number" style="width:300px;font-size:20px;outline:0;caret-color:transparent"></p>
  </form></body></html>`;

// Manda dal riquadro sopra la pagina un feedback con lo screenshot, come l'utente: testo, «Allega screenshot», Invia.
async function mandaConSchermata(app, page, testo) {
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  if (testo) await strato.locator('.sn-fb-text').fill(testo);
  await strato.locator('.sn-fb-clear').click();
  await expect(strato.locator('.sn-fb-clear')).toHaveAttribute('aria-pressed', 'true');
  await strato.locator('.sn-fb-send').click();
  return strato;
}

// Quanti valori cambiano fra due immagini della pagina dentro il rettangolo r (px della pagina): zero, non si legge.
async function pixelDiversi(page, [a, b], r) {
  return page.evaluate(async ([a, b, r]) => {
    const pixel = async (url) => {
      const byte = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
      const img = await createImageBitmap(new Blob([byte]));
      const cv = document.createElement('canvas');
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const sx = img.width / window.innerWidth, sy = img.height / window.innerHeight;
      return ctx.getImageData(Math.round(r.left * sx), Math.round(r.top * sy), Math.round(r.width * sx), Math.round(r.height * sy)).data;
    };
    const [pa, pb] = [await pixel(a), await pixel(b)];
    let n = 0;
    for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) n++;
    return n;
  }, [a, b, r]);
}

const dentro = (b) => ({ left: b.x + 3, top: b.y + 3, width: b.width - 6, height: b.height - 6 });

test('nello screenshot del feedback la password e il numero della carta scritti nella pagina sono coperti', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, MODULO);
  await superaAvviso(app);
  await reteFinta(app);

  const immagini = [];
  for (const [i, [password, carta]] of [['Gatto.Rosso.77', '4111 1111 1111 1111'], ['ab1', '5500 0000 0000 0004']].entries()) {
    // Coi puntini a schermo la password non si legge; si legge quando l'utente preme «mostra» e il sito la fa testo.
    await page.evaluate(() => { document.querySelector('#p').type = 'password'; });
    await page.fill('#p', password);
    await page.evaluate(() => { document.querySelector('#p').type = 'text'; });
    await page.fill('#c', carta);
    const strato = await mandaConSchermata(app, page, `Il tasto Accedi non risponde (${i + 1})`);
    await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(i + 1);
    await expect(strato.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 8_000 });
    const img = await app.evaluate(() => globalThis.__rete.payload.at(-1).images.map((x) => ({ name: x.name, dataUrl: x.dataUrl })));
    expect(img, 'lo screenshot deve partire').toHaveLength(1);
    expect(img[0].name).toBe('schermata annotata');
    immagini.push(img[0].dataUrl);
  }
  expect(immagini[0]).toMatch(/^data:image\//);

  const p = await page.locator('#p').boundingBox();
  const c = await page.locator('#c').boundingBox();
  expect(await pixelDiversi(page, immagini, dentro(p)), 'la password si legge nello screenshot del feedback').toBe(0);
  expect(await pixelDiversi(page, immagini, dentro(c)), 'il numero della carta si legge nello screenshot del feedback').toBe(0);
  // Il resto della pagina c'è: nella zona del titolo ci sono i colori del testo, non uno sfondo pieno.
  const h1 = await page.locator('h1').boundingBox();
  const colori = await page.evaluate(async ([url, r]) => {
    const byte = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const img = await createImageBitmap(new Blob([byte]));
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const sx = img.width / window.innerWidth, sy = img.height / window.innerHeight;
    const d = ctx.getImageData(Math.round(r.left * sx), Math.round(r.top * sy), Math.round(r.width * sx), Math.round(r.height * sy)).data;
    const visti = new Set();
    for (let i = 0; i < d.length; i += 4) visti.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return visti.size;
  }, [immagini[0], { left: h1.x, top: h1.y, width: Math.min(h1.width, 200), height: h1.height }]);
  expect(colori, 'nello screenshot si deve vedere la pagina').toBeGreaterThan(2);
});

test('se un campo segreto non si riesce a coprire lo screenshot non parte e il riquadro dice perché', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, MODULO);
  await superaAvviso(app);
  await reteFinta(app);
  await page.fill('#p', 'Gatto.Rosso.77');
  // Quello che il main risponde quando un campo segreto sta in un riquadro che non si ritrova nella pagina.
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  await paginaDelloStrato(app, page);
  await nelloStrato(app, page, () => {
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => (m && m.type === 'capture_visible_tab'
      ? Promise.resolve({ ok: false, code: 'coperture', motivo: 'segreti', error: 'campi segreti che non si riescono a coprire' }) : orig(m, ...r));
    return true;
  });

  // Senza testo non parte niente: il riquadro resta aperto e dice perché.
  let strato = await mandaConSchermata(app, page, '');
  await expect(strato.locator('.sn-fb-status')).toContainText('campo riservato (password o carta) che non sono riuscito a coprire');
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  expect(await app.evaluate(() => globalThis.__rete.payload.length), 'non parte un feedback vuoto').toBe(0);
  await strato.screenshot({ path: 'tests/.shots/2116-segreti-non-coperti.png' });
  await strato.locator('.sn-fb-cancel').click();

  // Col testo parte il feedback, senza la foto, e l'avviso d'invio lo dice.
  strato = await mandaConSchermata(app, page, 'Il tasto Accedi non risponde');
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(1);
  expect(await app.evaluate(() => globalThis.__rete.payload[0].images.length), 'la foto scoperta non deve partire').toBe(0);
  await expect(strato.locator('.sn-toast').filter({ hasText: 'La schermata non è partita' })).toHaveCount(1, { timeout: 8_000 });
});

// Col disegno sulla barra in alto e un campo che non si copre parte la sola barra annotata, e l'avviso lo dice.
test('se un campo segreto non si copre e si è disegnato sulla barra in alto parte solo la barra, e l’avviso lo dice', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, MODULO);
  await superaAvviso(app);
  await reteFinta(app);
  await page.fill('#p', 'Gatto.Rosso.77');
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  await nelloStrato(app, page, () => {
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => (m && m.type === 'capture_visible_tab'
      ? Promise.resolve({ ok: false, code: 'coperture', motivo: 'segreti', error: 'campi segreti che non si riescono a coprire' }) : orig(m, ...r));
    return true;
  });

  const tela = shell.locator('#feedback-draw');
  await expect(tela).toBeVisible({ timeout: 4_000 });
  const box = await tela.boundingBox();
  const y = Math.min(15, box.height / 2);
  await shell.mouse.move(160, y);
  await shell.mouse.down();
  await shell.mouse.move(280, y + 2, { steps: 6 });
  await shell.mouse.move(360, y, { steps: 6 });
  await shell.mouse.up();
  await expect(strato.locator('.sn-fb-clear')).toHaveText(/Cancella/, { timeout: 4_000 });

  await strato.locator('.sn-fb-text').fill('Il tasto Accedi non risponde');
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(1);
  const img = await app.evaluate(() => globalThis.__rete.payload[0].images.map((x) => ({ name: x.name, dataUrl: x.dataUrl })));
  expect(img, 'la barra annotata deve partire').toHaveLength(1);
  expect(img[0].name).toBe('schermata annotata');
  // Alta quanto la barra, non quanto la finestra: la pagina col campo scoperto non c'è.
  const misura = await page.evaluate(async (url) => {
    const byte = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const im = await createImageBitmap(new Blob([byte]));
    return { w: im.width, h: im.height, pagina: window.innerHeight * window.devicePixelRatio };
  }, img[0].dataUrl);
  expect(misura.h, 'nella foto è finita anche la pagina').toBeLessThan(misura.pagina / 2);
  expect(misura.h).toBeGreaterThan(0);
  const avviso = strato.locator('.sn-toast').filter({ hasText: 'Della schermata è partita solo la barra in alto' });
  await expect(avviso).toHaveCount(1, { timeout: 8_000 });
  await expect(avviso).toContainText('campo riservato (password o carta) che non sono riuscito a coprire');
  await expect(strato.locator('.sn-fb-modal')).toHaveCount(0);
});

// Dallo strato i campi li misura la pagina sotto: se non risponde non si sa cosa coprire, e la foto non parte.
test('se la pagina sotto non dice dove stanno i suoi campi lo screenshot non parte', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, MODULO);
  await superaAvviso(app);
  await reteFinta(app);
  await page.fill('#c', '4111 1111 1111 1111');
  await nelMondoDiFilo(app, page, () => {
    globalThis.SN_EXTRACT.segreti.campiInVista = () => { throw new Error('pagina ferma'); };
    return true;
  });
  const strato = await mandaConSchermata(app, page, 'Il tasto Accedi non risponde');
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(1);
  expect(await app.evaluate(() => globalThis.__rete.payload[0].images.length), 'la foto scoperta non deve partire').toBe(0);
  await expect(strato.locator('.sn-toast').filter({ hasText: 'La schermata non è partita' })).toHaveCount(1, { timeout: 8_000 });
});

// Una cassa online tiene la carta nel riquadro di un servizio di pagamento, su un altro sito: il main copre il riquadro
// come nella foto per un modello.
test('nello screenshot del feedback è coperto il numero scritto nel riquadro di pagamento di un altro sito', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const riquadro = testServer.html(`<!doctype html><html><body style="margin:0;background:#fff">
    <input id="n" autocomplete="cc-number" style="width:300px;font-size:20px;border:0;outline:0;caret-color:transparent"></body></html>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Cassa</title></head><body>
    <h1>Pagamento</h1><label>Carta</label><iframe id="f" src="${riquadro}" style="width:340px;height:40px;border:0;padding:4px"></iframe></body></html>`);
  const campo = page.frameLocator('#f').locator('#n');
  await expect(campo).toBeVisible({ timeout: 10_000 });
  await superaAvviso(app, { obbligatorio: false });
  await reteFinta(app);
  const immagini = [];
  for (const [i, carta] of ['4111 1111 1111 1111', '5500 0000 0000 0004'].entries()) {
    await campo.fill(carta);
    const strato = await mandaConSchermata(app, page, `Il pagamento non parte (${i + 1})`);
    await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(i + 1);
    await expect(strato.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 8_000 });
    const img = await app.evaluate(() => globalThis.__rete.payload.at(-1).images.map((x) => x.dataUrl));
    expect(img, 'lo screenshot deve partire').toHaveLength(1);
    immagini.push(img[0]);
  }
  const f = await page.locator('#f').boundingBox();
  expect(await pixelDiversi(page, immagini, { left: f.x + 4, top: f.y + 4, width: 300, height: f.height - 8 }),
    'il numero scritto nel riquadro di pagamento si legge nello screenshot del feedback').toBe(0);
});

// ─── #2116.3: i contenuti di altri siti si vedono, e dentro restano coperti solo password e carta ──────────────────

const ROSA = [255, 0, 200];
const GRIGIO = [128, 128, 128];
const tinta = ([r, g, b]) => `rgb(${r},${g},${b})`;

// La parte del rettangolo r (px della pagina) che nella foto ha il colore dato, da 0 a 1.
async function quota(page, url, r, colore) {
  return page.evaluate(async ([url, r, c]) => {
    const byte = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (x) => x.charCodeAt(0));
    const img = await createImageBitmap(new Blob([byte]));
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const sx = img.width / window.innerWidth, sy = img.height / window.innerHeight;
    const d = ctx.getImageData(Math.round(r.left * sx), Math.round(r.top * sy), Math.round(r.width * sx), Math.round(r.height * sy)).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (c.every((v, k) => Math.abs(d[i + k] - v) <= 30)) n++;
    return n / (d.length / 4);
  }, [url, r, colore]);
}

async function schermataDi(app, page, testo) {
  const prima = await app.evaluate(() => globalThis.__rete.payload.length);
  const strato = await mandaConSchermata(app, page, testo);
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 20_000 }).toBe(prima + 1);
  await expect(strato.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 8_000 });
  const img = await app.evaluate(() => globalThis.__rete.payload.at(-1).images.map((x) => x.dataUrl));
  expect(img, 'lo screenshot deve partire').toHaveLength(1);
  return img[0];
}

test('#2116.3: nello screenshot del feedback i contenuti di altri siti si vedono, anche quelli rotti o coi loro script vietati', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const colorato = testServer.html(`<!doctype html><body style="margin:0;background:${tinta(ROSA)}">Il video non parte</body>`, { pubblico: true });
  const riquadro = (id, attributi) => `<iframe id="${id}" ${attributi} style="width:220px;height:120px;border:0;background:${tinta(ROSA)}"></iframe>`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Articolo</title></head><body style="margin:0">
    <h1>Articolo</h1>${riquadro('video', `src="${colorato}"`)} ${riquadro('muto', `sandbox src="${colorato}"`)} ${riquadro('rotto', 'src="http://127.0.0.1:9/x"')}
    <div id="ospite"></div><script>document.getElementById('ospite').attachShadow({ mode: 'closed' }).innerHTML = '${riquadro('chiuso', `src="${colorato}"`)}';</script></body></html>`);
  await expect.poll(() => page.frames().filter((f) => f.url().includes('sito-pubblico.test')).length, { timeout: 10_000 }).toBe(3);
  await expect(page.frameLocator('#video').locator('body')).toContainText('Il video', { timeout: 10_000 });
  await reteFinta(app);
  const foto = await schermataDi(app, page, 'Il video non parte');
  mkdirSync('tests/.shots', { recursive: true });
  writeFileSync('tests/.shots/2116.3-riquadri-in-vista.png', Buffer.from(foto.slice(foto.indexOf(',') + 1), 'base64'));
  for (const id of ['#video', '#muto', '#ospite']) {
    expect(await quota(page, foto, dentro(id === '#ospite' ? { ...(await page.locator(id).boundingBox()), width: 220, height: 120 } : await page.locator(id).boundingBox()), ROSA),
      `il contenuto di ${id} non si vede`).toBeGreaterThan(0.8);
  }
  expect(await quota(page, foto, dentro(await page.locator('#rotto').boundingBox()), GRIGIO), 'il riquadro rotto è coperto').toBeLessThan(0.5);
});

test('#2116.3: dentro un contenuto di un altro sito restano coperti la password resa visibile e il numero ripetuto nell’anteprima', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  // Il campo mostrato non dice più di essere una password: lo ricorda solo Filo, che l'ha visto scrivere coi puntini.
  const accesso = testServer.html(`<!doctype html><html><body style="margin:0;background:${tinta(ROSA)}">
    <p style="margin:0;height:30px">Mario Rossi</p>
    <input id="k" type="password" style="width:300px;font-size:20px;border:0;outline:0;caret-color:transparent"></body></html>`, { pubblico: true });
  const anteprima = testServer.html(`<!doctype html><html><body style="margin:0;background:${tinta(ROSA)}">
    <span id="a" style="display:inline-block;padding:6px 10px;background:#fff;font:20px monospace">#### #### #### ####</span></body></html>`, { pubblico: true });
  const carta = testServer.html(`<!doctype html><html><body style="margin:0;background:#fff">
    <input id="n" autocomplete="cc-number" style="width:300px;font-size:20px;border:0;outline:0;caret-color:transparent">
    <script>document.getElementById('n').addEventListener('input', (e) => { parent.frames[2].document.getElementById('a').textContent = e.target.value; });</script></body></html>`, { pubblico: true });
  const cornice = (id, src, h) => `<div><iframe id="${id}" src="${src}" style="width:340px;height:${h}px;border:0"></iframe></div>`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Cassa</title></head><body>
    ${cornice('accesso', accesso, 80)}${cornice('carta', carta, 40)}${cornice('anteprima', anteprima, 60)}</body></html>`);
  await superaAvviso(app, { obbligatorio: false });
  await reteFinta(app);
  const k = page.frameLocator('#accesso').locator('#k');
  const n = page.frameLocator('#carta').locator('#n');
  const a = page.frameLocator('#anteprima').locator('#a');
  const foto = [];
  for (const [password, numero] of [['Gatto.Rosso.77', '4111 1111 1111 1111'], ['Cane!Blu!4242', '5500 0000 0000 0004']]) {
    await k.evaluate((el) => { el.type = 'password'; el.value = ''; });
    await k.click();
    await page.keyboard.type(password, { delay: 60 });
    await k.evaluate((el) => { el.type = 'text'; });
    await n.fill(numero);
    await expect(a).toHaveText(numero);
    foto.push(await schermataDi(app, page, `Il pagamento non parte (${numero.slice(0, 4)})`));
  }
  for (const [chi, cosa] of [[k, 'la password resa visibile'], [n, 'il numero della carta'], [a, 'il numero ripetuto nell’anteprima']]) {
    expect(await pixelDiversi(page, foto, dentro(await chi.boundingBox())), `${cosa} si legge nello screenshot del feedback`).toBe(0);
  }
  const f = await page.locator('#accesso').boundingBox();
  expect(await quota(page, foto[0], { left: f.x + 150, top: f.y + 3, width: 180, height: 22 }, ROSA), 'il resto del riquadro si deve vedere').toBeGreaterThan(0.9);
});

// Dove il segreto si sa che c'è ma non in che punto (riquadro ruotato, o che coi suoi script vietati non si fa
// ritrovare) esce coperto tutto il riquadro; ruotato e senza niente di riservato resta in vista.
test('#2116.3: un contenuto ruotato si vede finché non ripete la carta, e uno coi suoi script vietati che la mostra esce grigio', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const girato = testServer.html(`<!doctype html><body style="margin:0;background:${tinta(ROSA)}"><b id="a">Anteprima</b></body>`);
  const vietato = testServer.html(`<!doctype html><body style="margin:0;background:${tinta(ROSA)}"><input autocomplete="cc-number" value="4111 1111 1111 1111"></body>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Cassa</title></head><body>
    <iframe id="girato" src="${girato}" style="width:300px;height:100px;border:0;margin:60px;transform:rotate(10deg)"></iframe>
    <iframe id="vietato" sandbox src="${vietato}" style="width:300px;height:100px;border:0"></iframe>
    <p><label for="c">Numero della carta</label> <input id="c" autocomplete="cc-number"></p></body></html>`);
  await superaAvviso(app, { obbligatorio: false });
  await reteFinta(app);
  const g = await page.locator('#girato').boundingBox();
  const centro = { left: g.x + g.width / 2 - 60, top: g.y + g.height / 2 - 15, width: 120, height: 30 };
  // Con un riquadro che non si riesce a coprire nel punto giusto tornano grigi tutti: quello ruotato si guarda da solo.
  let foto = await schermataDi(app, page, 'La cassa non va (1)');
  expect(await quota(page, foto, dentro(await page.locator('#vietato').boundingBox()), GRIGIO), 'la carta nel riquadro coi suoi script vietati è scoperta').toBe(1);
  await page.locator('#vietato').evaluate((el) => el.remove());
  foto = await schermataDi(app, page, 'La cassa non va (2)');
  expect(await quota(page, foto, centro, ROSA), 'il contenuto ruotato non si vede').toBeGreaterThan(0.9);
  await page.fill('#c', '5500 0000 0000 0004');
  await page.frameLocator('#girato').locator('#a').evaluate((el) => { el.textContent = '5500 0000 0000 0004'; });
  foto = await schermataDi(app, page, 'La cassa non va (3)');
  expect(await quota(page, foto, centro, GRIGIO), 'il numero ripetuto nel contenuto ruotato è scoperto').toBe(1);
});

// Un riquadro piantato non dice se dentro c'è una password: resta grigio, e la foto parte lo stesso.
test('#2116.3: un contenuto di un altro sito che non risponde esce grigio e lo screenshot parte', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const piantato = testServer.html(`<!doctype html><body style="margin:0;background:${tinta(ROSA)}">Mappa
    <script>setTimeout(() => { for (;;); }, 2500)</script></body>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Dove siamo</title></head><body>
    <h1>Dove siamo</h1><iframe id="f" src="${piantato}" style="width:300px;height:200px;border:0"></iframe></body></html>`);
  await reteFinta(app);
  await new Promise((r) => setTimeout(r, 3500));
  const foto = await schermataDi(app, page, 'La mappa si blocca');
  expect(await quota(page, foto, dentro(await page.locator('#f').boundingBox()), GRIGIO), 'il riquadro che non risponde è rimasto scoperto').toBe(1);
});

// Dalle pagine di Filo (la home) la foto passa per la stessa copertura: se la misura non riuscisse lì, non partirebbe.
test('dalla home di Filo lo screenshot vero del feedback parte e mostra la pagina', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://newtab')), { timeout: 10_000 }).toBe(true);
  const home = app.windows().find((w) => w.url().startsWith('filo://newtab'));
  await home.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  await reteFinta(app);
  await home.evaluate(() => window.SN_FEEDBACK_UI.open());
  await expect(home.locator('.sn-fb-modal')).toBeVisible();
  await home.locator('.sn-fb-text').fill('La home non carica le scorciatoie');
  await home.locator('.sn-fb-clear').click();
  await home.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(1);
  const img = await app.evaluate(() => globalThis.__rete.payload[0].images.map((x) => ({ name: x.name, dataUrl: x.dataUrl })));
  expect(img, 'lo screenshot della home deve partire').toHaveLength(1);
  expect(img[0].name).toBe('schermata annotata');
  const colori = await home.evaluate(async (url) => {
    const byte = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([byte]));
    const cv = document.createElement('canvas');
    cv.width = bmp.width; cv.height = bmp.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    const visti = new Set();
    for (let i = 0; i < d.length; i += 16) visti.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return visti.size;
  }, img[0].dataUrl);
  expect(colori, 'nello screenshot si deve vedere la home').toBeGreaterThan(20);
});

// Una pagina piantata non dice dove stanno i suoi campi: la foto resta fuori, ma il motivo detto è quello vero.
test('su una pagina bloccata senza campi riservati il feedback non dice che ce n’è uno', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><meta charset="utf-8"><title>Notizie</title></head>'
    + '<body><h1>Notizie</h1><p>Un articolo qualunque, nessun modulo.</p></body></html>');
  await reteFinta(app);
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  await strato.locator('.sn-fb-text').fill('La pagina si è bloccata');
  await strato.locator('.sn-fb-clear').click();
  page.evaluate(() => { const fine = Date.now() + 8000; while (Date.now() < fine); }).catch(() => {});
  await new Promise((r) => setTimeout(r, 200));
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 20_000 }).toBe(1);
  const avviso = strato.locator('.sn-toast').filter({ hasText: 'Feedback inviato' });
  await expect(avviso).toHaveCount(1, { timeout: 8_000 });
  const testo = await avviso.textContent();
  expect(await app.evaluate(() => globalThis.__rete.payload[0].images.length), 'la foto senza copertura non deve partire').toBe(0);
  expect(testo).not.toMatch(/campo riservato/);
  expect(testo).toContain('la pagina non ha risposto in tempo');
});
