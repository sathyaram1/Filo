// #2084 — una linguetta trascinata segue il puntatore, e fuori dalla fila si lascia in un campo di testo o in una chat;
// #2085 — lasciata nella chat della home diventa un gettone con anteprima, e Filo ne legge la pagina.
// Il trascinamento passa dal mouse vero della barra (CDP): eventi veri, cattura del puntatore compresa.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';
import { turnoDellAiuto } from './helpers/turniDellAiuto.mjs';
import * as Gesti from './helpers/gestiVeri.mjs';

const SHOTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '.shots');
const scatta = async (page, nome) => {
  try { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `scheda-trascinata-${nome}.png`) }); } catch (_) {}
};

const schede = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs);
const ordine = async (shell) => (await schede(shell)).map((t) => t.id);
const attiva = (shell, id) => shell.evaluate((i) => window.filoShell.tabs.activate(i), id);

async function linguetta(shell, id) {
  return shell.evaluate((i) => {
    const r = document.querySelector(`.tab[data-id="${i}"]`).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, right: r.right };
  }, id);
}

// Il punto di un elemento della scheda davanti, nei px della barra.
async function puntoInPagina(app, page, selettore) {
  const r = await page.locator(selettore).first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { x: b.left + Math.min(24, b.width / 2), y: b.top + b.height / 2 };
  });
  const v = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !x._filoIncognito);
    const tm = w._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    return { b: t.view.getBounds(), z: t.view.webContents.getZoomFactor() || 1, zs: w.webContents.getZoomFactor() || 1 };
  });
  return { x: (v.b.x + r.x * v.z) / v.zs, y: (v.b.y + r.y * v.z) / v.zs };
}

async function prendi(shell, da) {
  await shell.mouse.move(da.x, da.y);
  await shell.mouse.down();
  await shell.mouse.move(da.x + 8, da.y, { steps: 2 });
}

async function idPerUrl(shell, url) {
  return (await schede(shell)).find((t) => t.url === url)?.id;
}

// Il punto di un elemento dell'Aiuto nello strato sopra la scheda davanti, nei px della barra.
async function puntoNelloStrato(app, aiuto, selettore) {
  const r = await aiuto.locator(selettore).first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { x: b.left + Math.min(24, b.width / 2), y: b.top + b.height / 2 };
  });
  const v = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !x._filoIncognito);
    const tm = w._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    const s = tm.riquadri.strati.get(t.view.webContents);
    return { b: s.perIlVuoto.getBounds(), z: s.vista.webContents.getZoomFactor() || 1, zs: w.webContents.getZoomFactor() || 1 };
  });
  return { x: (v.b.x + r.x * v.z) / v.zs, y: (v.b.y + r.y * v.z) / v.zs };
}

const cartaVisibile = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w.webContents.getURL().includes('anteprima.html') && w.isVisible()));

test('#2084 la linguetta segue il puntatore e l\'ordine è quello del rilascio', async ({ shell, openTab, testServer }) => {
  await openTab(testServer.html('<title>Uno</title><p>uno'));
  await openTab(testServer.html('<title>Due</title><p>due'));
  await openTab(testServer.html('<title>Tre</title><p>tre'));
  const prima = await ordine(shell);
  expect(prima.length).toBeGreaterThanOrEqual(4);
  const mossa = prima[1];
  const da = await linguetta(shell, mossa);
  const ultima = await linguetta(shell, prima[prima.length - 1]);
  await prendi(shell, da);
  const x = ultima.left + (ultima.right - ultima.left) * 0.8;
  await shell.mouse.move(x, da.y, { steps: 8 });
  // A metà trascinamento: traslata, sotto il puntatore, e i nodi della barra non si sono spostati.
  const meta = await shell.evaluate((i) => {
    const el = document.querySelector(`.tab[data-id="${i}"]`);
    const r = el.getBoundingClientRect();
    return { t: getComputedStyle(el).transform, left: r.left, right: r.right, indice: [...el.parentElement.children].indexOf(el) };
  }, mossa);
  expect(meta.t).not.toBe('none');
  expect(meta.left).toBeLessThanOrEqual(x);
  expect(meta.right).toBeGreaterThanOrEqual(x);
  expect(meta.indice).toBe(1);
  await scatta(shell, 'a-meta');
  await shell.mouse.up();
  await expect.poll(async () => (await ordine(shell)).at(-1), { timeout: 8000 }).toBe(mossa);
  const dopo = await ordine(shell);
  expect([...dopo].sort()).toEqual([...prima].sort());
  // Al rilascio la linguetta si assesta: nessuna traslazione rimasta.
  await expect.poll(() => shell.evaluate((i) => getComputedStyle(document.querySelector(`.tab[data-id="${i}"]`)).transform, mossa),
    { timeout: 3000 }).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
});

test('#2084 lasciata sopra la pagina non cambia niente, e uscire e rientrare non interrompe', async ({ shell, openTab, testServer }) => {
  const errori = [];
  shell.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
  shell.on('pageerror', (e) => errori.push(String(e)));
  const pagina = await openTab(testServer.html('<title>Vuota</title><p style="margin:300px">niente qui'));
  await openTab(testServer.html('<title>Altra</title><p>altra'));
  const prima = await ordine(shell);
  const da = await linguetta(shell, prima[1]);
  // Giù sulla pagina, dove non c'è un campo: rilascio.
  await prendi(shell, da);
  await shell.mouse.move(da.x + 40, da.y + 260, { steps: 6 });
  await expect.poll(() => shell.evaluate((i) => document.querySelector(`.tab[data-id="${i}"]`).classList.contains('fuori'), prima[1])).toBe(true);
  await shell.mouse.up();
  await shell.waitForTimeout(400);
  expect(await ordine(shell)).toEqual(prima);
  expect(await pagina.evaluate(() => document.body.innerText.trim())).toBe('niente qui');
  expect(errori).toEqual([]);

  // Fuori dalla fila e di nuovo dentro, fino in fondo: il trascinamento prosegue e il rilascio riordina.
  const ultima = await linguetta(shell, prima.at(-1));
  await prendi(shell, da);
  await shell.mouse.move(da.x + 20, da.y + 200, { steps: 5 });
  await shell.mouse.move(ultima.right - 4, ultima.y, { steps: 6 });
  await expect.poll(() => shell.evaluate((i) => document.querySelector(`.tab[data-id="${i}"]`).classList.contains('dragging'), prima[1])).toBe(true);
  await shell.mouse.up();
  await expect.poll(async () => (await ordine(shell)).at(-1), { timeout: 8000 }).toBe(prima[1]);
});

