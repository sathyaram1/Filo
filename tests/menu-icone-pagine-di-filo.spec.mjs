// #2556 — i menu a icone propri delle pagine di Filo: una voce che toglie chiede o si annulla, passandoci sopra si vede
// che cosa se ne andrebbe, e la spiegazione dice quello che fa lì.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const icona = (menu, nome) => menu.locator(`.sn-menu-griglia [aria-label*="${nome}"]`).first();
const velo = (menu) => menu.locator('.sn-menu-velo[data-sn-effetto]');

test('Bacheca: «Rimanda» si spiega per quello che fa, «Togli dall\'elenco» mostra quale e chiede', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'np', testo: 'Il tasto Salva non salva', stato: 'non_partita', creataIl: '2026-10-04T10:00:00Z' });
  });
  const mie = () => app.evaluate(async () => (await globalThis.SN_SEGNALAZIONI_MIE.elenco()).length);
  const page = await openTab('filo://board/board.html#segnalazioni');
  const riga = page.locator('#bdMie .bd-mia-titolo').first();
  const menu = menuDi(page);
  await riga.click({ button: 'right' });
  await icona(menu, 'Rimanda').click({ button: 'right' });
  await expect(menu.sottomenu).toContainText('di nuovo');
  await expect(menu.sottomenu).not.toContainText('altro momento');
  // Le icone di un menu così non si spostano: il loro menu lo dice, invece di tacere.
  await expect(menu.sottomenu).toContainText('posto fisso');
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'bacheca-menu-icona.png') });
  await page.keyboard.press('Escape');
  await expect(menu.locator('.sn-menu')).toHaveCount(0);

  await riga.click({ button: 'right' });
  await icona(menu, 'Togli').hover();
  await expect(velo(menu)).toHaveCount(1);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'bacheca-togli-anteprima.png') });
  await icona(menu, 'Togli').click();
  await expect.poll(() => confirmText(page)).toContain('Il tasto Salva non salva');
  await clickConfirm(page, 'cancel');
  expect(await mie(), 'detto di no, resta').toBe(1);
  await riga.click({ button: 'right' });
  await icona(menu, 'Togli').click();
  await clickConfirm(page, 'ok');
  await expect.poll(mie).toBe(0);
});

test('home: passando su «Togli il timer» sbiadisce la sua carta', async ({ openTab }) => {
  const page = await openTab('filo://newtab/');
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_add_timer', label: 'Pasta', seconds: 600 }));
  const carta = page.locator('.dash-carta', { hasText: 'Pasta' });
  await expect(carta).toHaveCount(1);
  await carta.click({ button: 'right' });
  const menu = menuDi(page);
  await icona(menu, 'Togli il timer').hover();
  await expect(velo(menu)).toHaveCount(1);
  const [v, c] = [await menu.locator('.sn-menu-velo-pezzo').first().boundingBox(), await carta.boundingBox()];
  expect(Math.abs(v.width - c.width)).toBeLessThan(6);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'home-togli-timer-anteprima.png') });
});

test('Scaricamenti: «Rimuovi» mostra quale voce, e dall\'avviso torna; una fermata a metà riparte', async ({ shell, openTab, testServer, avvisi }) => {
  test.setTimeout(90_000);
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': 50_000_000, 'Content-Disposition': 'attachment; filename="grande.zip"' });
    res.write(Buffer.alloc(200_000, 1));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const sito = await testServer.openReady(openTab, `<!doctype html><body style="padding:40px"><a id="dl" href="http://127.0.0.1:${server.address().port}/grande.zip">Scarica</a></body>`);
    await sito.locator('#dl').click();
    const voce = async () => ((await shell.evaluate(() => window.filoShell.downloads.list()))?.items || []).find((x) => x.filename === 'grande.zip') || null;
    await expect.poll(async () => (await voce())?.state || null, { timeout: 15_000 }).toMatch(/progress/);
    const page = await openTab('filo://downloads/downloads.html');
    const riga = page.locator('.dl-item', { hasText: 'grande.zip' });
    await expect(riga).toBeVisible();
    await riga.click({ button: 'right' });
    const menu = menuDi(page);
    await icona(menu, 'Rimuovi').hover();
    await expect(velo(menu)).toHaveCount(1);
    await icona(menu, 'Rimuovi').click();
    await expect.poll(voce).toBe(null);
    const vista = await avvisi();
    const avviso = vista.locator('.shell-notif', { hasText: 'non è più nell’elenco' }).last();
    await expect(avviso).toBeVisible();
    await vista.screenshot({ path: resolve(SHOTS, 'scaricamenti-rimetti.png') });
    await avviso.locator('.shell-notif-action', { hasText: 'Annulla' }).click();
    await expect.poll(async () => (await voce())?.state || null, { timeout: 15_000 }).toMatch(/progress/);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test('Mazzi: «Rimuovi» toglie le dieci copie e «Rimetti» le ridà dov\'erano', async ({ app, openTab }) => {
  await app.evaluate(() => {
    const carta = {
      id: 'c-island', name: 'Island', mana_cost: '', cmc: 0, type_line: 'Basic Land — Island', colors: [], color_identity: ['U'],
      image_uris: { normal: 'https://cards.test/i.jpg', art_crop: 'https://cards.test/a.jpg' }, prices: {}, legalities: { commander: 'legal' },
      scryfall_uri: 'https://scryfall.com/card/island',
    };
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const p = new URL(String(url)).pathname;
      const body = p === '/cards/c-island' ? carta : p === '/symbology' ? { data: [] } : null;
      return { ok: !!body, status: body ? 200 : 404, json: async () => body || {} };
    });
  });
  const page = await openTab('filo://decks/decks.html');
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  const id = decodeURIComponent((await page.evaluate(() => location.hash)).replace('#/deck/', ''));
  await page.evaluate(async (x) => {
    const { MSG } = window.SN_MSG;
    const r = await chrome.runtime.sendMessage({ type: MSG.DECKS_GET, id: x });
    await chrome.runtime.sendMessage({ type: MSG.DECKS_UPDATE, deck: window.SN_DECKS.addCard(r.deck, 'c-island', { qty: 10 }).deck });
  }, id);
  await page.reload();
  const salvate = () => page.evaluate(async (x) => (await chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DECKS_GET, id: x })).deck.carte.map((c) => c.qty), id);
  const riga = page.locator('.dk-row', { hasText: 'Island' });
  await expect(riga).toContainText('10×');
  await riga.click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  await expect(riga).toHaveCount(0);
  await expect.poll(salvate).toEqual([]);
  await page.screenshot({ path: resolve(SHOTS, 'mazzi-rimetti.png') });
  await page.getByRole('button', { name: 'Rimetti' }).click();
  await expect(riga).toContainText('10×');
  await expect.poll(salvate).toEqual([10]);
});
