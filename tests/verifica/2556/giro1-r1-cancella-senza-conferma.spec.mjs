// #2556 punto 6: «Se un'azione del menu cancella senza conferma né cestino, si corregge qui». Scelta la voce, la cosa
// o c'è ancora (Filo sta chiedendo), o c'è un modo a schermo di rimetterla.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { createServer } from 'node:http';

const RIMETTI = /annulla|rimetti|ripristina/i;

// Vero se dopo la scelta l'utente può ancora tenersi la cosa: non è sparita, o un pulsante in vista la rimette.
async function siPuoTornare(page, app, cePresente) {
  await page.waitForTimeout(1200);
  if (await cePresente()) return true;
  for (const p of page.context().pages()) {
    const b = p.locator('button, [role="button"]').filter({ hasText: RIMETTI });
    for (const x of await b.all().catch(() => [])) if (await x.isVisible().catch(() => false)) return true;
  }
  return false;
}

test('r1 Bacheca: «Togli dall\'elenco» dal tasto destro toglie la segnalazione senza chiedere', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'np', testo: 'Il tasto Salva non salva', stato: 'non_partita', creataIl: '2026-10-04T10:00:00Z' });
  });
  const page = await openTab('filo://board/board.html#segnalazioni');
  const riga = page.locator('#bdMie .bd-mia').first();
  await expect(riga).toBeVisible();
  await riga.locator('.bd-mia-titolo').click({ button: 'right' });
  await menuDi(page).scegli('Togli dall’elenco');
  const resta = () => app.evaluate(async () => (await globalThis.SN_SEGNALAZIONI_MIE.elenco()).length > 0);
  expect(await siPuoTornare(page, app, resta), 'la segnalazione, mai partita, è persa').toBe(true);
});

test('r1 Scaricamenti: «Rimuovi» dal tasto destro ferma e butta uno scaricamento in corso senza chiedere', async ({ app, shell, openTab, testServer }) => {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': 50_000_000, 'Content-Disposition': 'attachment; filename="grande.zip"' });
    res.write(Buffer.alloc(200_000, 1));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const sito = await testServer.openReady(openTab, `<!doctype html><body style="padding:40px"><a id="dl" href="http://127.0.0.1:${server.address().port}/grande.zip">Scarica</a></body>`);
    await sito.locator('#dl').click();
    const voce = async () => {
      const r = await shell.evaluate(() => window.filoShell.downloads.list());
      return ((r && r.items) || []).find((x) => x.filename === 'grande.zip') || null;
    };
    await expect.poll(async () => (await voce())?.state || null, { timeout: 15_000 }).toMatch(/progress/);
    const page = await openTab('filo://downloads/downloads.html');
    const riga = page.locator('.dl-item', { hasText: 'grande.zip' });
    await expect(riga).toBeVisible();
    await riga.click({ button: 'right' });
    await menuDi(page).scegli('Rimuovi');
    expect(await siPuoTornare(page, app, async () => !!(await voce())), 'lo scaricamento è fermato e la voce è sparita').toBe(true);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test('r1 Mazzi: «Rimuovi» dal tasto destro toglie le copie di una carta senza chiedere', async ({ app, openTab }) => {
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
  const riga = page.locator('.dk-row', { hasText: 'Island' });
  await expect(riga).toContainText('10×');
  await riga.click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  const resta = async () => (await riga.count()) > 0;
  expect(await siPuoTornare(page, app, resta), 'le dieci copie sono sparite').toBe(true);
});