test('#2084 lasciata su una textarea di un sito ci scrive titolo e indirizzo', async ({ app, shell, openTab, testServer }) => {
  const sorgenteUrl = testServer.html('<title>Ricetta del pane</title><p>farina');
  await openTab(sorgenteUrl);
  const campo = await openTab(testServer.html('<title>Modulo</title><textarea id="t" style="margin:80px;width:400px;height:120px">Guarda:</textarea>'));
  const sorgente = await idPerUrl(shell, sorgenteUrl);
  const verso = await puntoInPagina(app, campo, '#t');
  await prendi(shell, await linguetta(shell, sorgente));
  await shell.mouse.move(verso.x, verso.y, { steps: 8 });
  // La destinazione si illumina mentre ci si passa sopra.
  await expect.poll(() => campo.evaluate(() => !!document.querySelector('filo-luce')), { timeout: 5000 }).toBe(true);
  await shell.mouse.up();
  await expect.poll(() => campo.locator('#t').inputValue(), { timeout: 5000 }).toContain('Ricetta del pane');
  const valore = await campo.locator('#t').inputValue();
  expect(valore).toContain(sorgenteUrl);
  expect(valore.startsWith('Guarda:')).toBe(true);
});

test('#2085 una scheda lasciata nella chat della home: gettone, anteprima, lettura, Backspace e scheda chiusa', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html('<title>Articolo sulla Tesla</title><p>La Tesla Roadster è volata nello spazio nel 2018 su un Falcon Heavy.</p>');
  await openTab(url);
  const sorgente = await idPerUrl(shell, url);
  const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await attiva(shell, casa.id);
  const page = await home(app);

  const lascia = async () => {
    const verso = await puntoInPagina(app, page, '#input');
    await prendi(shell, await linguetta(shell, sorgente));
    await shell.mouse.move(verso.x, verso.y, { steps: 8 });
    await shell.mouse.up();
    await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1, { timeout: 5000 });
  };

  // (1) Il gettone, col titolo.
  await lascia();
  await expect(page.locator('#input')).toHaveValue(/⟦ Articolo sulla Tesla⟧/);
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toContainText('Articolo sulla Tesla');
  await scatta(page, 'gettone-nel-campo');

  // (2) Hover sul gettone: la carta dell'anteprima.
  const g = await page.locator('.sn-gettoni-fondo .sn-gettone').boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await expect.poll(() => cartaVisibile(app), { timeout: 5000 }).toBe(true);
  await page.mouse.move(5, 5);

  // (4) Backspace lo toglie intero.
  await page.locator('#input').focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace'); // lo spazio dopo il gettone
  await page.keyboard.press('Backspace');
  await expect(page.locator('#input')).not.toHaveValue(/⟦/);
  await expect(page.locator('.sn-gettoni-fondo')).toHaveCount(0);

  // (3) Invio: il modello riceve titolo, indirizzo e testo della pagina; il filo mostra il gettone.
  await page.locator('#input').fill('come ha fatto a volare?');
  await lascia();
  await modelloFinto(app, [{ text: 'Con un razzo.' }]);
  try {
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-user .sn-bolla-gettone')).toContainText('Articolo sulla Tesla', { timeout: 15_000 });
    await expect.poll(async () => JSON.stringify(await chiamateAlModello(app)), { timeout: 15_000 }).toContain('Falcon Heavy');
    const inviato = JSON.stringify(await chiamateAlModello(app));
    expect(inviato).toContain('Articolo sulla Tesla');
    expect(inviato).toContain(url);
    expect(inviato).toContain('PAGINA_WEB');
    await expect(page.locator('.dash-bubble-user').last()).toContainText('come ha fatto a volare?');
    await scatta(page, 'gettone-nel-filo');
  } finally { await ripristina(app); }

  // (5) Scheda chiusa: il gettone resta, l'hover dà la carta, il clic riapre l'indirizzo.
  await shell.evaluate((i) => window.filoShell.tabs.close(i), sorgente);
  await expect.poll(async () => !(await idPerUrl(shell, url)), { timeout: 5000 }).toBe(true);
  const b = page.locator('.dash-bubble-user .sn-bolla-gettone').last();
  await expect(b).toBeVisible();
  await page.mouse.move(5, 5);
  await expect.poll(() => cartaVisibile(app), { timeout: 5000 }).toBe(false);
  await b.hover();
  await expect.poll(() => cartaVisibile(app), { timeout: 5000 }).toBe(true);
  await b.click();
  await expect.poll(async () => {
    const tutte = await schede(shell);
    const riaperta = tutte.find((t) => t.url === url);
    const attivaOra = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
    return !!riaperta && riaperta.id === attivaOra;
  }, { timeout: 8000 }).toBe(true);
});

test('#2085 nell\'Aiuto sopra un sito: gettone nel campo, pagina letta all\'invio, gettone nella bolla', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html('<title>Articolo sulla Tesla</title><p>La Tesla Roadster è volata nello spazio nel 2018 su un Falcon Heavy.</p>');
  await openTab(url);
  const sorgente = await idPerUrl(shell, url);
  const sito = await openTab(testServer.html('<title>Un sito</title><p>un sito qualunque'));
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8000 });

  const verso = await puntoNelloStrato(app, aiuto, '.sn-sidebar-input textarea');
  await prendi(shell, await linguetta(shell, sorgente));
  await shell.mouse.move(verso.x, verso.y, { steps: 8 });
  await shell.mouse.up();
  await expect(aiuto.locator('.sn-gettoni-fondo .sn-gettone')).toContainText('Articolo sulla Tesla', { timeout: 5000 });
  // Il campo del sito sotto non ha ricevuto niente.
  expect(await sito.evaluate(() => document.body.innerText.trim())).toBe('un sito qualunque');

  await aiutoFinto(app);
  await aiuto.locator('.sn-sidebar-input textarea').focus();
  await aiuto.keyboard.press('End');
  await aiuto.keyboard.type('come ha fatto a volare?');
  await aiuto.keyboard.press('Enter');
  await expect(aiuto.locator('.sn-sidebar-msg-user .sn-bolla-gettone')).toContainText('Articolo sulla Tesla', { timeout: 15_000 });
  await expect.poll(() => app.evaluate(() => JSON.stringify(globalThis.__visti || [])), { timeout: 15_000 }).toContain('Falcon Heavy');
  await scatta(aiuto, 'gettone-aiuto');
});

