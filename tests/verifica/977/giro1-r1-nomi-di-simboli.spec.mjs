// #977 giro 1, r1: nomi che differiscono solo per simboli o emoji; Filo agisce sul mazzo aperto e confonde i tag.
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi } from '../../helpers/mazziFinti.mjs';
import { mockScryfall, mazzo, chiedi, leggi, un } from './aiuti.mjs';

const ha = async (page, id, carta) => (await leggi(page, id)).carte.some((c) => c.scryfall_id === carta);

for (const [altroNome, questoNome] of [['🔥🔥', 'Prova'], ['Rosso 💧', 'Rosso 🔥']]) {
  test(`r1 «togli Shock dal mazzo ${altroNome}» col mazzo «${questoNome}» aperto toglie da quello nominato`, async ({ app, openTab }) => {
    await mockScryfall(app);
    const page = await openTab('filo://decks/decks.html');
    await page.waitForLoadState('domcontentloaded');
    const altro = await mazzo(page, altroNome);
    const questo = await mazzo(page, questoNome);
    await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Shock' }], mazzo: altroNome }));
    await chiedi(page, `togli shock dal mazzo ${altroNome}`);
    expect({ aperto: await ha(page, questo, 'shock'), nominato: await ha(page, altro, 'shock') }).toEqual({ aperto: true, nominato: false });
  });
}

test('r1 due tag fatti di emoji restano due tag', async ({ app, openTab }) => {
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await mazzo(page, 'Prova');
  await giriMazzi(app, [...un('cambia_tag', { carte: [{ nome: 'Lightning Bolt' }], aggiungi: ['⭐'] }), ...un('cambia_tag', { carte: [{ nome: 'Shock' }], aggiungi: ['🔥'] })]);
  await chiedi(page, 'tag ⭐ a bolt');
  await chiedi(page, 'tag 🔥 a shock');
  expect((await leggi(page, id)).carte.find((c) => c.scryfall_id === 'shock').tags).toEqual(['🔥']);
});
