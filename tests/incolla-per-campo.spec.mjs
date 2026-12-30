// #2557 — si copia una volta con tutte le forme, e «Incolla» sceglie dal campo: testo col collegamento o immagine dove si
// formatta, l'indirizzo dove si aspetta un indirizzo, la forma semplice altrove; «Incolla come» offre le altre.
// Le regole: src/shared/formeAppunti.js; la copia: src/main/services/copiaUnica.js; l'incolla: src/content/incolla.js.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { apriCronologia, cliccaNellaCronologia, htmlNegliAppunti, statoCronologia } from './helpers/cronologiaAppunti.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAfElEQVR4nAXBkQIAIAxF0T4sjuM4jsePx+PxOI7vZ3VOwzrqeCc62anO7bzesIEGPohBDmpwB280bKKJT2KSk5rcyZsNW2jhi1jkohZ38VbDNtr4Jja5qc3dvN2wgw5+iEMe6nAP7zTMkOFGGGmUcY1nDRMSLkKkKHHF0wef/nCBGwtw9wAAAABJRU5ErkJggg==', 'base64');
const LINK = 'https://esempio.test/articolo?a=1&b=2';
const ALTRO = 'https://altro.test/pagina';

const PAGINA = (img) => `<!doctype html><html><head><title>Prova</title></head><body style="margin:0;padding:24px;font:16px sans-serif">
  <p><a id="link" href="${LINK.replace(/&/g, '&amp;')}">leggi di più</a></p>
  <p id="testo">Parte da <a href="${LINK.replace(/&/g, '&amp;')}">questo articolo</a> in <b>grassetto</b>.</p>
  <p id="due">Uno è <a href="${LINK.replace(/&/g, '&amp;')}">qui</a>, l'altro <a href="${ALTRO}">là</a>.</p>
  <a href="${LINK.replace(/&/g, '&amp;')}"><img id="foto" src="${img}" width="160" height="90" alt="Un quadratino"></a>
  <div id="ricco" contenteditable="true" style="border:1px solid;min-height:40px;margin:12px 0"></div>
  <p><input id="indirizzo" type="url" style="width:420px"></p>
  <p><input id="semplice" type="text" style="width:420px"></p>
  <p><input id="posta" type="email" style="width:420px"></p>
  <div id="solotesto" contenteditable="plaintext-only" style="border:1px solid;min-height:24px"></div>
</body></html>`;

async function apri(app, openTab, testServer) {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, PAGINA(img));
  await page.waitForFunction(() => document.getElementById('foto').complete);
  await app.evaluate(({ clipboard }) => clipboard.clear());
  return { page, img };
}

const negliAppunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const valore = (page, sel) => page.locator(sel).evaluate((el) => ('value' in el ? el.value : el.innerHTML));

async function incolla(page, sel) {
  await page.locator(sel).click({ button: 'right' });
  await menuDi(page).incolla.click();
}

// L'incolla del browser, quella di Ctrl+V: il tasto dato dal protocollo di prova non la fa partire.
async function ctrlV(app, page, sel) {
  await page.locator(sel).click();
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).paste(), page.url());
}

const davanti = (app, page) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = w._filoTabs?.tabs.find((x) => x.view.webContents.getURL().split('#')[0] === u);
    if (t) w._filoTabs.activate(t.id);
  }
}, page.url().split('#')[0]);

async function copiaSelezione(page, sel) {
  await page.locator(sel).evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  await page.locator(sel).click({ button: 'right', position: { x: 12, y: 8 } });
  await menuDi(page).icona('copy').click();
}

async function copiaImmagine(app, page) {
  await page.locator('#foto').click({ button: 'right' });
  await menuDi(page).locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-verbo="copy"]').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.has('image/png')), { timeout: 15_000 }).toBe(true);
}