// Una scheda lasciata nel campo della home dalla fila, con la home davanti: torna la Page della home e l'id della scheda.
async function gettoneNellaHome(app, shell, openTab, testServer, titolo = 'Articolo sulla Tesla') {
  const url = testServer.html(`<title>${titolo}</title><p>La Tesla Roadster è volata nello spazio su un Falcon Heavy.</p>`);
  await openTab(url);
  const sorgente = await idPerUrl(shell, url);
  const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await attiva(shell, casa.id);
  const page = await home(app);
  const verso = await puntoInPagina(app, page, '#input');
  await prendi(shell, await linguetta(shell, sorgente));
  await shell.mouse.move(verso.x, verso.y, { steps: 8 });
  await shell.mouse.up();
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1, { timeout: 5000 });
  return { page, sorgente, url, casa: casa.id };
}

const davanti = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
const statoDelCampo = (page) => page.evaluate(() => ({ v: document.getElementById('input').value, n: document.getElementById('input')._snGettoni.schede().length }));

test('#2085 il clic su un gettone di una scheda aperta la porta davanti, dal campo e dal filo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { page, sorgente, casa } = await gettoneNellaHome(app, shell, openTab, testServer);
  const g = await page.locator('.sn-gettoni-fondo .sn-gettone').boundingBox();
  await page.mouse.click(g.x + g.width / 2, g.y + g.height / 2);
  await expect.poll(() => davanti(shell), { timeout: 5000 }).toBe(sorgente);
  const quante = (await schede(shell)).length;

  await attiva(shell, casa);
  await modelloFinto(app, [{ text: 'Con un razzo.' }]);
  try {
    await page.locator('#sendBtn').click();
    const b = page.locator('.dash-bubble-user .sn-bolla-gettone').last();
    await expect(b).toBeVisible({ timeout: 15_000 });
    await b.click();
    await expect.poll(() => davanti(shell), { timeout: 5000 }).toBe(sorgente);
    // Davanti quella che c'era: nessuna scheda nuova.
    expect((await schede(shell)).length).toBe(quante);
  } finally { await ripristina(app); }
});

test('#2085 nell\'Aiuto sopra un sito: la carta sta accanto al gettone, dentro la finestra, e il clic porta davanti la scheda', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html('<title>Articolo sulla Tesla</title><p>Falcon Heavy</p>');
  await openTab(url);
  const sorgente = await idPerUrl(shell, url);
  const sito = await openTab(testServer.html('<title>Un sito</title><p>un sito qualunque'));
  const id = await davanti(shell);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8000 });
  const verso = await puntoNelloStrato(app, aiuto, '.sn-sidebar-input textarea');
  await prendi(shell, await linguetta(shell, sorgente));
  await shell.mouse.move(verso.x, verso.y, { steps: 8 });
  await shell.mouse.up();
  const gettone = aiuto.locator('.sn-gettoni-fondo .sn-gettone');
  await expect(gettone).toHaveCount(1, { timeout: 5000 });

  const g = await gettone.boundingBox();
  await aiuto.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await aiuto.mouse.move(g.x + g.width / 2 + 1, g.y + g.height / 2);
  await expect.poll(() => cartaVisibile(app), { timeout: 5000 }).toBe(true);
  // La casella è in fondo al pannello: la carta sta appena sopra il gettone, intera nella finestra. Il conto passa
  // dallo strato, non dalla scheda.
  const m = await cartaEGettone(app, aiuto, '.sn-gettoni-fondo .sn-gettone', true);
  dentroLaFinestra(m);
  expect(m.giu - 14).toBeLessThanOrEqual(m.gSu);
  expect(m.gSu - (m.giu - 14)).toBeLessThan(12);
  expect(Math.abs(m.sin - Math.min(m.gSin, m.larga - (m.des - m.sin)))).toBeLessThan(40);

  await aiuto.mouse.click(g.x + g.width / 2, g.y + g.height / 2);
  await expect.poll(() => davanti(shell), { timeout: 5000 }).toBe(sorgente);
});

test('#2084 lasciata su un campo modificabile ci scrive titolo e indirizzo, su un campo per indirizzi solo l\'indirizzo', async ({ app, shell, openTab, testServer }) => {
  const sorgenteUrl = testServer.html('<title>Ricetta del pane</title><p>farina');
  await openTab(sorgenteUrl);
  const sorgente = await idPerUrl(shell, sorgenteUrl);
  const campo = await openTab(testServer.html(`<title>Posta</title>
    <div id="ce" contenteditable="true" style="margin:40px;width:400px;height:100px;border:1px solid">Ciao, </div>
    <input id="u" type="url" style="margin:40px;width:400px">`));
  for (const [sel, leggi] of [['#ce', (p) => p.locator('#ce').innerText()], ['#u', (p) => p.locator('#u').inputValue()]]) {
    const verso = await puntoInPagina(app, campo, sel);
    await prendi(shell, await linguetta(shell, sorgente));
    await shell.mouse.move(verso.x, verso.y, { steps: 8 });
    await shell.mouse.up();
    await expect.poll(() => leggi(campo), { timeout: 5000 }).toContain(sorgenteUrl);
  }
  const testo = await campo.locator('#ce').innerText();
  expect(testo.startsWith('Ciao,')).toBe(true);
  expect(testo).toContain('Ricetta del pane');
  expect(await campo.locator('#u').inputValue()).toBe(sorgenteUrl);
});

test('#2085 un messaggio con una scheda, riletto da una home nuova o ricaricata, tiene il gettone', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { page } = await gettoneNellaHome(app, shell, openTab, testServer);
  await page.locator('#input').focus();
  await page.keyboard.press('Home');
  await page.keyboard.type('di cosa parla ');
  await modelloFinto(app, [{ text: 'Con un razzo.' }]);
  try {
    await page.locator('#sendBtn').click();
    await expect(page.getByText('Con un razzo.')).toBeVisible({ timeout: 15_000 });
  } finally { await ripristina(app); }
  const nuova = await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab'));
  const altra = await home(app, { scheda: nuova?.id });
  const bolla = (p) => p.locator('.dash-bubble-user').filter({ hasText: 'di cosa parla' });
  await expect(bolla(altra).locator('.sn-bolla-gettone')).toContainText('Articolo sulla Tesla', { timeout: 10_000 });
  await expect(bolla(altra)).not.toContainText('⟦');
  await page.reload();
  await expect(bolla(page).locator('.sn-bolla-gettone')).toContainText('Articolo sulla Tesla', { timeout: 10_000 });
  await expect(bolla(page)).not.toContainText('⟦');
});

