// #2586.2 — un menu delle pagine di Filo più lungo del suo riquadro si scorre con la rotella fino all'ultima voce: lo
// scorrimento del suo elenco, o di un campo lì dentro, non lo chiude, e in fondo la rotella non passa alla pagina.
// Lo scorrimento della pagina lo chiude ancora. Sentinella: tests/unit/menuScorrimentoPrima.test.mjs.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { aggiungiStrumento, strumento } from './helpers/strumentiEditor.mjs';

const fotogrammi = (page, ms = 200) => page.evaluate((t) => new Promise((ok) => {
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, t)));
}), ms);

// Le pagine di Filo aprono il menu a icone; il menu scritto è quello di quando le icone non ci sono, e qui è più basso
// delle sue voci, come con un elenco lungo. La pagina sotto può scorrere: è lei che chiuderebbe il menu.
async function menuScrittoEBasso(page) {
  await page.waitForFunction(() => !!window.SN_MENU && !!window.SN_MENU_ICONS, null, { timeout: 10_000 });
  await page.evaluate(() => {
    window.SN_MENU_ICONS.apriVoci = () => false;
    const stile = document.createElement('style');
    stile.textContent = '.sn-select-pop { max-height: 64px !important; }';
    document.head.appendChild(stile);
  });
}
async function paginaCheScorre(page) {
  await page.evaluate(() => {
    const spazio = document.createElement('div');
    spazio.style.height = '4000px';
    document.body.appendChild(spazio);
  });
}
const pagina = (page) => page.evaluate(() => document.scrollingElement.scrollTop);
const resto = (elenco) => elenco.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);

// La rotella sopra il menu arriva in fondo e va oltre; l'ultima voce è lì da cliccare.
async function siScorreFinoInFondo(page, menu, elenco = menu) {
  await expect(menu).toBeVisible();
  expect(await resto(elenco), 'l’elenco è più lungo del riquadro').toBeGreaterThan(4);
  const partenza = await pagina(page);
  await fotogrammi(page); // gli ascolti del menu partono un attimo dopo l'apertura
  const r = await elenco.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.wheel(0, 30);
  await fotogrammi(page);
  await expect(menu, 'la rotella sull’elenco non chiude il menu').toBeVisible();
  expect(await elenco.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await page.mouse.wheel(0, 4000);
  await expect.poll(() => resto(elenco)).toBeLessThan(2);
  await fotogrammi(page);
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 200); await fotogrammi(page); }
  await expect(menu, 'arrivati in fondo il menu resta').toBeVisible();
  expect(await pagina(page), 'la pagina sotto è rimasta ferma').toBe(partenza);
}
async function laPaginaLoChiude(page, menu) {
  const r = await menu.boundingBox();
  const vista = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  await page.mouse.move(r.x > vista.w / 2 ? 20 : vista.w - 40, r.y > vista.h / 2 ? 120 : vista.h - 40);
  await page.mouse.wheel(0, 200);
  await expect(menu).toBeHidden();
}

test('Aperti per dopo: nel menu di una scheda si arriva all’ultima voce, e un nome lungo scritto lì dentro resta', async ({ openTab }) => {
  const page = await openTab('filo://home/home.html');
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      savedPages: [{ id: 'a', url: 'https://example.com/a', title: 'Pagina A', favicon: '', thumbnail: '', savedAt: new Date().toISOString() }],
    });
  });
  await page.reload();
  const scheda = page.locator('#grid .sn-card[data-page-id="a"]');
  await expect(scheda).toBeVisible();
  await menuScrittoEBasso(page);
  await paginaCheScorre(page);
  const menu = page.locator('.home-ctxmenu');

  await scheda.click({ button: 'right' });
  await siScorreFinoInFondo(page, menu);
  await laPaginaLoChiude(page, menu);

  // Un campo nel menu (com'era «Nuova categoria»): il testo che scorre nel campo non chiude niente.
  await scheda.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await fotogrammi(page);
  await menu.evaluate((m) => {
    const campo = document.createElement('input');
    campo.id = 'campoProva';
    campo.style.cssText = 'width:120px;display:block';
    campo.addEventListener('keydown', (e) => e.stopPropagation());
    m.prepend(campo);
    m.scrollTop = 0;
  });
  const campo = page.locator('#campoProva');
  await campo.click();
  const nome = 'ricette della nonna per le feste di Natale con tutta la famiglia';
  await page.keyboard.insertText(nome);
  const r = await campo.boundingBox();
  await page.mouse.move(r.x + 20, r.y + r.height / 2);
  await page.mouse.wheel(-60, 0);
  await page.mouse.wheel(60, 0);
  await fotogrammi(page);
  await expect(menu).toBeVisible();
  await expect(campo).toHaveValue(nome);

  // L'ultima voce raggiunta con la rotella fa la sua cosa.
  await campo.evaluate((c) => c.remove());
  await siScorreFinoInFondo(page, menu);
  const ultima = menu.locator('.sn-select-option').last();
  const u = await ultima.boundingBox();
  await page.mouse.click(u.x + 20, u.y + u.height / 2);
  await expect(menu).toBeHidden();
  await expect(scheda).toHaveCount(0);
});

