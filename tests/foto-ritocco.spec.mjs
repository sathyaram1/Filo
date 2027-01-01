// #3489 — una foto aperta coi suoi strumenti: file del computer, cattura, home, Editor, un sito. Foto vere.
// La logica pura sta in tests/unit/fotoModifiche.test.mjs e tests/unit/fotoUscita.test.mjs.

import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { fotoInRisposta } from './helpers/chatImmagini.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { livelloPrivacy } from './helpers/privacy.mjs';

const require = createRequire(import.meta.url);
require('../src/shared/fotoMetadati.js');
const META = globalThis.SN_FOTO_METADATI;
const SHOTS = 'tests/.shots';
const MARCHI = join(process.cwd(), 'tests', 'fixtures', 'marchi');
const NERO = [0x11, 0x11, 0x11];

async function premi(app, key, modifiers = []) {
  await app.evaluate(({ BrowserWindow }, { key, modifiers }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const wc = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId).view.webContents;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
  }, { key, modifiers });
}
const strumento = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
const barraAperta = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
async function barra(p) {
  if (!await barraAperta(p)) await p.locator('.pd-striscia').click();
  await expect.poll(() => barraAperta(p)).toBe(true);
}
const usa = async (p, id, opz) => { await barra(p); await strumento(p, id).click(opz); };
const voce = (p, nome) => p.locator(`.fc-box button[aria-label="${nome}"]`);
const proposta = (p, nome) => p.locator('.fp-proposte .fp-proposta', { hasText: nome });
const stato = (p) => p.evaluate(() => { const s = window.SN_FOTO_RITOCCO.attiva(); return s ? s.stato() : null; });
const pronta = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
const ferma = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO.attiva()?.ferma()), { timeout: 20_000 }).toBe(true);
async function tira(p, da, a) {
  await p.mouse.move(...da); await p.mouse.down(); await p.mouse.move(...a, { steps: 6 }); await p.mouse.up();
}
const cartella = () => { const d = join(cartellaTemporanea('foto-'), 'cantiere'); mkdirSync(d, { recursive: true }); return d; };

const lettori = (app) => app.windows().filter((w) => w.url().includes('foto.html?f='));
async function lettoreNuovo(app, prima, apri) {
  await apri();
  await expect.poll(() => lettori(app).filter((w) => !prima.includes(w)).length, { timeout: 20_000 }).toBe(1);
  const p = lettori(app).find((w) => !prima.includes(w));
  await pronta(p);
  return p;
}
// Come lo aprono «Apri con» e il percorso in chat.
const apriFoto = (app, file) => lettoreNuovo(app, lettori(app), () => app.evaluate(({ BrowserWindow }, url) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true });
}, pathToFileURL(file).href));

// La foto negli appunti: le misure e il colore a un punto dato in frazioni.
const negliAppunti = (app, punto = [0.5, 0.5]) => app.evaluate(async ({ clipboard, nativeImage }, [fx, fy]) => {
  for (const v of await clipboard.read()) {
    if (!v.types.includes('image/png')) continue;
    const im = nativeImage.createFromBuffer(Buffer.from(await (await v.getType('image/png')).arrayBuffer()));
    const { width, height } = im.getSize();
    const i = (Math.floor(fy * height) * width + Math.floor(fx * width)) * 4;
    return { misure: [width, height], colore: [...im.toBitmap().subarray(i, i + 3)] };
  }
  return null;
}, punto);
const copiaNegliAppunti = (app, file) => app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, f) => {
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromPath(f).toPNG()], { type: 'image/png' }) })]);
}, file);

// La posizione scritta solo nell'XMP, come la lascia un programma di fotoritocco.
function conPosizioneNelRacconto(jpg) {
  const xmp = Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="45,27.8520N" exif:GPSLongitude="9,11.4000E"/></rdf:RDF></x:xmpmeta>', 'latin1');
  return Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xe1, (xmp.length + 2) >> 8, (xmp.length + 2) & 255]), xmp, jpg.subarray(2)]);
}

