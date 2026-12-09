// #2555 — il tasto destro è a icone: un'icona per verbo, le rare dietro il «+» nello stesso menu, la riga del nome
// «nome · oggetto · tasto», il menu dell'icona con le varianti, il contorno dell'oggetto, il tasto singolo; testo solo
// per spiegazioni, proposte e dati. Su link, immagine, immagine in un link, filmato, testo selezionato, messaggio della
// chat e il menu proprio di una pagina di Filo.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, nelMondoDelMenu, quandoConta } from './helpers/menuContestuale.mjs';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
const SITO = (img) => `<!doctype html><html><head><title>Icone</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>
  <img id="foto" src="${img}" width="160" height="90" alt="foto">
  <p><a id="scheda" href="https://esempio.it/altra"><img id="copertina" src="${img}" width="160" height="90" alt="copertina"></a></p>
  <video id="film" width="240" height="135" style="background:#222"></video>
  <div id="vuoto" style="height:200px"></div>
  </body></html>`;

// Lo stato del menu aperto, letto dove è disegnato: le icone (anche quelle dietro il «+»), i testi rimasti fuori dalla
// griglia, la riga del nome.
function statoMenu(menu) {
  return menu.valuta(() => {
    const m = document.querySelector('.sn-menu:not(.sn-menu-sub)');
    if (!m) return null;
    const icone = [...m.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)')].map((b) => ({
      verbo: b.dataset.snVerbo || '', id: b.dataset.snIconId || '', nome: b.getAttribute('aria-label') || '',
      tasto: b.dataset.snTasto || '', varianti: b.dataset.snVarianti === '1', rara: !!b.closest('.sn-menu-altro'),
    }));
    // Righe di testo fuori dalla griglia che non sono una spiegazione, una proposta o un dato.
    const testo = [...m.querySelectorAll('.sn-menu-item:not(.sn-menu-row-btn), .sn-menu-split')].filter((x) => x.getClientRects().length)
      .map((x) => x.textContent.trim());
    return { icone, testo, nome: m.querySelector('.sn-menu-nome')?.textContent || '' };
  });
}

const verbi = (s) => s.icone.map((i) => i.verbo).filter(Boolean);
const nomi = (s) => s.icone.map((i) => i.nome);

async function variantiDi(page, menu, verbo) {
  await menu.locator(`.sn-menu-griglia [data-sn-verbo="${verbo}"]`).click({ button: 'right' });
  const sub = menu.locator('.sn-menu-sub');
  await expect(sub).toBeVisible();
  return sub.locator('.sn-menu-item').allTextContents();
}