test('#2085 un gettone tolto e rimesso (Annulla, Taglia e Incolla) torna gettone con la sua scheda', async ({ app, shell, openTab, testServer }) => {
  const { page } = await gettoneNellaHome(app, shell, openTab, testServer);
  await page.locator('#input').focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect.poll(async () => (await statoDelCampo(page)).n).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await statoDelCampo(page)).v).toContain('⟦');
  expect((await statoDelCampo(page)).n).toBe(1);

  await page.evaluate(() => { const t = document.getElementById('input'); t.setSelectionRange(t.value.indexOf('⟦'), t.value.indexOf('⟧') + 1); });
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(async () => (await statoDelCampo(page)).n).toBe(0);
  await page.keyboard.type('vedi ');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await statoDelCampo(page)).n).toBe(1);
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toContainText('Articolo sulla Tesla');
});

test('#2084 a metà trascinamento sopra una vicina la linguetta la copre del tutto', async ({ shell, openTab, testServer }) => {
  await openTab(testServer.html('<title>Articolo sulla Tesla volante</title><p>x'));
  await openTab(testServer.html('<title>Modulo</title><p>y'));
  const prima = await ordine(shell);
  const mossa = prima.at(-2);
  const da = await linguetta(shell, mossa);
  await prendi(shell, da);
  await shell.mouse.move(da.x + 90, da.y, { steps: 6 });
  const copre = await shell.evaluate((i) => {
    const el = document.querySelector(`.tab[data-id="${i}"]`);
    const cs = getComputedStyle(el);
    const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
    const p = m ? m[1].split(',').map(parseFloat) : [];
    return { trascinata: el.classList.contains('dragging'), visibile: Number(cs.opacity) * (p.length > 3 ? p[3] : 1) };
  }, mossa);
  await shell.mouse.up();
  expect(copre.trascinata).toBe(true);
  expect(copre.visibile).toBeGreaterThanOrEqual(0.99);
});

// Il modello finto dell'Aiuto: risponde sempre uguale e tiene i messaggi della sola chat dell'Aiuto.
// Il correttore che rilegge la casella mentre si scrive passa dallo stesso provider (#2091.4).
async function aiutoFinto(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__visti = [];
    const fisso = C.PROMPTS.helpStatic().slice(0, 300);
    const testo = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (p && p.text) || '').join('') : '');
    const dellAiuto = (messages) => (messages || []).some((m) => m && m.role === 'system' && testo(m.content).includes(fisso));
    const risposta = ({ attempts, messages }) => {
      if (dellAiuto(messages)) globalThis.__visti.push(JSON.parse(JSON.stringify(messages)));
      return { text: '{"message":"Con un razzo.","suggestions":[],"issues":[]}', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => risposta(o);
  });
}

// L'Aiuto aperto sopra un sito, con una scheda dell'articolo lasciata nella sua casella.
async function gettoneNellAiuto(app, shell, openTab, testServer) {
  const url = testServer.html('<title>Articolo sulla Tesla</title><p>La Tesla Roadster è volata nello spazio su un Falcon Heavy.</p>');
  await openTab(url);
  const sorgente = await idPerUrl(shell, url);
  const sito = await openTab(testServer.html('<title>Un sito</title><p>un sito qualunque'));
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), await davanti(shell));
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8000 });
  const verso = await puntoNelloStrato(app, aiuto, '.sn-sidebar-input textarea');
  await prendi(shell, await linguetta(shell, sorgente));
  await shell.mouse.move(verso.x, verso.y, { steps: 8 });
  await shell.mouse.up();
  await expect(aiuto.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1, { timeout: 5000 });
  return { aiuto, sito, url };
}
async function chiediAllAiuto(aiuto, testo) {
  await aiuto.locator('.sn-sidebar-input textarea').focus();
  await aiuto.keyboard.press('End');
  await aiuto.keyboard.type(testo);
  await aiuto.keyboard.press('Enter');
}

test('#2085 lo scambio dell\'Aiuto, riaperto dalla sua riga nella home, mostra il gettone e non i segni', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const { aiuto } = await gettoneNellAiuto(app, shell, openTab, testServer);
  await aiutoFinto(app);
  await chiediAllAiuto(aiuto, 'come ha fatto?');
  await expect(aiuto.locator('.sn-sidebar-msg-user .sn-bolla-gettone')).toHaveCount(1, { timeout: 15_000 });
  const nuova = await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab'));
  const casa = await home(app, { scheda: nuova?.id });
  const riga = casa.locator('.dash-riga-app').first();
  await expect(riga).toBeVisible({ timeout: 15_000 });
  await riga.locator('.dash-riga-app-testa').click();
  const domanda = riga.locator('.dash-riga-app-msg-user').filter({ hasText: 'come ha fatto?' });
  await expect(domanda).toBeVisible({ timeout: 10_000 });
  await expect(domanda).not.toContainText('⟦');
  await expect(domanda.locator('.sn-bolla-gettone')).toContainText('Articolo sulla Tesla');
});

test('#2085 nell\'Aiuto la pagina di una scheda lasciata resta nella conversazione anche alla domanda dopo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const { aiuto } = await gettoneNellAiuto(app, shell, openTab, testServer);
  await aiutoFinto(app);
  await chiediAllAiuto(aiuto, 'come ha fatto a volare?');
  await turnoDellAiuto(app, 'come ha fatto a volare?', 0, { timeout: 15_000 });
  await expect(aiuto.locator('.sn-sidebar-msg-user .sn-bolla-gettone')).toHaveCount(1, { timeout: 15_000 });
  await aiuto.waitForTimeout(2000);
  await chiediAllAiuto(aiuto, 'e chi la ha lanciata?');
  const seconda = JSON.stringify(await turnoDellAiuto(app, 'e chi la ha lanciata?', 0, { timeout: 15_000 }));
  expect(seconda).toContain('Falcon Heavy');
  // Una volta sola: la cronologia la porta, il messaggio nuovo non la ripete.
  expect(seconda.split('Falcon Heavy').length - 1).toBe(1);
});

