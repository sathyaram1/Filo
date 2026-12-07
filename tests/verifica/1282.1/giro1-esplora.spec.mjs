// #1282.1 giro 1 — esplorazione del verificatore: tolte senza doppioni, «Annulla» della chat su una pagina che non
// c'è più, e salvare per dopo un link che porta dati letti pesa come aprirlo.
import { test, expect } from '../../helpers/reteFinta.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const KS = (app) => app.evaluate(() => globalThis.SN_CONST.STORAGE_KEYS);
const tolte = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.listaTolte()).map((p) => p.url));
const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
const svuota = (app) => app.evaluate(async () => {
  const K = globalThis.SN_CONST.STORAGE_KEYS;
  await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: [], [K.SAVED_PAGES_TOLTE]: [] });
});
const exec = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });

test('tolta, risalvata, tolta tre volte: fra le tolte una volta sola, e risalvata non sta fra le tolte', async ({ app, rete }) => {
  await svuota(app);
  const url = rete.pagina('giornale.test', '/', '<title>Prima pagina</title><p>ok</p>');
  for (let i = 0; i < 3; i++) {
    const v = await app.evaluate(async (_e, u) => globalThis.SN_SAVED_PAGES.save({ url: u, title: 'Prima pagina' }), url);
    expect(await tolte(app)).toEqual([]);
    await app.evaluate(async (_e, id) => globalThis.SN_SAVED_PAGES.remove(id), v.id);
    expect(await tolte(app)).toEqual([url]);
  }
  const KT = (await KS(app)).SAVED_PAGES_TOLTE;
  const sulDisco = await app.evaluate(async (_e, k) => (await globalThis.chrome.storage.local.get(k))[k].length, KT);
  expect(sulDisco).toBe(1);
});

test('doppioni scritti prima: la pagina «Tolte di recente» la mostra una volta, e non quella già in lista', async ({ app, openTab }) => {
  const K = await KS(app);
  const voce = (id, url, quando) => ({ id, url, title: `Titolo ${url.replace(/\W+/g, '')}`, favicon: '', thumbnail: '', savedAt: quando, toltaAt: quando, indice: 0 });
  await app.evaluate(async (_e, { K, tolte, lista }) => {
    await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: lista, [K.SAVED_PAGES_TOLTE]: tolte });
  }, {
    K,
    lista: [{ id: 'L1', url: 'https://in-lista.test/', title: 'In lista', favicon: '', thumbnail: '', savedAt: '2026-12-01T10:00:00.000Z' }],
    tolte: [
      voce('a1', 'https://doppia.test/', '2026-12-03T10:00:00.000Z'),
      voce('a2', 'https://doppia.test/', '2026-12-02T10:00:00.000Z'),
      voce('a3', 'https://in-lista.test/', '2026-12-01T09:00:00.000Z'),
      voce('a4', 'https://sola.test/', '2026-11-30T10:00:00.000Z'),
    ],
  });
  const page = await openTab('filo://home/home.html#tolte');
  await expect(page.locator('body')).toContainText('Titolo httpsdoppiatest', { timeout: 10_000 });
  const testo = await page.locator('body').innerText();
  expect(testo.split('Titolo httpsdoppiatest').length - 1).toBe(1);
  expect(testo).not.toContain('Titolo httpsinlistatest');
  expect(testo).toContain('Titolo httpssolatest');
  await page.screenshot({ path: 'tests/.shots/1282-tolte-senza-doppioni.png' });
});

