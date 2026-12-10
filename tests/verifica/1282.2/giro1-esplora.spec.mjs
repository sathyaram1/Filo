// Verifica #1282.2 giro 1: l'«Annulla» in chat dopo una pagina tolta per sempre e poi risalvata e ritolta, coi passi
// della segnalazione fatti dall'interfaccia (tasto destro nelle tolte, cestino della scheda), e la variante delle 500.

import { test, expect } from '../../helpers/reteFinta.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const HOME = 'filo://home/home.html';

function pagineDi(rete) {
  const RICETTA = rete.pagina('articolo.test', '/ricette/carbonara', '<title>Carbonara</title><p>ok</p>');
  const LAGO = rete.pagina('sito.test', '/lazio/bolsena', '<title>Bolsena</title><p>ok</p>');
  return {
    RICETTA,
    SALVATE: [
      { id: 'p1', url: RICETTA, title: 'Pasta alla carbonara', favicon: '', thumbnail: '', savedAt: '2026-10-03T10:00:00.000Z' },
      { id: 'p2', url: LAGO, title: 'Campeggio sul lago di Bolsena', favicon: '', thumbnail: '', savedAt: '2026-10-02T10:00:00.000Z' },
    ],
  };
}

const semina = (app, pagine) => app.evaluate(async (_e, p) => {
  const K = globalThis.SN_CONST.STORAGE_KEYS;
  await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: p, [K.SAVED_PAGES_TOLTE]: [] });
}, pagine);
const urlsSalvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));

test('i passi della segnalazione dall\'interfaccia: tolta per sempre dal tasto destro, risalvata, ritolta col cestino; l\'«Annulla» in chat la rimette', async ({ app, rete, openTab }) => {
  test.setTimeout(90_000);
  const { SALVATE, RICETTA } = pagineDi(rete);
  await semina(app, SALVATE);
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] }]);
    const chat = await home(app);
    await chiedi(chat, 'togli dalle salvate quella della carbonara');
    const annulla = chat.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });

    const lista = await openTab(HOME);
    await lista.locator('#openTolte').click();
    await expect(lista.locator('#title')).toHaveText('Tolte di recente');
    await lista.locator('#grid .sn-card[data-page-id="p1"]').click({ button: 'right' });
    await menuDi(lista).scegli('Togli per sempre');
    await expect(lista.locator('#grid .sn-card[data-page-id="p1"]')).toHaveCount(0);

    // Risalvata dal sito, come «Salva per dopo» su un link.
    await lista.evaluate((u) => chrome.runtime.sendMessage({ type: 'save_link', url: u, title: 'Pasta alla carbonara' }), RICETTA);
    await expect(lista.locator('#title')).toHaveText('Aperti per dopo', { timeout: 5000 });
    const nuova = lista.locator('#grid .sn-card', { hasText: 'Pasta alla carbonara' });
    await expect(nuova).toHaveCount(1, { timeout: 5000 });
    await nuova.locator('.sn-card-action').click();
    await expect(nuova).toHaveCount(0);
    await lista.keyboard.press('Escape');
    await lista.locator('#openTolte').click();
    await expect(lista.locator('#grid .sn-card', { hasText: 'Pasta alla carbonara' })).toHaveCount(1);

    await chat.bringToFront();
    await annulla.click();
    await expect(chat.locator('.dash-action-btn', { hasText: 'Rimessa in lista' })).toHaveCount(1, { timeout: 5000 });
    await expect(chat.locator('.dash-action-btn', { hasText: 'non c’è più' })).toHaveCount(0);
    expect(await urlsSalvate(app)).toContain(RICETTA);
  } finally {
    await ripristina(app);
  }
});

test('uscita dalle tolte oltre il tetto, poi risalvata e ritolta: l\'«Annulla» in chat la rimette', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const { SALVATE, RICETTA } = pagineDi(rete);
  await semina(app, SALVATE);
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] }]);
    const chat = await home(app);
    await chiedi(chat, 'togli dalle salvate quella della carbonara');
    const annulla = chat.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    const esito = await app.evaluate(async (_e, u) => {
      const SP = globalThis.SN_SAVED_PAGES;
      const K = globalThis.SN_CONST.STORAGE_KEYS;
      const tetto = globalThis.SN_CONST.SAVED_PAGES_TOLTE_LIMIT || 500;
      const altre = Array.from({ length: tetto }, (_, i) => ({ id: `x${i}`, url: `https://altro.example/${i}`, title: `Altra ${i}`, favicon: '', thumbnail: '', savedAt: '2026-01-01T00:00:00.000Z', toltaAt: '2026-11-01T00:00:00.000Z', indice: 0 }));
      const prima = (await SP.listaTolte()).filter((p) => p.id === 'p1');
      await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES_TOLTE]: altre });
      const v = await SP.save({ url: u, title: 'Pasta alla carbonara' });
      await SP.remove(v.id);
      return { prima: prima.length, nuovoId: v.id, inTolte: (await SP.listaTolte()).some((p) => p.url === u) };
    }, RICETTA);
    expect(esito.prima).toBe(1);
    expect(esito.nuovoId).not.toBe('p1');
    expect(esito.inTolte).toBe(true);

    await annulla.click();
    await expect(chat.locator('.dash-action-btn', { hasText: 'Rimessa in lista' })).toHaveCount(1, { timeout: 5000 });
    expect(await urlsSalvate(app)).toContain(RICETTA);
  } finally {
    await ripristina(app);
  }
});

test('«non c’è più» detto una volta, poi risalvata e ritolta: l\'«Annulla» in chat la rimette ancora', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const { SALVATE, RICETTA } = pagineDi(rete);
  await semina(app, SALVATE);
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] }]);
    const chat = await home(app);
    await chiedi(chat, 'togli dalle salvate quella della carbonara');
    const annulla = chat.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    await app.evaluate(() => globalThis.SN_SAVED_PAGES.dimentica('p1'));
    await annulla.click();
    await expect(chat.locator('.dash-action-btn', { hasText: 'non c’è più' })).toHaveCount(1, { timeout: 5000 });
    await app.evaluate(async (_e, u) => {
      const SP = globalThis.SN_SAVED_PAGES;
      const v = await SP.save({ url: u, title: 'Pasta alla carbonara' });
      await SP.remove(v.id);
    }, RICETTA);
    await chat.reload();
    await expect(chat.locator('#input')).toBeVisible({ timeout: 8000 });
    const bottone = chat.locator('.dash-action-btn').filter({ hasText: /Annulla|non c’è più|Rimessa/ });
    await expect(bottone).toHaveCount(1, { timeout: 10_000 });
    await expect(bottone).toBeEnabled();
  } finally {
    await ripristina(app);
  }
});