test('#2084 lasciata sul campo di un riquadro incorporato, di un altro sito o dello stesso, ci scrive titolo e indirizzo', async ({ app, shell, openTab, testServer }) => {
  const sorgenteUrl = testServer.html('<title>Ricetta del pane</title><p>farina');
  await openTab(sorgenteUrl);
  const sorgente = await idPerUrl(shell, sorgenteUrl);
  for (const pubblico of [true, false]) {
    const dentro = testServer.html('<title>commenti</title><textarea id="t" style="width:300px;height:80px">Commento:</textarea>', { pubblico });
    const pagina = await openTab(testServer.html(`<title>Blog</title><p>articolo</p><iframe src="${dentro}" style="margin:40px;width:400px;height:150px;border:3px solid"></iframe>`));
    let frame = null;
    await expect.poll(async () => {
      frame = pagina.frames().find((f) => f.url() === dentro) || null;
      return frame ? frame.locator('#t').count() : 0;
    }, { timeout: 8000 }).toBe(1);
    const r = await frame.locator('#t').evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.left + 24, y: b.top + b.height / 2 }; });
    const off = await pagina.locator('iframe').evaluate((f) => { const b = f.getBoundingClientRect(); return { x: b.left + f.clientLeft, y: b.top + f.clientTop }; });
    const v = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !x._filoIncognito);
      const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
      return { b: t.view.getBounds(), z: t.view.webContents.getZoomFactor() || 1, zs: w.webContents.getZoomFactor() || 1 };
    });
    const verso = { x: (v.b.x + (off.x + r.x) * v.z) / v.zs, y: (v.b.y + (off.y + r.y) * v.z) / v.zs };
    await prendi(shell, await linguetta(shell, sorgente));
    await shell.mouse.move(verso.x, verso.y, { steps: 8 });
    await shell.mouse.up();
    await expect.poll(() => frame.locator('#t').inputValue(), { timeout: 5000 }).toContain(sorgenteUrl);
    const valore = await frame.locator('#t').inputValue();
    expect(valore).toContain('Ricetta del pane');
    expect(valore.startsWith('Commento:')).toBe(true);
  }
});

test('#2085 due gettoni con lo stesso nome visibile restano ognuno della sua scheda, anche togliendo il primo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const a = testServer.html('<title>Amazon.it: Apple iPhone 15 (128 GB) - Nero</title><p>prodotto A');
  const b = testServer.html('<title>Amazon.it: Apple iPhone 15 Pro (256 GB) - Titanio</title><p>prodotto B');
  await openTab(a);
  await openTab(b);
  const ia = await idPerUrl(shell, a);
  const ib = await idPerUrl(shell, b);
  const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await attiva(shell, casa.id);
  const page = await home(app);
  await page.locator('#input').fill('confronta');
  for (const [k, id] of [[1, ia], [2, ib]]) {
    const verso = await puntoInPagina(app, page, '#input');
    await prendi(shell, await linguetta(shell, id));
    await shell.mouse.move(verso.x, verso.y, { steps: 8 });
    await shell.mouse.up();
    await expect.poll(async () => (await statoDelCampo(page)).n, { timeout: 5000 }).toBe(k);
  }
  const urls = () => page.evaluate(() => document.getElementById('input')._snGettoni.schede().map((x) => x.url));
  expect(await urls()).toEqual([a, b]);
  await page.evaluate(() => { const t = document.getElementById('input'); const i = t.value.indexOf('⟧') + 1; t.focus(); t.setSelectionRange(i, i); });
  await page.keyboard.press('Backspace');
  await expect.poll(async () => (await urls()).length, { timeout: 5000 }).toBe(1);
  expect(await urls()).toEqual([b]);
});

test('#2084 Esc a metà trascinamento, o la finestra che perde il fuoco, rimettono tutto com\'era', async ({ shell, openTab, testServer }) => {
  await openTab(testServer.html('<title>Uno</title><p>uno'));
  await openTab(testServer.html('<title>Due</title><p>due'));
  const prima = await ordine(shell);
  const mossa = prima[1];
  for (const annulla of [
    () => shell.keyboard.press('Escape'),
    () => shell.evaluate(() => window.dispatchEvent(new Event('blur'))),
  ]) {
    const da = await linguetta(shell, mossa);
    const ultima = await linguetta(shell, prima.at(-1));
    await prendi(shell, da);
    await shell.mouse.move(ultima.right - 4, da.y, { steps: 6 });
    await expect.poll(() => shell.evaluate((i) => document.querySelector(`.tab[data-id="${i}"]`).classList.contains('dragging'), mossa)).toBe(true);
    await annulla();
    expect(await shell.evaluate((i) => document.querySelector(`.tab[data-id="${i}"]`).classList.contains('dragging'), mossa)).toBe(false);
    await shell.mouse.up();
    await shell.waitForTimeout(400);
    expect(await ordine(shell)).toEqual(prima);
  }
});

test('#2085 la tredicesima scheda in un messaggio resta fuori e lo si dice', async ({ app, shell, openTab, testServer }) => {
  const { page, sorgente } = await gettoneNellaHome(app, shell, openTab, testServer);
  await page.evaluate(() => {
    const G = document.getElementById('input')._snGettoni;
    for (let i = 0; i < 11; i++) G.aggiungi({ id: `x${i}`, titolo: `Pagina ${i}`, url: `https://esempio.it/${i}` });
    globalThis.__avvisi = [];
    const mostra = globalThis.SN_POPUP.showToast;
    globalThis.SN_POPUP.showToast = (t, ...r) => { globalThis.__avvisi.push(String(t)); return mostra.call(globalThis.SN_POPUP, t, ...r); };
  });
  expect((await statoDelCampo(page)).n).toBe(12);
  const verso = await puntoInPagina(app, page, '#input');
  await prendi(shell, await linguetta(shell, sorgente));
  await shell.mouse.move(verso.x, verso.y, { steps: 8 });
  await shell.mouse.up();
  await expect.poll(() => page.evaluate(() => globalThis.__avvisi.join(' ')), { timeout: 5000 }).toContain('al massimo 12 schede');
  expect((await statoDelCampo(page)).n).toBe(12);
});

// La copia della linguetta sotto il puntatore: cosa mostra, e dove sta il suo angolo rispetto alla finestra di Filo.
async function copiaPortata(app) {
  return app.evaluate(async ({ BrowserWindow }) => {
    const c = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('anteprima.html'));
    if (!c || !c.isVisible()) return null;
    const v = await c.webContents.executeJavaScript(`(() => {
      const el = document.getElementById('linguetta');
      if (!el || el.hidden) return null;
      const r = el.getBoundingClientRect();
      const img = el.querySelector('img');
      const nome = document.getElementById('nome');
      return { left: r.left, top: r.top, width: r.width, height: r.height, nome: nome.textContent, tagliato: nome.scrollWidth > nome.clientWidth,
        figli: nome.children.length, icona: img ? img.src : '', globo: !!el.querySelector('svg'), fondo: getComputedStyle(el).backgroundColor };
    })()`);
    if (!v) return null;
    const p = c.getParentWindow().getContentBounds();
    const b = c.getBounds();
    return { ...v, x: b.x - p.x + v.left, y: b.y - p.y + v.top, intera: v.left + v.width <= b.width && v.top + v.height <= b.height };
  });
}