test('Bacheca: il menu di una propria segnalazione si scorre fino in fondo', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'np', testo: 'Il tasto Salva non salva', stato: 'non_partita', creataIl: '2026-10-04T10:00:00Z' });
  });
  const page = await openTab('filo://board/board.html#segnalazioni');
  const titolo = page.locator('#bdMie .bd-mia .bd-mia-titolo').first();
  await expect(titolo).toBeVisible();
  await menuScrittoEBasso(page);
  await paginaCheScorre(page);
  await titolo.click({ button: 'right' });
  const menu = page.locator('.bd-mia-menu');
  await siScorreFinoInFondo(page, menu);
  await laPaginaLoChiude(page, menu);
});

test('Scaricamenti: il menu di una voce si scorre fino in fondo', async ({ openTab, testServer }) => {
  const FILE = Buffer.from('%PDF-1.4\n' + 'x'.repeat(2048));
  const srv = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': FILE.length, 'Content-Disposition': 'attachment; filename="lungo.pdf"' });
    res.end(FILE);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const sito = await testServer.openReady(openTab, `<!doctype html><body><a id="dl" href="http://127.0.0.1:${srv.address().port}/lungo.pdf">giù</a></body>`);
    await sito.locator('#dl').click();
    const page = await openTab('filo://downloads/downloads.html');
    const voce = page.locator('.dl-item[data-state="completed"]').first();
    await expect(voce).toBeVisible({ timeout: 15_000 });
    await menuScrittoEBasso(page);
    await paginaCheScorre(page);
    await voce.click({ button: 'right' });
    const menu = page.locator('.dl-ctxmenu');
    await siScorreFinoInFondo(page, menu);
    await laPaginaLoChiude(page, menu);
  } finally {
    srv.close();
  }
});

test('Rinomina: il menu si scorre fino in fondo', async ({ openTab }) => {
  const page = await openTab('filo://downloads/downloads.html');
  await page.waitForFunction(() => !!window.SN_RINOMINA_UI);
  await menuScrittoEBasso(page);
  await paginaCheScorre(page);
  await page.evaluate(() => { window.SN_RINOMINA_UI.menu(300, 200, ['Uno', 'Due', 'Tre', 'Quattro'].map((n) => [n, () => {}])); });
  const menu = page.locator('.sn-rinomina-menu');
  await siScorreFinoInFondo(page, menu);
  await laPaginaLoChiude(page, menu);
});

test('Editor: il menu del titolo e la tendina dei font si scorrono fino in fondo', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#docSwitch');
  await aggiungiStrumento(page, 'font');
  await paginaCheScorre(page);
  const mod = strumento(page, 'font');
  await mod.locator('.ed-font-button').click();
  await siScorreFinoInFondo(page, mod.locator('.ed-font-pop'), mod.locator('.ed-font-list'));
  await page.keyboard.press('Escape');

  await menuScrittoEBasso(page);
  await page.locator('#docSwitch').click({ button: 'right' });
  const menu = page.locator('.ed-title-ctxmenu');
  await siScorreFinoInFondo(page, menu);
  await laPaginaLoChiude(page, menu);
});

// Il menu di Gestione resta scritto anche con le icone: valori da scegliere, o la storia dei cambi sotto le voci.
test('Gestione: un menu con tante voci si scorre fino all’ultima, e quella si sceglie', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => !!window.SN_MANAGE_MENU && !!window.SN_MENU, null, { timeout: 10_000 });
  await paginaCheScorre(page);
  const apri = () => page.evaluate(() => {
    window.SN_MANAGE_MENU.apri(300, 200, Array.from({ length: 15 }, (_, i) => ({
      testo: `Voce ${i + 1}`, radio: true, acceso: i === 0, azione: () => { window.__scelta = i + 1; },
    })), { spiegazione: 'Tu l’hai cambiata ieri.' });
  });
  const menu = page.locator('.mg-ctxmenu');
  await apri();
  await siScorreFinoInFondo(page, menu);
  const u = await menu.locator('.sn-select-option').last().boundingBox();
  await page.mouse.click(u.x + 20, u.y + u.height / 2);
  expect(await page.evaluate(() => window.__scelta)).toBe(15);
  await apri();
  await fotogrammi(page);
  await laPaginaLoChiude(page, menu);
});