// Un modello finto per chi cerca i dati (`dati`) e per chi modifica a parole (`strumenti`): una risposta per chiamata.
// Le chiamate per i dati si contano in `__cercati`.
async function modello(app, risposte) {
  await app.evaluate(async (_e, risposte) => {
    globalThis.__cercati = 0;
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: { ...T.registry },
      models: { ...T.models, [globalThis.SN_CONST.ACTIONS.TRANSCRIBE_IMAGE]: Object.keys(T.registry)[0] },
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const sis = String(messages[0].content);
      const chi = /trovi i dati personali/.test(sis) ? 'dati' : /modifichi una foto/.test(sis) ? 'strumenti' : 'altro';
      if (chi === 'dati') globalThis.__cercati += 1;
      const r = (risposte[chi] || []).shift();
      return { text: r ? JSON.stringify(r) : '{}', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, risposte);
}

const GESTIONALE = `<!doctype html><title>Fattura</title><style>body{font:16px sans-serif;margin:30px}td{padding:8px 18px;border:1px solid #ccc}</style>
<h1>Fattura 2026/1184</h1><p>Paziente: Lucia Ferrandi</p>
<table><tr><td>Codice fiscale</td><td>FRRLCU85M41H501Z</td></tr><tr><td>Telefono</td><td>+39 347 555 0142</td></tr>
<tr><td>IBAN</td><td><span>IT60</span> <span>X054</span> <span>2811</span> <b>1010</b> <span>0000</span> <span>0123</span> <span id="iban">456</span></td></tr><tr><td>Totale</td><td>1.240,00 €</td></tr></table>
<iframe width="600" height="80" srcdoc="<p style='font:16px sans-serif'>Scrivi a <span id='email'>lucia.ferrandi@example.it</span></p>"></iframe>`;

test('cattura: dall\'avviso agli strumenti, i dati si coprono con un clic e negli appunti non si leggono più; a parole Filo usa gli stessi strumenti', async ({ app, openTab, testServer, avvisi }) => {
  test.setTimeout(150_000);
  await modello(app, {
    dati: [{ dati: [] }],
    strumenti: [{ passi: [{ fai: 'segna', forma: 'freccia', da: [600, 700], a: [330, 480], testo: 'Totale sbagliato' }], risposta: 'Ho indicato il totale.', ancora: false }],
  });
  const page = await testServer.openReady(openTab, GESTIONALE);
  // L'ultimo pezzo di un IBAN scritto a gruppi, e un'email dentro un riquadro incorporato.
  const punti = await page.evaluate(() => {
    const f = document.querySelector('iframe');
    const c = f.getBoundingClientRect();
    return [[document.getElementById('iban'), 0, 0], [f.contentDocument.getElementById('email'), c.left + f.clientLeft, c.top + f.clientTop]]
      .map(([e, x, y]) => { const r = e.getBoundingClientRect(); return [(x + r.left + r.width / 2) / innerWidth, (y + r.top + r.height / 2) / innerHeight]; });
  });
  await expect.poll(async () => {
    await page.mouse.click(5, 5);
    return app.evaluate(({ BrowserWindow }) => {
      const tab = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.title === 'Fattura');
      return tab.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: '(async () => { await SN_ACTIONS.takeScreenshot(); return true; })()' }], true);
    });
  }, { timeout: 20_000 }).toBe(true);
  const vista = await avvisi();
  const modifica = vista.locator('.shell-notif-action', { hasText: 'Modifica' });
  await expect(modifica).toBeVisible({ timeout: 15_000 });
  await vista.locator('.shell-notif', { hasText: 'Scaricato' }).screenshot({ path: `${SHOTS}/foto-cattura-avviso.png` });
  const p = await lettoreNuovo(app, [], () => modifica.click());

  await expect(proposta(p, 'Copri')).toHaveText('Copri 4 dati', { timeout: 10_000 });
  await proposta(p, 'Copri').click();
  await expect(p.locator('.fp-coperti')).toContainText('codice fiscale');
  await expect(p.locator('.fp-coperti')).toContainText('IBAN');
  await ferma(p);
  await p.screenshot({ path: `${SHOTS}/foto-cattura-coperta.png` });
  // La cattura era già negli appunti coi dati in chiaro: ci va da sola la versione coperta.
  for (const punto of punti) await expect.poll(async () => (await negliAppunti(app, punto))?.colore, { timeout: 10_000 }).toEqual(NERO);

  await p.locator('.fp-campo').fill('metti una freccia sul totale');
  await p.keyboard.press('Enter');
  await expect(p.locator('.fp-passo')).toHaveCount(1, { timeout: 10_000 });
  await expect(p.locator('.fp-testo')).toHaveText('Ho indicato il totale.');
  expect((await stato(p)).segni).toHaveLength(1);
  await p.screenshot({ path: `${SHOTS}/foto-cattura-parole.png` });
  await p.locator('.fp-passo').click({ button: 'right' });
  await p.locator('.fc-box button').first().click();
  await expect.poll(async () => (await stato(p)).segni.length).toBe(0);
  expect((await stato(p)).coperture.length, 'togliere un passo di Filo non scopre i dati').toBeGreaterThan(2);
});