test('#2091.1 fuori dalla fila una copia della linguetta segue il puntatore, e al rilascio, con Esc e tornando in fila sparisce', async ({ app, shell, openTab, testServer }) => {
  const titolo = 'Ricetta del <b>pane</b> con la farina di segale integrale e il lievito madre';
  const url = testServer.html(`<link rel="icon" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="><title>${titolo.replace(/</g, '&lt;')}</title><p>farina`);
  await openTab(url);
  await openTab(testServer.html('<title>Davanti</title><p style="margin:300px">niente qui'));
  const id = await idPerUrl(shell, url);
  await expect.poll(async () => String((await schede(shell)).find((t) => t.id === id)?.favicon || ''), { timeout: 8000 }).toMatch(/^data:image\//);
  await Gesti.finestraASchermo(app);
  const da = await linguetta(shell, id);

  // Lungo la fila si muove la linguetta vera: niente copia.
  await prendi(shell, da);
  await shell.waitForTimeout(300);
  expect(await copiaPortata(app)).toBe(null);

  await shell.mouse.move(da.x + 60, da.y + 240, { steps: 6 });
  const uscita = Date.now();
  await expect.poll(async () => (await copiaPortata(app))?.nome, { timeout: 5000, intervals: [10] }).toBe(titolo);
  test.info().annotations.push({ type: 'copia-ms', description: String(Date.now() - uscita) });
  expect(Date.now() - uscita).toBeLessThan(1000);
  const c = await copiaPortata(app);
  expect(c.figli).toBe(0); // il titolo è testo, mai markup
  expect(c.tagliato).toBe(true);
  expect(c.icona).toMatch(/^data:image\//);
  expect(c.intera).toBe(true);
  expect(c.width).toBeLessThanOrEqual(220);

  // Segue il puntatore, accanto e mai sopra al punto che si sta puntando.
  for (const p of [{ x: 200, y: 320 }, { x: 420, y: 180 }]) {
    await shell.mouse.move(p.x, p.y, { steps: 5 });
    await expect.poll(async () => {
      const q = await copiaPortata(app);
      return q && Math.round(q.x - p.x) >= 0 && q.x - p.x < 30 && q.y - p.y > 0 && q.y - p.y < 30;
    }, { timeout: 3000 }).toBe(true);
  }

  // Di nuovo in fila: la copia se ne va, il trascinamento no.
  await shell.mouse.move(da.x + 10, da.y, { steps: 4 });
  await expect.poll(() => copiaPortata(app), { timeout: 3000 }).toBe(null);
  // Fuori un'altra volta, e il rilascio la toglie.
  await shell.mouse.move(da.x + 30, da.y + 260, { steps: 4 });
  await expect.poll(async () => !!(await copiaPortata(app)), { timeout: 3000 }).toBe(true);
  await shell.mouse.up();
  await expect.poll(() => cartaVisibile(app), { timeout: 3000 }).toBe(false);

  await prendi(shell, da);
  await shell.mouse.move(da.x + 30, da.y + 260, { steps: 4 });
  await expect.poll(async () => !!(await copiaPortata(app)), { timeout: 3000 }).toBe(true);
  await shell.keyboard.press('Escape');
  await expect.poll(() => cartaVisibile(app), { timeout: 3000 }).toBe(false);
  await shell.mouse.up();
});

test('#2091.1 con l\'anteprima delle schede spenta la copia c\'è lo stesso, coi colori della linguetta e l\'iniziale di chi non ha icona', async ({ app, shell, openTab, testServer }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { tabPreview: { enabled: false } } }));
  await openTab(testServer.html('<title>Senza icona</title><p>uno'));
  const url = testServer.html('<meta name="theme-color" content="#2a6f4e"><title>Verde</title><body style="background:#2a6f4e">due');
  await openTab(url);
  const id = await idPerUrl(shell, url);
  await expect.poll(() => shell.evaluate(() => !document.querySelector('.tab[data-anteprima]')), { timeout: 5000 }).toBe(true);
  await Gesti.finestraASchermo(app);
  const da = await linguetta(shell, id);
  await shell.mouse.move(da.x, da.y);
  await shell.waitForTimeout(300);
  const fondo = await shell.evaluate((i) => getComputedStyle(document.querySelector(`.tab[data-id="${i}"]`)).backgroundColor, id);
  await shell.mouse.down();
  await shell.mouse.move(da.x + 40, da.y + 240, { steps: 8 });
  await expect.poll(async () => (await copiaPortata(app))?.nome, { timeout: 5000 }).toBe('Verde');
  const c = await copiaPortata(app);
  expect(c.icona).toMatch(/^data:image\/svg/);
  expect(c.icona).toBe(await shell.evaluate((i) => document.querySelector(`.tab[data-id="${i}"] img`).src, id));
  expect(c.fondo).toBe(fondo);
  // La scheda che si sta portando si chiude: la copia non resta appesa.
  await shell.evaluate((i) => window.filoShell.tabs.close(i), id);
  await expect.poll(() => cartaVisibile(app), { timeout: 3000 }).toBe(false);
  await shell.mouse.up();
});

test('#2091.1 nell\'angolo in basso a destra dello schermo la copia resta intera', async ({ app, shell, openTab, testServer }) => {
  const url = testServer.html('<title>Una scheda col titolo abbastanza lungo</title><p>uno');
  await openTab(url);
  const id = await idPerUrl(shell, url);
  await Gesti.finestraASchermo(app);
  const angolo = await app.evaluate(({ BrowserWindow, screen }) => {
    const p = BrowserWindow.getAllWindows().find((x) => x._filoTabs).getContentBounds();
    const s = screen.getDisplayNearestPoint({ x: p.x, y: p.y }).bounds;
    return { x: s.x + s.width - 3 - p.x, y: s.y + s.height - 3 - p.y, destra: s.x + s.width - p.x, fondo: s.y + s.height - p.y };
  });
  await prendi(shell, await linguetta(shell, id));
  await shell.mouse.move(angolo.x, angolo.y, { steps: 6 });
  await expect.poll(async () => {
    const c = await copiaPortata(app);
    return !!c && c.x + c.width <= angolo.destra + 1 && c.y + c.height <= angolo.fondo + 1 && c.x + c.width > angolo.destra - 30;
  }, { timeout: 5000 }).toBe(true);
  await shell.mouse.up();
});