test('un collegamento copiato col tasto destro: testo col collegamento, solo indirizzo, solo indirizzo', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await page.locator('#link').click({ button: 'right' });
  await menuDi(page).scegli('Condividi');
  await expect.poll(() => negliAppunti(app)).toBe(LINK);

  await incolla(page, '#ricco');
  const nelRicco = page.locator('#ricco a');
  await expect(nelRicco).toHaveText('leggi di più');
  await expect(nelRicco).toHaveAttribute('href', LINK);
  await incolla(page, '#indirizzo');
  await expect(page.locator('#indirizzo')).toHaveValue(LINK);
  await incolla(page, '#semplice');
  await expect(page.locator('#semplice')).toHaveValue(LINK);

  // Ctrl+V fa la stessa scelta.
  for (const sel of ['#ricco', '#indirizzo', '#semplice']) await page.locator(sel).evaluate((el) => { if ('value' in el) el.value = ''; else el.innerHTML = ''; });
  await ctrlV(app, page, '#ricco');
  await expect(nelRicco).toHaveText('leggi di più');
  await expect(nelRicco).toHaveAttribute('href', LINK);
  await ctrlV(app, page, '#indirizzo');
  await expect(page.locator('#indirizzo')).toHaveValue(LINK);
  await ctrlV(app, page, '#semplice');
  await expect(page.locator('#semplice')).toHaveValue(LINK);
});

test('un\'immagine dentro un collegamento: l\'immagine dove si formatta, il suo indirizzo negli altri', async ({ app, openTab, testServer }) => {
  const { page, img } = await apri(app, openTab, testServer);
  await copiaImmagine(app, page);
  expect(await negliAppunti(app)).toBe(img);

  await incolla(page, '#ricco');
  await expect(page.locator('#ricco img')).toHaveCount(1);
  await expect(page.locator('#ricco a')).toHaveAttribute('href', LINK);
  await incolla(page, '#indirizzo');
  await expect(page.locator('#indirizzo')).toHaveValue(img);
  await incolla(page, '#semplice');
  await expect(page.locator('#semplice')).toHaveValue(img);

  // L'indirizzo del collegamento attorno resta negli appunti, a un clic.
  const s = await apriCronologia(app, page, '#semplice');
  expect(s.forme.map((f) => f.forma)).toEqual(['indirizzoLink']);
  await page.locator('#semplice').evaluate((el) => { el.value = ''; });
  await cliccaNellaCronologia(page, s.forme[0].centro);
  await expect(page.locator('#semplice')).toHaveValue(LINK);
});

test('una selezione con un collegamento: ogni campo la sua forma, e «Incolla come» dà le altre che ci sono', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await copiaSelezione(page, '#testo');
  await expect.poll(() => negliAppunti(app)).toBe('Parte da questo articolo in grassetto.');

  await incolla(page, '#ricco');
  await expect(page.locator('#ricco a')).toHaveAttribute('href', LINK);
  await expect(page.locator('#ricco b')).toHaveText('grassetto');
  await ctrlV(app, page, '#indirizzo');
  await expect(page.locator('#indirizzo')).toHaveValue(LINK);

  const attese = {
    '#semplice': { indirizzo: LINK, parentesi: `Parte da questo articolo (${LINK}) in grassetto.` },
    '#indirizzo': { testo: 'Parte da questo articolo in grassetto.', parentesi: `Parte da questo articolo (${LINK}) in grassetto.` },
  };
  for (const [sel, forme] of Object.entries(attese)) {
    for (const [forma, testo] of Object.entries(forme)) {
      await page.locator(sel).evaluate((el) => { el.value = ''; });
      const s = await apriCronologia(app, page, sel);
      expect(s.forme.map((f) => f.forma), sel).toEqual(Object.keys(forme));
      await cliccaNellaCronologia(page, s.forme.find((f) => f.forma === forma).centro);
      await expect(page.locator(sel), `${sel} ${forma}`).toHaveValue(testo);
    }
  }
  // «Solo testo» in un campo che si formatta toglie il collegamento e il grassetto.
  await page.locator('#ricco').evaluate((el) => { el.innerHTML = ''; });
  const s = await apriCronologia(app, page, '#ricco');
  await cliccaNellaCronologia(page, s.forme.find((f) => f.forma === 'testo').centro);
  await expect.poll(() => valore(page, '#ricco')).toBe('Parte da questo articolo in grassetto.');
});

test('una voce con un collegamento scelta dalla cronologia prende la forma del campo, come una copia fresca', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await copiaSelezione(page, '#testo');
  await expect.poll(() => negliAppunti(app)).toBe('Parte da questo articolo in grassetto.');
  const scegli = async (sel) => {
    await app.evaluate(({ clipboard }) => clipboard.writeText('copiato dopo'));
    const s = await apriCronologia(app, page, sel);
    await cliccaNellaCronologia(page, s.voci.find((v) => v.testo.includes('questo articolo')).incolla);
  };
  await scegli('#ricco');
  await expect(page.locator('#ricco a')).toHaveAttribute('href', LINK);
  await expect(page.locator('#ricco a')).toHaveText('questo articolo');
  await expect(page.locator('#ricco')).toHaveText('Parte da questo articolo in grassetto.');
  await scegli('#indirizzo');
  await expect(page.locator('#indirizzo')).toHaveValue(LINK);
});