test('ogni menu di una pagina è a icone, senza azioni doppie, e niente di quello che c\'era si perde', async ({ openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  const menu = menuDi(page);

  // Collegamento.
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  let s = await statoMenu(menu);
  expect(s.testo, 'nessuna riga di testo fuori da spiegazioni e dati').toEqual([]);
  expect(new Set(verbi(s)).size).toBe(verbi(s).length);
  for (const n of ['Apri in nuova tab', 'Salva link per dopo', 'Condividi link', 'Invia feedback']) expect(nomi(s)).toContain(n);
  expect(verbi(s), 'l\'indirizzo si prende con Condividi (#3069.5)').not.toContain('copy');
  await page.screenshot({ path: resolve(SHOTS, 'menu-a-icone-link.png') });
  await page.keyboard.press('Escape');

  // Immagine: salva, copia (solo l'immagine), cerca, trascrivi, chiedi; il suo indirizzo è Condividi (#3069.5).
  await page.locator('#foto').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  s = await statoMenu(menu);
  expect(s.testo).toEqual([]);
  expect(new Set(verbi(s)).size).toBe(verbi(s).length);
  for (const n of ['Salva immagine come…', 'Copia immagine', 'Cerca immagine', 'Trascrivi']) expect(nomi(s)).toContain(n);
  expect(s.icone.find((i) => i.verbo === 'copy').varianti).toBe(false);
  expect(s.icone.find((i) => i.verbo === 'share')).toMatchObject({ nome: 'Condividi l\'indirizzo dell\'immagine', rara: true });
  await page.keyboard.press('Escape');

  // Immagine dentro un collegamento: apri apre il collegamento, salva l'immagine; Condividi prende il collegamento, e
  // l'indirizzo dell'immagine sta fra le sue varianti.
  await page.locator('#copertina').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  s = await statoMenu(menu);
  expect(s.testo).toEqual([]);
  expect(new Set(verbi(s)).size, 'un verbo, un\'icona').toBe(verbi(s).length);
  expect(s.icone.find((i) => i.verbo === 'openTab').nome).toBe('Apri in nuova tab');
  expect(s.icone.find((i) => i.verbo === 'save').nome).toBe('Salva immagine come…');
  expect(s.icone.find((i) => i.verbo === 'share').nome).toBe('Condividi link');
  await menu.locator('.sn-menu-row-overflow').click();
  expect(await variantiDi(page, menu, 'share')).toEqual(['Condividi l\'indirizzo dell\'immagine']);
  await page.screenshot({ path: resolve(SHOTS, 'menu-a-icone-immagine-link.png') });
  await page.keyboard.press('Escape');

  // Filmato: i controlli stanno dietro il «+», scelta dell'owner; la velocità è il suo valore.
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  s = await statoMenu(menu);
  expect(s.testo).toEqual([]);
  expect(new Set(verbi(s)).size).toBe(verbi(s).length);
  expect(s.icone.find((i) => i.verbo === 'controls').rara).toBe(true);
  await expect(menu.locator('[data-sn-verbo="speed"] .sn-menu-valore')).toHaveText('1×');
  await menu.locator('.sn-menu-row-overflow').click();
  await expect(menu.locator('.sn-menu-altro')).toBeVisible();
  await page.screenshot({ path: resolve(SHOTS, 'menu-a-icone-film.png') });
  // La rotella sulla velocità la cambia senza aprire niente.
  await menu.locator('[data-sn-verbo="speed"]').hover();
  await menu.mouse.wheel(0, -100);
  await expect.poll(() => page.evaluate(() => document.getElementById('film').playbackRate)).toBeGreaterThan(1);
  await expect(menu.locator('[data-sn-verbo="speed"] .sn-menu-valore')).not.toHaveText('1×');
  await expect(menu.locator('.sn-menu-sub')).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('la riga del nome dice nome, oggetto e tasto senza ritardo, e il tasto singolo esegue l\'icona', async ({ app, openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  const condividi = menu.locator('.sn-menu-griglia [data-sn-verbo="share"]');
  await expect(condividi).toBeVisible();
  await condividi.hover();
  await expect(menu.locator('.sn-menu-nome')).toHaveText('Condividi · il collegamento · P', { timeout: 300 });
  // Il contorno dell'oggetto, sulla pagina.
  await expect(menu.locator('.sn-menu-bersaglio').first()).toBeVisible();
  // Il tasto P condivide il collegamento: senza riquadro del sistema, il suo indirizzo negli appunti.
  await menu.tastiera.press('p');
  await expect(menu.pannelli).toHaveCount(0);
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('https://esempio.it/pagina');
});

test('il messaggio della chat nel filo: rispondi, copia, nascondi e cancella come icone, e copia copia il messaggio', async ({ app }) => {
  test.setTimeout(90_000);
  await modelloFinto(app, [{ text: 'Il capitolo sui licheni va accorciato.' }]);
  const casa = await home(app);
  await chiedi(casa, 'come va il capitolo?');
  const bolla = casa.locator('.dash-bubble-filo').last();
  await expect(bolla).toContainText('licheni', { timeout: 15_000 });
  await bolla.click({ button: 'right' });
  const menu = menuDi(casa);
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const s = await statoMenu(menu);
  expect(s.testo, 'nessuna riga di testo').toEqual([]);
  expect(new Set(verbi(s)).size).toBe(verbi(s).length);
  // La voce che toglie la conversazione la cancella, e lo dice (#1295.1): il suo verbo è «delete».
  expect(verbi(s)).toEqual(expect.arrayContaining(['reply', 'copy', 'hide', 'delete']));
  const copia = menu.locator('.sn-menu-griglia [data-sn-verbo="copy"]');
  await copia.hover();
  await expect(menu.locator('.sn-menu-nome')).toHaveText('Copia · il messaggio · C');
  await expect(menu.locator('.sn-menu-bersaglio').first()).toBeVisible();
  await casa.screenshot({ path: resolve(SHOTS, 'menu-a-icone-messaggio.png') });
  await copia.click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('licheni');

  // Con un pezzo selezionato «copia» copia la selezione, e il messaggio intero sta nel menu dell'icona.
  await bolla.evaluate((b) => {
    const t = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    let n = t.nextNode();
    while (n && !n.nodeValue.includes('licheni')) n = t.nextNode();
    const i = n.nodeValue.indexOf('licheni');
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + 'licheni'.length);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const box = await casa.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await casa.mouse.click(box.x, box.y, { button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  expect(await variantiDi(casa, menu, 'copy')).toContain('Copia il messaggio');
  await casa.keyboard.press('Escape');
  await casa.mouse.click(box.x, box.y, { button: 'right' });
  await menu.locator('.sn-menu-griglia [data-sn-verbo="copy"]').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('licheni');
});

test('il menu proprio di una pagina di Filo (il titolo dell\'Editor) è a icone, con le varianti dello stesso verbo', async ({ openTab }) => {
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await editor.locator('#docbar').click({ button: 'right' });
  const menu = menuDi(editor);
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await expect(editor.locator('.ed-title-ctxmenu')).toHaveCount(0);
  const s = await statoMenu(menu);
  expect(s.testo).toEqual([]);
  expect(new Set(verbi(s)).size).toBe(verbi(s).length);
  expect(verbi(s)).toEqual(expect.arrayContaining(['reload', 'history', 'rename', 'duplicate', 'delete']));
  // «Rigenera titolo» e «Rigenera riassunto» sono lo stesso verbo: un'icona, e l'altro nel suo menu.
  expect(await variantiDi(editor, menu, 'reload')).toEqual(['Rigenera riassunto']);
  await editor.keyboard.press('Escape');
  await editor.keyboard.press('Escape');
  // Il tasto singolo vale anche qui: R… di Rinomina, mostrato nella riga del nome.
  await editor.locator('#docbar').click({ button: 'right' });
  await menu.locator('.sn-menu-griglia [data-sn-verbo="rename"]').hover();
  const nome = await menu.locator('.sn-menu-nome').textContent();
  const tasto = nome.split(' · ').pop();
  expect(tasto).toMatch(/^[A-Z0-9]$/);
  await editor.keyboard.press(tasto.toLowerCase());
  await expect(menu.pannelli).toHaveCount(0);
  await editor.screenshot({ path: resolve(SHOTS, 'menu-a-icone-editor.png') });
});

test('un filmato su un sito col suo menu: «Menu di …» ha l\'icona del sito, l\'audio si vede acceso', async ({ openTab, testServer }) => {
  const icona = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Video</title>
    <meta property="og:site_name" content="YouTube"><link rel="icon" href="${icona}"></head>
    <body style="margin:0;padding:40px;background:#0f0f0f">
    <div id="lettore"><video id="film" width="480" height="270" style="background:#222"></video></div>
    <script>document.getElementById('lettore').addEventListener('contextmenu', (e) => e.preventDefault());</script>
    </body></html>`);
  const menu = menuDi(page);
  // L'icona del sito la scarica la fila delle schede: si aspetta che ci sia prima di aprire il menu.
  await expect.poll(async () => {
    await page.locator('#film').click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    const c = await menu.locator('[data-sn-verbo="siteMenu"] img').count();
    await page.keyboard.press('Escape');
    return c;
  }, { timeout: 15_000 }).toBe(1);
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('[data-sn-verbo="siteMenu"]')).toHaveAttribute('aria-label', 'Menu di YouTube');
  await expect(menu.locator('[data-sn-verbo="mute"]')).toHaveAttribute('aria-pressed', 'true');
  await menu.locator('[data-sn-verbo="siteMenu"]').hover();
  await expect(menu.locator('.sn-menu-nome')).toContainText('Menu del sito · YouTube');
  await page.screenshot({ path: resolve(SHOTS, 'menu-a-icone-youtube.png') });
});

test('grandezza delle icone e icone per riga si cambiano dalle Preferenze, e il menu le usa', async ({ app, openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  const menu = menuDi(page);
  const misura = () => menu.valuta(() => {
    const b = document.querySelector('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)');
    const svg = b.querySelector('svg');
    const row = document.querySelector('.sn-menu-griglia .sn-menu-row');
    return { cella: b.getBoundingClientRect().width, icona: svg.getBoundingClientRect().width, colonne: getComputedStyle(row).gridTemplateColumns.split(' ').length };
  });
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const prima = await misura();
  expect(prima.cella).toBeGreaterThanOrEqual(32);
  await page.keyboard.press('Escape');
  // La stessa porta di Preferenze e della chat: il cambio arriva alle pagine aperte.
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { icona: 28, colonne: 3 } }));
  await expect.poll(async () => {
    await page.locator('#film').click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    const m = await misura();
    await page.keyboard.press('Escape');
    return m;
  }).toEqual({ cella: 42, icona: 28, colonne: 3 });
});

test.describe('col menu nello strato sopra la scheda', () => {
  test.use({ stratoDelMenu: true });

  test('griglia, riga del nome, contorno sulla pagina e menu dell\'icona come nella pagina', async ({ app, openTab, testServer }) => {
    const img = testServer.asset(PNG, 'image/png');
    const page = await testServer.openReady(openTab, SITO(img));
    await page.locator('#copertina').click({ button: 'right' });
    const menu = menuDi(page);
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    expect(menu.superficie.url()).toMatch(/^filo:\/\/menu\//);
    const s = await statoMenu(menu);
    expect(s.testo).toEqual([]);
    const copia = menu.locator('.sn-menu-griglia [data-sn-verbo="copy"]');
    await copia.hover();
    await expect(menu.locator('.sn-menu-nome')).toHaveText('Copia · l\'immagine · C');
    // Il contorno sta nello strato, sopra l'immagine della pagina.
    const foto = await page.locator('#copertina').boundingBox();
    const contorno = await menu.locator('.sn-menu-bersaglio').first().boundingBox();
    expect(Math.abs(contorno.x + 2 - foto.x)).toBeLessThan(4);
    expect(Math.abs(contorno.y + 2 - foto.y)).toBeLessThan(4);
    // L'indirizzo dell'immagine sta nel menu dell'aeroplanino (#3069.5), dietro il «+».
    await menu.locator('.sn-menu-row-overflow').click();
    expect(await variantiDi(page, menu, 'share')).toEqual(['Condividi l\'indirizzo dell\'immagine']);
    await menu.locator('.sn-menu-sub .sn-menu-item').first().click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(img);
    // Il tasto singolo, premuto sulla scheda: a menu aperto è del menu, anche nello strato.
    await page.locator('#vai').click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    // Il tasto vero passa dal main (il tasto delle prove arriva dritto alla pagina e salterebbe quel passaggio).
    await app.evaluate(({ BrowserWindow }, u) => {
      for (const win of BrowserWindow.getAllWindows()) {
        const tab = (win._filoTabs?.tabs || []).find((t) => { try { return t.view?.webContents?.getURL() === u; } catch (_) { return false; } });
        if (!tab) continue;
        tab.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'p' });
        tab.view.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'p' });
      }
    }, page.url());
    await expect(menu.pannelli).toHaveCount(0);
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('https://esempio.it/pagina');
  });
});

test('«copia» copia la selezione quando c\'è, l\'elemento quando non c\'è', async ({ app, openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  const menu = menuDi(page);
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('testo'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const t = await page.locator('#testo').boundingBox();
  await page.mouse.click(t.x + 30, t.y + t.height / 2, { button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const s = await statoMenu(menu);
  expect(s.testo).toEqual([]);
  expect(verbi(s)).toEqual(expect.arrayContaining(['copy', 'translate', 'search', 'readAloud']));
  await page.screenshot({ path: resolve(SHOTS, 'menu-a-icone-testo.png') });
  await menu.locator('.sn-menu-griglia [data-sn-verbo="copy"]').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('Un paragrafo di prova da selezionare col mouse.');
  // Senza selezione, sull'immagine: l'immagine stessa (#3069.5: il collegamento si prende con Condividi).
  await page.evaluate(() => getSelection().removeAllRanges());
  await app.evaluate(({ clipboard }) => clipboard.clear());
  await page.locator('#foto').click({ button: 'right' });
  await menu.locator('.sn-menu-griglia [data-sn-verbo="copy"]').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.has('image/png')), { timeout: 15_000 }).toBe(true);
});

test('il menu dell\'icona si apre anche da tastiera: Maiusc+F10 o il tasto Menu sull\'icona col fuoco', async ({ openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, SITO(img));
  const menu = menuDi(page);
  for (const tasto of ['Shift+F10', 'ContextMenu']) {
    await page.locator('#foto').click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    let passi = 0;
    // Sulla copertina dentro un collegamento l'aeroplanino ha l'indirizzo dell'immagine fra le sue azioni (#3069.5).
    await page.keyboard.press('Escape');
    await page.locator('#copertina').click({ button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    await menu.locator('.sn-menu-row-overflow').click();
    while (passi++ < 30 && !(await menu.valuta(() => document.activeElement?.dataset?.snVerbo === 'share'))) await menu.tastiera.press('ArrowRight');
    await menu.tastiera.press(tasto);
    await expect(menu.locator('.sn-menu-sub .sn-menu-item'), tasto).toHaveText(['Condividi l\'indirizzo dell\'immagine']);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
});

test('la dimensione della pagina: valori e rotella seguono gli scatti di Ctrl +/−, anche oltre il 200%', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO(testServer.asset(PNG, 'image/png')));
  const menu = menuDi(page);
  const zoom = () => app.evaluate(({ BrowserWindow }, u) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const t = (win._filoTabs?.tabs || []).find((x) => { try { return x.view?.webContents?.getURL() === u; } catch (_) { return false; } });
      if (t) return Math.round(t.view.webContents.getZoomFactor() * 100);
    }
    return null;
  }, page.url());
  await app.evaluate(({ BrowserWindow }, u) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const t = (win._filoTabs?.tabs || []).find((x) => { try { return x.view?.webContents?.getURL() === u; } catch (_) { return false; } });
      if (t) t.view.webContents.setZoomFactor(2.5);
    }
  }, page.url());
  // Un clic più svelto di una mano sul «+» appena comparso, o sull'icona appena scoperta, si perderebbe.
  const apri = async () => {
    await page.mouse.click(30, 30, { button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    await quandoConta(app, page, '.sn-menu-row-overflow');
    await menu.locator('.sn-menu-row-overflow').click();
    await expect(menu.locator('[data-sn-verbo="zoom"]')).toBeVisible();
    await quandoConta(app, page, '.sn-menu-griglia [data-sn-verbo="zoom"]');
  };
  await apri();
  await expect(menu.locator('[data-sn-verbo="zoom"] .sn-menu-valore')).toHaveText('250%');
  // La rotella verso l'alto, oltre il 200%: lo scatto di Ctrl+.
  await menu.locator('[data-sn-verbo="zoom"]').hover();
  await menu.mouse.wheel(0, -100);
  await expect.poll(zoom).toBeGreaterThan(250);
  await expect(menu.locator('[data-sn-verbo="zoom"] .sn-menu-valore')).toHaveText(`${await zoom()}%`);
  await page.keyboard.press('Escape');
  // Il clic apre i valori: quello di adesso col segno, e uno scelto si applica. Adesso è quello che l'icona dice.
  await apri();
  const dopoRotella = parseInt(await menu.locator('[data-sn-verbo="zoom"] .sn-menu-valore').textContent(), 10);
  expect(dopoRotella).toBeGreaterThan(250);
  await expect.poll(zoom).toBe(dopoRotella);
  await menu.locator('[data-sn-verbo="zoom"]').click();
  const valori = menu.locator('.sn-menu-sub .sn-menu-item');
  await expect(valori.filter({ hasText: `✓ ${dopoRotella}%` })).toHaveCount(1);
  const testi = await valori.allTextContents();
  const minore = testi.map((t) => parseInt(t.replace(/[^\d]/g, ''), 10)).filter((n) => Number.isFinite(n) && n > 100 && n < dopoRotella).pop();
  expect(minore, testi.join(' | ')).toBeTruthy();
  await valori.filter({ hasText: new RegExp(`^${minore}%$`) }).click();
  await expect.poll(zoom).toBe(minore);
});

test('una voce scritta che nessun verbo riconosce tiene l\'icona che la pagina le dà, non quella generica', async ({ openTab }) => {
  const pagina = await openTab('filo://quaderno/quaderno.html');
  await pagina.waitForLoadState('domcontentloaded');
  await pagina.evaluate(() => {
    const riga = document.createElement('div');
    riga.id = 'riga-prova';
    riga.textContent = 'prova';
    riga.style.cssText = 'position:fixed;left:200px;top:200px;width:200px;height:40px;z-index:99999';
    document.body.appendChild(riga);
    window.SN_VOCI_PAGINA.push((t) => (t && t.closest && t.closest('#riga-prova')
      ? [{ type: 'item', icon: window.SN_ICONS.bell(16), label: 'Zzzvoce di prova', onClick: () => {} }] : []));
  });
  await pagina.locator('#riga-prova').click({ button: 'right' });
  const menu = menuDi(pagina);
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const uguale = await menu.valuta(() => {
    const b = document.querySelector('.sn-menu-griglia .sn-menu-row-btn[aria-label="Zzzvoce di prova"]');
    const tmp = document.createElement('div');
    tmp.innerHTML = window.SN_ICONS.bell(20);
    return !!b && b.querySelector('svg').innerHTML === tmp.querySelector('svg').innerHTML;
  });
  expect(uguale).toBe(true);
});

test('Preferenze: i limiti dei campi del tasto destro sono quelli dell\'app, e un valore fuori torna dentro', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  const campo = pref.locator('#menuIconeIcona');
  await expect(campo).toBeAttached();
  const L = await pref.evaluate(() => window.SN_CONST.MENU_ICONE_LIMITI);
  await expect(pref.locator('label[for="menuIconeIcona"]')).toContainText(`da ${L.icona[0]} a ${L.icona[1]}`);
  await expect(pref.locator('label[for="menuIconeColonne"]')).toContainText(`da ${L.colonne[0]} a ${L.colonne[1]}`);
  await expect(campo).toHaveAttribute('max', String(L.icona[1]));
  await campo.evaluate((el) => { el.closest('details')?.setAttribute('open', ''); el.scrollIntoView(); });
  await campo.fill(String(L.icona[1] + 20));
  await campo.dispatchEvent('change');
  await campo.blur();
  await expect(campo).toHaveValue(String(L.icona[1]));
  await expect.poll(() => pref.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'get_settings' })).settings?.menuIcone?.icona))
    .toBe(L.icona[1]);
});