// Col mouse vero del sistema: il puntatore passa sopra la pagina (un'altra vista) e la barra deve seguirlo lo stesso.
test.describe('col mouse vero', () => {
  test.skip(!Gesti.disponibili(), 'servono un display X e XTest (lo schermo virtuale delle prove su Linux)');

  async function sulloSchermoLaLinguetta(app, shell, id) {
    const r = await linguetta(shell, id);
    const o = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !x._filoIncognito);
      const cb = w.getContentBounds();
      return { x: cb.x, y: cb.y, z: w.webContents.getZoomFactor() || 1 };
    });
    return { x: Math.round(o.x + r.x * o.z), y: Math.round(o.y + r.y * o.z), right: Math.round(o.x + r.right * o.z) };
  }

  test('#2084 una scheda portata col mouse vero nel campo della home diventa un gettone', async ({ app, shell, openTab, testServer }) => {
    const url = testServer.html('<title>Articolo sulla Tesla</title><p>Falcon Heavy</p>');
    await openTab(url);
    const sorgente = await idPerUrl(shell, url);
    const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
    await attiva(shell, casa.id);
    const page = await home(app);
    await Gesti.finestraASchermo(app);
    const campo = await Gesti.sulloSchermo(app, page, page, '#input');
    Gesti.trascina(await sulloSchermoLaLinguetta(app, shell, sorgente), campo);
    await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toContainText('Articolo sulla Tesla', { timeout: 5000 });
  });

  async function copiaFinoAlCampo({ app, shell, openTab, testServer }, tema) {
      await shell.evaluate((theme) => window.filoShell.message({ type: 'update_settings', settings: { theme } }), tema);
      // Playwright finge un tema chiaro nelle pagine che vede: glielo si dice.
      await shell.emulateMedia({ colorScheme: tema });
      const url = testServer.html('<title>Articolo sulla Tesla nello spazio con un razzo</title><p>Falcon Heavy</p>');
      await openTab(url);
      const sorgente = await idPerUrl(shell, url);
      const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
      await attiva(shell, casa.id);
      const page = await home(app);
      await page.emulateMedia({ colorScheme: tema });
      await Gesti.finestraASchermo(app);
      const campo = await Gesti.sulloSchermo(app, page, page, '#input');
      const da = await sulloSchermoLaLinguetta(app, shell, sorgente);
      const gesto = Gesti.trascinaIntanto(da, { x: da.x + 160, y: da.y + 150 }, campo);
      await expect.poll(async () => (await copiaPortata(app))?.nome, { timeout: 5000 }).toBe('Articolo sulla Tesla nello spazio con un razzo');
      // Nelle prove le finestre figlie sono trasparenti: per la fotografia dello schermo la copia si rende visibile.
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('anteprima.html')).setOpacity(1));
      Gesti.fotografaSchermo(path.join(SHOTS, `copia-linguetta-${tema}.png`));
      await expect.poll(() => page.evaluate(() => !!document.querySelector('filo-luce')), { timeout: 5000 }).toBe(true);
      Gesti.fotografaSchermo(path.join(SHOTS, `copia-linguetta-sul-campo-${tema}.png`));
      await gesto;
      await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toContainText('Articolo sulla Tesla', { timeout: 5000 });
      await expect.poll(() => copiaPortata(app), { timeout: 3000 }).toBe(null);
  }
  test('#2091.1 col mouse vero la copia accompagna la scheda fino al campo, che la riceve', async ({ app, shell, openTab, testServer }) => {
    await copiaFinoAlCampo({ app, shell, openTab, testServer }, 'light');
  });
  test('#2091.1 col mouse vero la copia accompagna la scheda fino al campo, col tema scuro', async ({ app, shell, openTab, testServer }) => {
    await copiaFinoAlCampo({ app, shell, openTab, testServer }, 'dark');
  });

  test('#2084 col mouse vero: sopra la pagina e di nuovo nella fila il trascinamento continua, e un campo del sito riceve il link', async ({ app, shell, openTab, testServer }) => {
    const sorgenteUrl = testServer.html('<title>Ricetta del pane</title><p>farina');
    await openTab(sorgenteUrl);
    const sito = await openTab(testServer.html('<title>Modulo</title><textarea id="t" style="margin:120px 80px;width:400px;height:120px">Guarda:</textarea>'));
    const prima = await ordine(shell);
    const sorgente = await idPerUrl(shell, sorgenteUrl);
    await Gesti.finestraASchermo(app);
    const da = await sulloSchermoLaLinguetta(app, shell, sorgente);
    const ultima = await sulloSchermoLaLinguetta(app, shell, prima.at(-1));
    // Giù sopra la pagina, poi in fondo alla fila: la scheda finisce ultima.
    Gesti.trascina(da, { x: da.x + 40, y: da.y + 300 }, { x: ultima.right - 6, y: da.y });
    await expect.poll(async () => (await ordine(shell)).at(-1), { timeout: 8000 }).toBe(sorgente);
    // Fino al campo del sito: ci scrive titolo e indirizzo.
    const campo = await Gesti.sulloSchermo(app, sito, sito, '#t');
    Gesti.trascina(await sulloSchermoLaLinguetta(app, shell, sorgente), campo);
    await expect.poll(() => sito.locator('#t').inputValue(), { timeout: 5000 }).toContain(sorgenteUrl);
    expect(await sito.locator('#t').inputValue()).toContain('Ricetta del pane');
  });

  // Un tasto dato alla finestra, che arriva alla vista che ha la tastiera: quello di Playwright va diretto alla pagina.
  const invioAllaFinestra = (app) => app.evaluate(({ webContents }) => {
    const wc = webContents.getFocusedWebContents();
    if (!wc) return '';
    for (const type of ['keyDown', 'char', 'keyUp']) wc.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Return' });
    return wc.getURL();
  });

  test('#2697 dopo il rilascio nel campo della home si scrive e Invio manda, senza un clic', async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(90_000);
    const url = testServer.html('<title>Articolo sulla Tesla</title><p>Falcon Heavy</p>');
    await openTab(url);
    const sorgente = await idPerUrl(shell, url);
    const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
    await attiva(shell, casa.id);
    const page = await home(app);
    await page.locator('#input').fill('come ha fatto a volare?');
    await Gesti.finestraASchermo(app);
    await modelloFinto(app, [{ text: 'Con un razzo.' }]);
    try {
      const campo = await Gesti.sulloSchermo(app, page, page, '#input');
      Gesti.trascina(await sulloSchermoLaLinguetta(app, shell, sorgente), campo);
      await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1, { timeout: 5000 });
      await expect.poll(() => page.evaluate(() => document.hasFocus()), { timeout: 5000 }).toBe(true);
      Gesti.scrivi('dimmi');
      await expect(page.locator('#input')).toHaveValue(/volare\?.*⟧ dimmi$/, { timeout: 5000 });
      expect(await invioAllaFinestra(app)).toContain('filo://newtab');
      const bolla = page.locator('.dash-bubble-user').last();
      await expect(bolla).toContainText('come ha fatto a volare?', { timeout: 15_000 });
      await expect(bolla.locator('.sn-bolla-gettone')).toContainText('Articolo sulla Tesla');
    } finally { await ripristina(app); }
  });

  test('#2697 dopo il rilascio la tastiera è nel campo anche nell\'Aiuto, in un sito e in un riquadro incorporato', async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(120_000);
    const url = testServer.html('<title>Articolo sulla Tesla</title><p>Falcon Heavy</p>');
    await openTab(url);
    const sorgente = await idPerUrl(shell, url);
    const rilascia = async (scheda, doc, sel) => {
      const verso = await Gesti.sulloSchermo(app, scheda, doc, sel);
      Gesti.trascina(await sulloSchermoLaLinguetta(app, shell, sorgente), verso);
    };
    const scritto = async (doc, sel) => {
      await expect.poll(() => doc.locator(sel).inputValue(), { timeout: 5000 }).toContain('Articolo sulla Tesla');
      Gesti.scrivi('dimmi');
      await expect.poll(() => doc.locator(sel).inputValue(), { timeout: 5000 }).toMatch(/dimmi$/);
    };

    const campoDelSito = '<textarea id="t" style="margin:120px 80px;width:400px;height:120px"></textarea>';
    const sito = await openTab(testServer.html(`<title>Modulo</title>${campoDelSito}`));
    await Gesti.finestraASchermo(app);
    await rilascia(sito, sito, '#t');
    await scritto(sito, '#t');

    const dentro = testServer.html('<title>commenti</title><textarea id="t" style="width:300px;height:80px"></textarea>', { pubblico: true });
    const blog = await openTab(testServer.html(`<title>Blog</title><iframe src="${dentro}" style="margin:120px 80px;width:400px;height:150px"></iframe>`));
    await expect.poll(() => blog.frames().some((f) => f.url() === dentro), { timeout: 8000 }).toBe(true);
    const frame = blog.frames().find((f) => f.url() === dentro);
    await expect(frame.locator('#t')).toBeVisible();
    await rilascia(blog, blog, 'iframe');
    await scritto(frame, '#t');

    const altro = await openTab(testServer.html('<title>Un sito</title><p>un sito qualunque'));
    await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), await davanti(shell));
    const aiuto = await paginaDellAiuto(app, altro);
    await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8000 });
    await rilascia(altro, aiuto, '.sn-sidebar-input textarea');
    await scritto(aiuto, '.sn-sidebar-input textarea');
  });
});

