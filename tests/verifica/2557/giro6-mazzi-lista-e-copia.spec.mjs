// #2557 dopo il secondo riallineamento: nella chat dei Mazzi la lista di carte arrivata da main (#1269) e la copia
// completa di una risposta (#2557) stanno nella stessa bolla.

import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi } from '../../helpers/mazziFinti.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { htmlNegliAppunti } from '../../helpers/cronologiaAppunti.mjs';

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

test('Mazzi: sotto la lista di carte si copia la risposta col collegamento, e la lista resta viva', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(() => {
    const carta = (id, name, cmc) => ({
      id, name, cmc, mana_cost: `{${cmc}}`, type_line: 'Instant', colors: ['R'], color_identity: ['R'],
      image_uris: { normal: `https://cards.test/${id}.jpg`, art_crop: `https://cards.test/${id}-art.jpg` },
      prices: { eur: '0.50' }, legalities: { commander: 'legal' }, scryfall_uri: `https://scryfall.com/card/${id}`,
    });
    const CARTE = [carta('c1', 'Lightning Bolt', 1), carta('c2', 'Shock', 2), carta('c3', 'Fireblast', 3)];
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      let body = CARTE.find((c) => u.pathname === `/cards/${c.id}`) || null;
      if (u.pathname === '/cards/search') body = { data: CARTE, has_more: false, total_cards: CARTE.length };
      if (u.pathname === '/symbology') body = { data: [] };
      return body ? { ok: true, status: 200, json: async () => body } : { ok: false, status: 404, json: async () => ({ object: 'error' }) };
    });
    // Il giudice scarta la terza carta.
    const vero = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (args) => (
      /CARTE CANDIDATE/.test(String(args.messages[args.messages.length - 1].content || ''))
        ? { text: '{"keep":[1,2]}', model: args.attempts[0].model, provider: args.attempts[0].provider, usage: {} }
        : vero(args));
  });
  await giriMazzi(app, [
    { toolCalls: [{ name: 'cerca_carte', arguments: { query: 'o:damage', criterio: 'fa danni', titolo: 'carte che fanno danni' } }] },
    { text: 'Prendi [[Shock]] e leggi [la guida](https://guida.test/danni).' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await page.click('#newDeck');
  await page.fill('#chatInput', 'carte che fanno danni');
  await page.press('#chatInput', 'Enter');
  const bolla = page.locator('.dk-msg-bot').last();
  await expect(bolla.locator('.dk-msg-text')).toContainText('la guida', { timeout: 15_000 });
  const righe = bolla.locator('.dk-cardlist:not(.dk-discarded) .dk-row');
  await expect(righe).toHaveCount(2);

  for (const via of ['tasto', 'menu']) {
    await app.evaluate(({ clipboard }) => clipboard.writeText('niente'));
    if (via === 'tasto') {
      await bolla.hover();
      await bolla.getByRole('button', { name: 'Copia' }).click();
    } else {
      await bolla.locator('.dk-msg-text').click({ button: 'right' });
      await menuDi(page).voce('Copia il messaggio').first().click();
    }
    await expect.poll(() => appunti(app)).toContain('Prendi Shock e leggi la guida');
    expect(await appunti(app)).not.toMatch(/Lightning Bolt|Mostra anche|\[\[/);
    expect(await htmlNegliAppunti(app)).toContain('<a href="https://guida.test/danni"');
  }

  await bolla.locator('[data-toggle-discarded]').click();
  await expect(bolla.locator('.dk-discarded .dk-row')).toHaveCount(1);
  await bolla.locator('[data-toggle-list]').click();
  await expect(righe).toHaveCount(0);
  await bolla.locator('[data-toggle-list]').click();
  await expect(righe).toHaveCount(2);
});