test('una schermata 4K in cronologia ha una miniatura piccola, senza cui l\'elenco si ferma per secondi, e si incolla intera', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await app.evaluate(async ({ nativeImage }) => {
    const [w, h] = [3840, 2160];
    const b = Buffer.alloc(w * h * 4, 255);
    for (let i = 0; i < w * 190 * 4; i++) if (i % 4 !== 3) b[i] = (Math.random() * 256) | 0;
    const png = nativeImage.createFromBitmap(b, { width: w, height: h }).toPNG().toString('base64');
    await globalThis.__filoAppunti.aggiungi({ type: 'image', dataUrl: `data:image/png;base64,${png}`, description: 'schermata' }, { da: 'filo' });
  });
  const s = await apriCronologia(app, page, '#ricco');
  const peso = async () => (await statoCronologia(app, page)).voci[0].miniatura?.length || 0;
  await expect.poll(peso, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(await peso()).toBeLessThan(200_000);
  await cliccaNellaCronologia(page, s.voci[0].incolla);
  await expect.poll(() => page.locator('#ricco').evaluate((el) => el.querySelector('img')?.naturalWidth || 0), { timeout: 15_000 }).toBe(3840);
});

test('un indirizzo di posta copiato dal collegamento è buono per il campo email, e resta un collegamento dove si formatta', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await page.locator('#link').evaluate((a) => { a.href = 'mailto:anna@esempio.test?subject=Ciao'; a.textContent = 'scrivimi'; });
  await page.locator('#link').click({ button: 'right' });
  await menuDi(page).scegli('Condividi');
  await expect.poll(() => negliAppunti(app)).toBe('anna@esempio.test');
  await incolla(page, '#posta');
  await expect(page.locator('#posta')).toHaveValue('anna@esempio.test');
  expect(await page.locator('#posta').evaluate((el) => el.checkValidity())).toBe(true);
  await incolla(page, '#ricco');
  await expect(page.locator('#ricco a')).toHaveAttribute('href', 'mailto:anna@esempio.test?subject=Ciao');
  await expect(page.locator('#ricco a')).toHaveText('scrivimi');
});

test('un campo che accetta solo testo semplice riceve il testo da «Incolla»', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await copiaSelezione(page, '#testo');
  await expect.poll(() => negliAppunti(app)).toBe('Parte da questo articolo in grassetto.');
  await incolla(page, '#solotesto');
  await expect.poll(() => valore(page, '#solotesto')).toBe('Parte da questo articolo in grassetto.');
});

test('se il main non riesce a scrivere gli appunti la copia la fa la pagina, con la formattazione, e finisce in cronologia', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await app.evaluate(({ ipcMain }) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', (e, m) => (m && m.type === 'copy_text_to_clipboard' ? { ok: false } : sotto(e, m)));
  });
  await copiaSelezione(page, '#testo');
  await expect.poll(() => negliAppunti(app)).toBe('Parte da questo articolo in grassetto.');
  expect(await htmlNegliAppunti(app)).toContain('questo articolo</a>');
  await expect.poll(() => app.evaluate(async () => {
    const v = (await globalThis.__filoAppunti.leggi())[0];
    return v ? `${v.da} ${v.html || ''}` : '';
  })).toMatch(/^sito:.*questo articolo<\/a>/s);
});

test('le forme che gli appunti non hanno non compaiono: due collegamenti non danno un indirizzo solo, un testo nudo niente', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await copiaSelezione(page, '#due');
  await expect.poll(() => negliAppunti(app)).toBe('Uno è qui, l\'altro là.');
  let s = await apriCronologia(app, page, '#semplice');
  expect(s.forme.map((f) => f.forma)).toEqual(['parentesi']);
  await cliccaNellaCronologia(page, s.forme[0].centro);
  await expect(page.locator('#semplice')).toHaveValue(`Uno è qui (${LINK}), l'altro là (${ALTRO}).`);

  await app.evaluate(({ clipboard }) => clipboard.writeText('solo parole'));
  s = await apriCronologia(app, page, '#ricco');
  expect(s.forme).toEqual([]);
});