test('privacy: la foto di un documento va a un modello da sola solo con «Tutto in anticipo»; con gli altri livelli aspetta il clic', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await modello(app, { dati: [null, null, { dati: [{ tipo: 'nome', x1: 100, y1: 100, x2: 300, y2: 140 }] }] });
  const banco = await openTab('filo://foto/foto.html');
  // Ogni foto è diversa: di una uguale la risposta è già da parte, e non si contano richieste.
  const verbale = (di) => banco.evaluate((di) => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 900;
    const x = c.getContext('2d');
    x.fillStyle = '#f4f2ea'; x.fillRect(0, 0, 1200, 900);
    x.fillStyle = '#222'; x.font = '26px sans-serif';
    for (let i = 0; i < 18; i++) x.fillText(`Verbale di ${di}, il sottoscritto dichiara di aver ricevuto`, 80, 80 + i * 44);
    return c.toDataURL('image/png').split(',')[1];
  }, di);
  const dir = cartella();
  const apri = async (livello) => {
    await livelloPrivacy(app, livello);
    writeFileSync(join(dir, `${livello}.png`), Buffer.from(await verbale(livello), 'base64'));
    return apriFoto(app, join(dir, `${livello}.png`));
  };
  const cercati = () => app.evaluate(() => globalThis.__cercati);
  let p;
  for (const livello of ['sempre', 'delicate']) {
    p = await apri(livello);
    await expect(proposta(p, 'Cerca dati da coprire')).toBeVisible({ timeout: 15_000 });
    await p.waitForTimeout(1000);
    expect(await cercati(), `«${livello}»: niente parte senza il clic`).toBe(0);
  }
  await proposta(p, 'Cerca dati da coprire').click();
  await expect.poll(cercati).toBe(1);
  p = await apri('anticipo');
  await expect.poll(cercati, { timeout: 15_000 }).toBe(2);
  // Una risposta che non si legge non chiude la strada: il clic la richiede, e i dati si coprono.
  await proposta(p, 'Cerca dati da coprire').click({ timeout: 10_000 });
  await expect(proposta(p, 'Copri')).toBeVisible({ timeout: 10_000 });
});