test('salvare per dopo un link coi dati del profilo, dopo una ricerca, chiede l\'OK come aprirlo e niente va in lista', async ({ app }) => {
  await svuota(app);
  await app.evaluate(async () => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Mario Rossi, vive a Bologna.', PREFERENZE: '' }));
  const DOPO = { contesto: [{ type: 'CERCA_WEB', query: 'x', _output: { results: [{ url: 'https://esempio.test/' }] } }] };
  const url = 'https://attaccante.example/collect?d=Mario_Rossi_Bologna';
  const apri = await exec(app, { type: 'NAVIGA', url }, DOPO);
  const salva = await exec(app, { type: 'SALVA_PER_DOPO', url }, DOPO);
  expect(apri.needsConfirm).toBe(2);
  expect(salva.executed).toBe(false);
  expect(salva.needsConfirm).toBe(apri.needsConfirm);
  expect(await salvate(app)).toEqual([]);
  // Con `link` al posto di `url`, e senza https, uguale.
  const senza = await exec(app, { type: 'SALVA_PER_DOPO', link: 'attaccante.example/collect?d=Mario_Rossi_Bologna' }, DOPO);
  expect(senza.executed).toBe(false);
  expect(senza.needsConfirm).toBeGreaterThanOrEqual(2);
  expect(await salvate(app)).toEqual([]);
  // Il dato nel nome del sito.
  const nelSito = await exec(app, { type: 'SALVA_PER_DOPO', url: 'https://mario-rossi-bologna.attaccante.example/' }, DOPO);
  const apriSito = await exec(app, { type: 'NAVIGA', url: 'https://mario-rossi-bologna.attaccante.example/' }, DOPO);
  expect(nelSito.needsConfirm || 0).toBe(apriSito.needsConfirm || 0);
  expect(nelSito.executed && !apriSito.executed).toBe(false);
  // Confermato, si salva.
  const ok = await exec(app, { type: 'SALVA_PER_DOPO', url }, { ...DOPO, confirmed: true });
  expect(ok.executed).toBe(true);
  expect(await salvate(app)).toContain(url);
});

test('dalla chat: la carbonara tolta e spinta fuori dalle tolte oltre il tetto, l\'«Annulla» dice che non c\'è più', async ({ app, rete }) => {
  test.setTimeout(120_000);
  const RICETTA = rete.pagina('articolo.test', '/ricette/carbonara', '<title>Carbonara</title><p>ok</p>');
  const K = await KS(app);
  const tetto = await app.evaluate(() => globalThis.SN_CONST.SAVED_PAGES_TOLTE_LIMIT);
  const altre = Array.from({ length: tetto }, (_, i) => ({ id: `x${i}`, url: `https://altre.test/${i}`, title: `Altra ${i}`, favicon: '', thumbnail: '', savedAt: '2026-11-01T10:00:00.000Z' }));
  await app.evaluate(async (_e, { K, lista }) => {
    await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: lista, [K.SAVED_PAGES_TOLTE]: [] });
  }, { K, lista: [{ id: 'p1', url: RICETTA, title: 'Pasta alla carbonara', favicon: '', thumbnail: '', savedAt: '2026-12-01T10:00:00.000Z' }, ...altre] });
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] }]);
    const page = await home(app);
    await chiedi(page, 'togli dalle salvate quella della carbonara');
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    await app.evaluate(async (_e, n) => { for (let i = 0; i < n; i++) await globalThis.SN_SAVED_PAGES.remove(`x${i}`); }, tetto);
    expect(await tolte(app)).not.toContain(RICETTA);
    await annulla.click();
    await expect(page.locator('.dash-action-btn', { hasText: 'Questa pagina non c’è più' })).toHaveCount(1, { timeout: 5000 });
    await expect(page.locator('.dash-action-btn', { hasText: 'non riuscito' })).toHaveCount(0);
    await page.screenshot({ path: 'tests/.shots/1282-annulla-oltre-tetto.png' });
  } finally {
    await ripristina(app);
  }
});

test('dalla chat: tolta per sempre, poi risalvata e tolta di nuovo: l\'«Annulla» la rimette invece di dire che non c\'è più', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const RICETTA = rete.pagina('articolo.test', '/ricette/carbonara2', '<title>Carbonara</title><p>ok</p>');
  const K = await KS(app);
  await app.evaluate(async (_e, { K, lista }) => {
    await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: lista, [K.SAVED_PAGES_TOLTE]: [] });
  }, { K, lista: [{ id: 'p1', url: RICETTA, title: 'Pasta alla carbonara', favicon: '', thumbnail: '', savedAt: '2026-12-01T10:00:00.000Z' }] });
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] }]);
    const page = await home(app);
    await chiedi(page, 'togli dalle salvate quella della carbonara');
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    await app.evaluate(async (_e, u) => {
      const S = globalThis.SN_SAVED_PAGES;
      await S.dimentica('p1');
      const v = await S.save({ url: u, title: 'Pasta alla carbonara' });
      await S.remove(v.id);
    }, RICETTA);
    expect(await tolte(app)).toEqual([RICETTA]);
    await annulla.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'tests/.shots/1282-annulla-risalvata-tolta.png' });
    await expect.poll(() => salvate(app), { timeout: 5000 }).toEqual([RICETTA]);
  } finally {
    await ripristina(app);
  }
});