// La carta aperta e la finestra di Filo, e il gettone, tutti in px della finestra.
const cartaEGettone = async (app, page, selettore, strato = false) => {
  const g = await page.locator(selettore).first().evaluate((el) => { const b = el.getBoundingClientRect(); return { su: b.top, giu: b.bottom, sin: b.left }; });
  return app.evaluate(({ BrowserWindow }, { g: r, strato: suStrato }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !x._filoIncognito);
    const c = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.webContents.getURL().includes('anteprima.html') && x.isVisible());
    if (!c) return null;
    const tm = w._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    const s = suStrato ? tm.riquadri.strati.get(t.view.webContents) : null;
    const vista = s ? s.perIlVuoto.getBounds() : t.view.getBounds();
    const z = (s ? s.vista : t.view).webContents.getZoomFactor() || 1;
    const cb = w.getContentBounds();
    const b = c.getBounds();
    return { su: b.y - cb.y, giu: b.y - cb.y + b.height, sin: b.x - cb.x, des: b.x - cb.x + b.width, h: b.height,
      larga: cb.width, alta: cb.height, gSu: vista.y + r.su * z, gGiu: vista.y + r.giu * z, gSin: vista.x + r.sin * z };
  }, { g, strato });
};
const dentroLaFinestra = (m) => {
  expect(m.su).toBeGreaterThanOrEqual(0);
  expect(m.sin).toBeGreaterThanOrEqual(0);
  expect(m.giu).toBeLessThanOrEqual(m.alta);
  expect(m.des).toBeLessThanOrEqual(m.larga);
};
const misuraFinestra = (app, w, h) => app.evaluate(({ BrowserWindow }, [a, b]) => {
  const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !x._filoIncognito);
  win.setMinimumSize(1, 1);
  win.setContentSize(a, b);
}, [w, h]);

test('#2697 la carta di un gettone in fondo alla home sta intera nella finestra, sopra il gettone; in una finestra bassa non esce', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await misuraFinestra(app, 1280, 760);
  const { page, sorgente } = await gettoneNellaHome(app, shell, openTab, testServer);
  // Con la foto, come la vede chi ha appena lasciato quella scheda: è la carta alta.
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => !!BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.anteprime.get(id), sorgente),
    { timeout: 10_000 }).toBe(true);
  // Il gettone in fondo alla pagina, dove sta il campo quando la chat è piena.
  const sel = '.sn-gettoni-fondo .sn-gettone';
  const inFondo = () => page.evaluate(() => {
    const f = document.getElementById('input').closest('form') || document.getElementById('input').parentElement;
    f.style.transform = '';
    f.style.transform = `translateY(${innerHeight - 12 - f.getBoundingClientRect().bottom}px)`;
  });
  const passaci = async () => {
    await page.mouse.move(5, 5);
    await expect.poll(() => cartaVisibile(app), { timeout: 5000 }).toBe(false);
    const g = await page.locator(sel).boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await expect.poll(() => cartaVisibile(app), { timeout: 5000 }).toBe(true);
    return cartaEGettone(app, page, sel);
  };
  await inFondo();
  let m = await passaci();
  expect(m.h).toBeGreaterThan(150);
  dentroLaFinestra(m);
  // Sopra il gettone: il margine in basso della carta (14 px) è solo ombra, il gettone resta scoperto.
  expect(m.giu - 14).toBeLessThanOrEqual(m.gSu);
  expect(m.gSu - (m.giu - 14)).toBeLessThan(12);

  // Il posto sotto c'è: la carta resta sotto.
  await page.evaluate(() => {
    const f = document.getElementById('input').closest('form') || document.getElementById('input').parentElement;
    f.style.transform = '';
    f.style.transform = `translateY(${120 - f.getBoundingClientRect().top}px)`;
  });
  m = await passaci();
  dentroLaFinestra(m);
  expect(m.su).toBeGreaterThanOrEqual(m.gGiu);

  // Né sotto né sopra: dentro lo stesso.
  await misuraFinestra(app, 900, 300);
  await expect.poll(() => page.evaluate(() => innerHeight), { timeout: 5000 }).toBeLessThan(300);
  await inFondo();
  m = await passaci();
  dentroLaFinestra(m);
});