// Le forme di un altro programma, come le mette negli appunti.
const daFuori = (app, testo, html) => app.evaluate(({ clipboard, ClipboardItem }, d) => clipboard.write([new ClipboardItem({
  'text/plain': new Blob([d.testo], { type: 'text/plain' }), 'text/html': new Blob([d.html], { type: 'text/html' }),
})]), { testo, html });
const spessore = (page, parola) => page.locator('#ricco').evaluate((el, p) => {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes(p)) return Number(getComputedStyle(n.parentElement).fontWeight);
  return 0;
}, parola);

test('ciò che viene da un altro programma tiene il suo aspetto: il grassetto di Google Documenti, i rientri di un editor di codice', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  // Google Documenti avvolge tutto in un <b> che non è grassetto: senza gli stili diventava grassetta la frase intera.
  await daFuori(app, 'Testo normale con grassetto', '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:400">Testo normale con </span><span style="font-weight:700">grassetto</span></p></b>');
  await incolla(page, '#ricco');
  await expect(page.locator('#ricco')).toContainText('Testo normale con grassetto');
  expect([await spessore(page, 'normale'), await spessore(page, 'grassetto')]).toEqual([400, 700]);

  await page.locator('#ricco').evaluate((el) => { el.innerHTML = ''; });
  const codice = 'function x() {\n    return 1;\n}';
  await daFuori(app, codice, '<meta charset="utf-8"><div style="font-family:monospace;white-space:pre;"><div><span>function x() {</span></div><div><span>    return 1;</span></div><div><span>}</span></div></div>');
  await incolla(page, '#ricco');
  await expect(page.locator('#ricco')).toContainText('return 1;');
  expect(await page.locator('#ricco').evaluate((el) => el.innerText.replace(/\u00a0/g, ' ').trim())).toBe(codice);
});

test('un collegamento che non è un sito (magnet) si incolla con le sue parole, nella pagina e nell\'Editor', async ({ app, openTab, testServer }) => {
  const MAGNET = 'magnet:?xt=urn:btih:abcdef0123456789&dn=archivio';
  const { page } = await apri(app, openTab, testServer);
  await page.locator('#link').evaluate((a, u) => { a.href = u; }, MAGNET);
  await page.locator('#link').click({ button: 'right' });
  await menuDi(page).scegli('Condividi');
  await expect.poll(() => negliAppunti(app)).toBe(MAGNET);
  await incolla(page, '#ricco');
  await expect(page.locator('#ricco a')).toHaveAttribute('href', MAGNET);
  await expect(page.locator('#ricco a')).toHaveText('leggi di più');
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await ctrlV(app, editor, '#doc');
  await expect(editor.locator('#doc a')).toHaveAttribute('href', MAGNET);
  await expect(editor.locator('#doc a')).toHaveText('leggi di più');
});

test('nel documento dell\'editor entrano il testo coi suoi collegamenti e l\'immagine, e restano dopo il salvataggio', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await copiaSelezione(page, '#testo');
  await expect.poll(() => negliAppunti(app)).toContain('questo articolo');
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await ctrlV(app, editor, '#doc');
  await expect(editor.locator('#doc a')).toHaveAttribute('href', LINK);
  await expect(editor.locator('#doc')).toContainText('Parte da questo articolo in grassetto.');
  // Il foglio resta pulito: della sorgente entrano i collegamenti, non lo stile.
  await expect(editor.locator('#doc b, #doc strong')).toHaveCount(0);

  await davanti(app, page);
  await copiaImmagine(app, page);
  await davanti(app, editor);
  await ctrlV(app, editor, '#doc');
  await expect(editor.locator('#doc img')).toHaveAttribute('src', /^data:image\/png/);
  await editor.keyboard.press('Control+s');
  await expect(editor.locator('.ed-save-state')).toHaveText('Salvato');
  await editor.reload();
  await expect(editor.locator('#doc img')).toHaveAttribute('src', /^data:image\/png/);
  await expect(editor.locator('#doc a:has(img)')).toHaveAttribute('href', LINK);
  await expect(editor.locator('#doc a', { hasText: 'questo articolo' })).toHaveAttribute('href', LINK);
});