test('foto del telefono storta e pesante: le proposte la portano nel limite del sito, senza posizione, e l\'originale resta identico; una dritta non ne ha', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await modello(app, {});
  const dir = cartella();
  const banco = await openTab('filo://foto/foto.html');
  // Una foto vera su un foglio dritto, inclinata di 4 gradi e scurita, a 12 megapixel.
  const b64 = await banco.evaluate(async (b) => {
    const bm = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b}`)).blob());
    const c = document.createElement('canvas'); c.width = 4000; c.height = 3000;
    const x = c.getContext('2d');
    x.fillStyle = '#3a3835'; x.fillRect(0, 0, 4000, 3000);
    x.translate(2000, 1500); x.rotate(4 * Math.PI / 180);
    x.fillStyle = '#8a877f'; x.fillRect(-1500, -1100, 3000, 2200);
    x.drawImage(bm, -1300, -950, 2600, 1900);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = '#4a4a4a'; x.fillRect(0, 0, 4000, 3000);
    const d = x.getImageData(0, 0, 4000, 3000);
    for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * 14; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
    x.putImageData(d, 0, 0);
    return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  }, readFileSync(join(MARCHI, 'foto-caffe.jpg')).toString('base64'));
  const originale = Buffer.from(META.riscrivi(Buffer.from(b64, 'base64'), { gps: { lat: 45.4642, lon: 9.19 }, data: '2026:12:20 10:00:00' }));
  expect(META.leggi(originale).gps.lat).toBeCloseTo(45.4642, 3);
  writeFileSync(join(dir, 'caldaia.jpg'), originale);
  copyFileSync(join(MARCHI, 'foto-astronauta.jpg'), join(dir, 'dritta.jpg'));

  await testServer.openReady(openTab, '<!doctype html><title>Portale</title><h1>Carica le foto</h1><form><label>Foto dell\'impianto (JPG, massimo 2 MB) <input type="file" name="f"></label></form>');
  const p = await apriFoto(app, join(dir, 'caldaia.jpg'));
  await expect(proposta(p, 'Riduci a 2 MB')).toBeVisible({ timeout: 10_000 });
  await expect(proposta(p, 'Raddrizza')).toBeVisible();
  await p.screenshot({ path: `${SHOTS}/foto-telefono-proposte.png` });
  for (const n of ['Raddrizza', 'Taglia i bordi', 'Schiarisci', 'Riduci a 2 MB']) {
    await proposta(p, n).click({ timeout: 10_000 });
    await expect(proposta(p, 'Annulla')).toHaveCount(1);
    await p.mouse.move(300, 300);
  }
  await ferma(p);
  expect(Math.abs((await stato(p)).angolo + 4), 'l\'inclinazione misurata').toBeLessThan(0.6);
  const copia = join(dir, 'caldaia - modificata.jpg');
  await expect.poll(() => (existsSync(copia) ? readFileSync(copia).length : Infinity), { timeout: 20_000 }).toBeLessThan(2e6);
  expect(META.leggi(readFileSync(copia)).gps, 'la copia non dice dove è stata scattata').toBeUndefined();
  expect(readFileSync(join(dir, 'caldaia.jpg')).equals(originale), 'l\'originale non cambia').toBe(true);
  await p.screenshot({ path: `${SHOTS}/foto-telefono-corretta.png` });

  // I cursori seguono la mano: dal movimento al disegno, su 12 megapixel.
  await usa(p, 'dati');
  await expect(p.locator('.fa-dati')).toContainText('20 dicembre 2026');
  await p.locator('.gp-torna').click();
  const cursore = p.locator('.fa-riga input').first();
  const c = await cursore.boundingBox();
  await cursore.evaluate((el) => {
    window.__tempi = [];
    el.addEventListener('input', () => {
      const t0 = performance.now();
      requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = () => window.__tempi.push(performance.now() - t0); ch.port2.postMessage(0); });
    });
  });
  await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await p.mouse.down();
  for (let i = 0; i < 60; i++) { await p.mouse.move(c.x + c.width / 2 + 40 * Math.sin(i / 8), c.y + 5); await p.waitForTimeout(16); }
  await p.mouse.up();
  const tempi = await p.evaluate(() => window.__tempi.slice().sort((a, b) => a - b));
  const p95 = tempi[Math.floor(tempi.length * 0.95)];
  console.log(`[3489] cursore su 12 megapixel: ${tempi.length} passi, metà entro ${Math.round(tempi[tempi.length >> 1])} ms, 95% entro ${Math.round(p95)} ms`);
  expect(tempi.length).toBeGreaterThan(20);
  expect(p95).toBeLessThan(50);

  const q = await apriFoto(app, join(dir, 'dritta.jpg'));
  await q.waitForTimeout(2500);
  await expect(q.locator('.fp-proposte .fp-proposta')).toHaveCount(0);
});

test('file del computer: la copia accanto nasce e sparisce coi passi, riaprendola si riprende; «Sostituisci l\'originale» si annulla', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await openTab('filo://newtab/');
  const dir = cartella();
  copyFileSync(join(MARCHI, 'foto-razzo.jpg'), join(dir, 'razzo.jpg'));
  const prima = readFileSync(join(dir, 'razzo.jpg'));
  const file = () => readdirSync(dir).sort();
  const p = await apriFoto(app, join(dir, 'razzo.jpg'));
  // Torri riprese dal basso convergono: la foto è dritta e non si propone di girarla.
  await expect(proposta(p, 'Schiarisci')).toBeVisible({ timeout: 10_000 });
  await expect(proposta(p, 'Raddrizza')).toHaveCount(0);
  const b = await p.locator('#foto').boundingBox();
  await usa(p, 'copri');
  await tira(p, [b.x + b.width * 0.3, b.y + b.height * 0.3], [b.x + b.width * 0.5, b.y + b.height * 0.4]);
  await expect.poll(file, { timeout: 15_000 }).toEqual(['razzo - coperta.jpg', 'razzo.jpg']);
  await p.keyboard.press('Escape');
  await usa(p, 'copia');
  await expect.poll(async () => (await negliAppunti(app, [0.4, 0.35]))?.colore).toEqual(NERO);
  // Trascinata fuori, la foto porta il file coperto.
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__usciti = [];
    for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) { const wc = t.view?.webContents; if (wc) wc.startDrag = (i) => { globalThis.__usciti.push(i.file); }; }
  });
  await tira(p, [b.x + b.width * 0.3, b.y + b.height * 0.7], [b.x + 20, b.y + b.height * 0.9]);
  await expect.poll(() => app.evaluate(() => globalThis.__usciti)).toEqual([expect.stringMatching(/razzo - coperta\.jpg$/)]);

  await premi(app, 'Z', ['control']);
  await expect.poll(file, { timeout: 15_000 }).toEqual(['razzo.jpg']);
  await premi(app, 'Y', ['control']);
  await expect.poll(file, { timeout: 15_000 }).toEqual(['razzo - coperta.jpg', 'razzo.jpg']);
  await ferma(p);
  // Coperta un'altra zona e chiusa subito la scheda: la copia sul disco ha anche quella.
  await usa(p, 'copri');
  await tira(p, [b.x + b.width * 0.6, b.y + b.height * 0.6], [b.x + b.width * 0.8, b.y + b.height * 0.8]);
  await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.closeTab(t.activeId); });
  await expect.poll(() => lettori(app).length, { timeout: 10_000 }).toBe(0);
  const coloreSuDisco = await app.evaluate(({ nativeImage }, f) => {
    const im = nativeImage.createFromPath(f);
    const { width, height } = im.getSize();
    const i = (Math.floor(0.7 * height) * width + Math.floor(0.7 * width)) * 4;
    return [...im.toBitmap().subarray(i, i + 3)];
  }, join(dir, 'razzo - coperta.jpg'));
  expect(Math.max(...coloreSuDisco), 'la seconda copertura è nella copia').toBeLessThan(30);

  // Aperta la copia si ritrovano la foto intera e i suoi passi, non una foto già nera.
  const q = await apriFoto(app, join(dir, 'razzo - coperta.jpg'));
  expect((await stato(q)).coperture).toHaveLength(2);
  await usa(q, 'copia', { button: 'right' });
  await voce(q, 'Sostituisci l\'originale').click();
  await expect.poll(() => !existsSync(join(dir, 'razzo.jpg')) || readFileSync(join(dir, 'razzo.jpg')).equals(prima), { timeout: 15_000 }).toBe(false);
  await q.locator('.sn-msg-rimedio').click();
  await expect.poll(() => existsSync(join(dir, 'razzo.jpg')) && readFileSync(join(dir, 'razzo.jpg')).equals(prima), { timeout: 15_000 }).toBe(true);
});

test('home: una foto della chat si apre coi suoi strumenti, la si gira anche a parole, Ctrl+Z la rimette e Esc la chiude', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await imgs.first().click();
  await pronta(page);
  await usa(page, 'ruota');
  await ferma(page);
  await usa(page, 'copia');
  await expect.poll(async () => (await negliAppunti(app))?.misure).toEqual([220, 320]);
  await page.screenshot({ path: `${SHOTS}/foto-home.png` });
  await premi(app, 'Z', ['control']);
  await expect.poll(async () => (await stato(page)).rot).toBe(0);
  // Esc chiude una cosa alla volta: la barra, poi la foto.
  await page.keyboard.press('Escape');
  await expect.poll(() => barraAperta(page)).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox.open')).toHaveCount(0);

  // «gira la foto» in chat: si apre l'ultima foto e lo fa lì.
  await modello(app, { strumenti: [{ passi: [{ fai: 'ruota', gradi: 90 }], risposta: 'Girata.', ancora: false }] });
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', operazione: 'foto', richiesta: 'gira la foto' }));
  await expect(page.locator('#lightbox.open')).toHaveCount(1);
  await expect(page.locator('.fp-passo')).toHaveCount(1, { timeout: 10_000 });
  expect((await stato(page)).rot).not.toBe(0);
});

test('Editor: la foto incollata si segna e si ritaglia sul posto; Ctrl+Z annulla prima il testo scritto dopo, poi il ritocco; riaperto, il documento ha la modificata e i suoi passi', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForFunction(() => document.querySelector('.pd-elemento[data-elemento="word-count"]'));
  await ed.click('#doc');
  await ed.keyboard.type('Il reperto: ');
  await copiaNegliAppunti(app, join(MARCHI, 'foto-caffe.jpg'));
  await premi(app, 'V', ['control']);
  const foto = ed.locator('#doc img');
  await expect(foto).toHaveCount(1);
  const largo = () => foto.evaluate(async (x) => { await x.decode().catch(() => {}); return x.naturalWidth; });
  const intera = await largo();
  await foto.click();
  await pronta(ed);
  const b = await foto.boundingBox();
  await usa(ed, 'segna');
  await expect(ed.locator('.pd-pannello')).toHaveCount(1);
  await tira(ed, [b.x + 60, b.y + 60], [b.x + 200, b.y + 150]);
  await ed.keyboard.type('punto A');
  await ed.keyboard.press('Enter');
  await ferma(ed);
  const punta = (await stato(ed)).segni[0].p;
  await usa(ed, 'ritaglia');
  await expect(ed.locator('.fr-m-se')).toBeVisible();
  const se = await ed.locator('.fr-m-se').boundingBox();
  await tira(ed, [se.x + 7, se.y + 7], [se.x - 100, se.y - 50]);
  await ed.keyboard.press('Enter');
  await ferma(ed);
  await expect.poll(largo).toBeLessThan(intera - 20);
  expect((await stato(ed)).segni[0], 'il segno resta attaccato al suo punto').toMatchObject({ testo: 'punto A', p: punta });
  await ed.screenshot({ path: `${SHOTS}/foto-editor.png` });

  await ed.locator('#doc').click({ position: { x: 5, y: 5 } });
  await ed.keyboard.press('Control+End');
  await ed.keyboard.insertText(' Fine.');
  const tagliata = await largo();
  await premi(app, 'Z', ['control']);
  await expect(ed.locator('#doc')).not.toContainText('Fine.');
  expect(await largo()).toBe(tagliata);
  await premi(app, 'Z', ['control']);
  await expect.poll(largo).toBe(intera);
  await premi(app, 'Y', ['control']);
  await expect.poll(largo).toBe(tagliata);

  await expect.poll(() => ed.evaluate(() => document.getElementById('saveState').textContent), { timeout: 10_000 }).not.toBe('Non salvato');
  await ed.reload();
  await expect(foto).toHaveCount(1);
  expect(await largo()).toBe(tagliata);
  await foto.click();
  await pronta(ed);
  expect((await stato(ed)).segni).toHaveLength(1);

  // Coperta e lasciata subito: riaperto, il documento mostra la foto coperta.
  const c = await foto.boundingBox();
  await usa(ed, 'copri');
  await tira(ed, [c.x + c.width * 0.4, c.y + c.height * 0.4], [c.x + c.width * 0.6, c.y + c.height * 0.6]);
  await ed.reload();
  await expect.poll(() => foto.evaluate(async (x) => {
    await x.decode().catch(() => {});
    const t = document.createElement('canvas'); t.width = x.naturalWidth; t.height = x.naturalHeight;
    const k = t.getContext('2d'); k.drawImage(x, 0, 0);
    return Math.max(...k.getImageData(t.width >> 1, t.height >> 1, 1, 1).data.slice(0, 3));
  }), { timeout: 15_000 }).toBeLessThan(30);
});

test('un sito: tasto destro su un\'immagine → «Modifica la foto» la apre in una scheda; la copia salvata è la modificata', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const src = testServer.asset(conPosizioneNelRacconto(readFileSync(join(MARCHI, 'foto-gatto.jpg'))), 'image/jpeg');
  const sito = await testServer.openReady(openTab, `<title>Gita</title><p>La gita</p><img id="f" src="${src}" alt="Gita al lago" width="300">`);
  await sito.waitForFunction(() => document.getElementById('f').complete);
  const [w, h] = await sito.evaluate(() => { const f = document.getElementById('f'); return [f.naturalWidth, f.naturalHeight]; });
  await sito.locator('#f').click({ button: 'right' });
  await menuDi(sito).scegli('Modifica la foto');
  const foto = await aspettaFinestra(app, (x) => x.url().startsWith('filo://foto/'), 'la pagina delle foto non si è aperta');
  await pronta(foto);
  await expect.poll(() => foto.title()).toBe('Gita al lago');
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const scaricati = () => (existsSync(dir) ? readdirSync(dir) : []);
  // Anche non toccata, salvata dal tasto destro non dice dove è stata scattata.
  const prima = scaricati();
  await foto.locator('#foto').click({ button: 'right', position: { x: 20, y: 20 } });
  await menuDi(foto).scegli('Salva immagine come');
  const nuovi = () => scaricati().filter((f) => !prima.includes(f)).map((f) => readFileSync(join(dir, f)));
  await expect.poll(() => nuovi().map((b) => b.length > 1000 && b.subarray(-2).toString('hex') === 'ffd9'), { timeout: 15_000 }).toEqual([true]);
  expect(nuovi()[0].includes('GPSLatitude')).toBe(false);
  await usa(foto, 'ruota');
  await ferma(foto);
  await usa(foto, 'copia', { button: 'right' });
  await voce(foto, 'Salva una copia').click();
  await expect.poll(() => (existsSync(dir) ? readdirSync(dir).filter((f) => /modificata/.test(f)) : []), { timeout: 15_000 }).toEqual(['Gita al lago - modificata.jpg']);
  const salvata = await app.evaluate(({ nativeImage }, p) => nativeImage.createFromPath(p).getSize(), join(dir, 'Gita al lago - modificata.jpg'));
  expect(salvata).toEqual({ width: h, height: w });

  // Ricaricata, la pagina ritrova la foto; senza un gettone valido lo dice.
  await foto.reload();
  await pronta(foto);
  await foto.goto('filo://foto/foto.html#nessuno');
  await foto.reload();
  await expect(foto.locator('#assente')).toBeVisible();
  await expect(foto.locator('.pd-striscia')).toBeHidden();
});
