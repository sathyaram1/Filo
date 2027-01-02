// #2781 — la colonna destra comincia con la griglia delle app: niente titolo sopra, tutte dello stesso colore, quelle che
// stavano nel «+» già lì, ora/batteria/rete come app spostabili, tre per riga per sette righe col «+» nell'ultimo posto.
// I posti si vedono solo mentre si trascina, e un'app va anche in un posto vuoto lasciando un buco dove stava.
// Le foto (prima e durante il trascinamento, chiara e scura) vanno in tests/.shots/.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto, chiamateAlModello } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

const PIENO = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 58, muto: false },
};

async function casa(app) {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, PIENO);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  // La foto della colonna prima di toccarla: la stessa su main, per il confronto prima/dopo.
  await page.waitForFunction(() => document.querySelector('[data-voce="batteria"]:not([hidden])'), null, { timeout: 8_000 });
  await page.screenshot({ path: join(SHOTS, '2781-colonna.png') });
  await expect(cella(page, 'batteria')).toHaveCount(1, { timeout: 8_000 });
  // Le voci del computer hanno la misura delle altre app: la colonna non scorre di lato.
  expect(await page.evaluate(() => { const r = document.getElementById('right'); return r.scrollWidth - r.clientWidth; })).toBe(0);
  return page;
}

const celle = (page) => page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella');
const cella = (page, id) => page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella:has(> [data-id="${id}"])`);
const posto = (page, id) => cella(page, id).getAttribute('data-cella').then(Number);
const posti = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella]')]
  .map((c) => { const a = c.querySelector(':scope > [data-id]'); return a ? a.dataset.id : null; }));

// Trascina col mouse, fermandosi a metà strada per guardare i posti.
// `presa`: il punto da cui la si prende, dall'angolo in alto a sinistra (di serie il centro).
async function trascina(page, da, a, aMeta, presa) {
  // Con la griglia alta (#2865) l'ultima carta di destra può stare sotto il bordo: la colonna scorre, come per l'utente.
  await da.scrollIntoViewIfNeeded();
  const s = await da.boundingBox();
  const t = await a.boundingBox();
  const x0 = s.x + (presa ? presa.x : s.width / 2);
  const y0 = s.y + (presa ? presa.y : s.height / 2);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + ((t.x + t.width / 2) - x0) * i / 8, y0 + ((t.y + t.height / 2) - y0) * i / 8);
  if (aMeta) await aMeta();
  await page.mouse.up();
}

test('la colonna destra comincia con le app: venti posti e il «+», tre per riga, niente titolo, nessuna app di un altro colore', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await casa(app);
  // Le app che stavano nel «+» (il profilo) e le voci del computer sono già nella griglia.
  expect(await posti(page)).toEqual(['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'ricorrenti', 'impostazioni', 'profilo', 'ora',
    'rete', 'bluetooth', 'volume', 'batteria', null, null, null, null, null, null, null]);
  await expect(celle(page)).toHaveCount(21);
  await expect(page.locator('#altro')).not.toContainText('altro');
  await expect(page.locator('#altroPiu')).toHaveText(/^\s*$/);
  // La griglia è la prima cosa della colonna, e ha tre colonne per sette righe col «+» nell'ultimo posto.
  const geo = await page.evaluate(() => {
    const col = document.getElementById('right').getBoundingClientRect();
    const cs = [...document.querySelectorAll('#altro .dash-altro-griglia.vista > .dash-altro-cella')].map((c) => c.getBoundingClientRect());
    const xs = [...new Set(cs.map((r) => Math.round(r.left)))];
    const ys = [...new Set(cs.map((r) => Math.round(r.top)))];
    const piu = document.getElementById('altroPiu').closest('.dash-altro-cella').getBoundingClientRect();
    return { primo: document.querySelector('#right > :not([hidden])').id, top: cs[0].top - col.top, colonne: xs.length, righe: ys.length,
      piuUltimaRiga: Math.round(piu.top) === Math.max(...ys), piuUltimaColonna: Math.round(piu.left) === Math.max(...xs) };
  });
  expect(geo).toEqual({ primo: 'altro', top: expect.any(Number), colonne: 3, righe: 7, piuUltimaRiga: true, piuUltimaColonna: true });
  expect(geo.top).toBeLessThan(24);
  // Ora, batteria e rete sono app come le altre: l'orologio e sotto il giorno, il livello, il nome della rete.
  await expect(cella(page, 'ora').locator('.dash-sis-icona')).toHaveText(/^\d\d:\d\d$/);
  await expect(cella(page, 'batteria')).toHaveText('87%');
  await expect(cella(page, 'rete')).toHaveText('Casa di Anna');
  // Una carta tolta diventa un'app col colore delle altre.
  await page.locator('#tieni .dash-carta[data-chiave="editor"]').hover();
  await page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli').click();
  await expect(cella(page, 'editor')).toHaveCount(1);
  expect(await posto(page, 'editor')).toBe(13);
  const colore = (id) => cella(page, id).locator('.dash-carta-ico').evaluate((n) => getComputedStyle(n).color);
  expect(await colore('editor')).toBe(await colore('cerca'));
  await page.mouse.move(5, 5);
  await page.screenshot({ path: join(SHOTS, '2781-griglia-chiara.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: join(SHOTS, '2781-griglia-scura.png') });
  await page.emulateMedia({ colorScheme: 'light' });
});

test('trascino l\'ora in un posto vuoto: mentre la porto si vedono i posti, lascia un buco e il buco resta dopo il riavvio', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await casa(app);
  // Fermi, i posti non si vedono.
  const ombra = (i) => celle(page).nth(i).evaluate((n) => getComputedStyle(n).boxShadow);
  expect(await ombra(15)).toBe('none');
  let durante = null;
  await trascina(page, cella(page, 'ora').locator('.dash-sis-voce'), celle(page).nth(16), async () => {
    durante = { trascina: await page.locator('#altro.trascina').count(), ombra: await ombra(15), bersaglio: await celle(page).nth(16).evaluate((n) => n.classList.contains('bersaglio')) };
    await page.screenshot({ path: join(SHOTS, '2781-griglia-trascino.png') });
  });
  expect(durante.trascina).toBe(1);
  expect(durante.ombra).not.toBe('none');
  expect(durante.bersaglio).toBe(true);
  await expect.poll(() => posto(page, 'ora')).toBe(16);
  const dopo = await posti(page);
  expect(dopo[8]).toBe(null);
  expect(dopo.slice(9, 13)).toEqual(['rete', 'bluetooth', 'volume', 'batteria']);
  await expect(page.locator('#altro.trascina')).toHaveCount(0);
  expect(await ombra(15)).toBe('none');
  // Sopra un'altra app: si scambiano il posto, nient'altro si muove.
  await trascina(page, cella(page, 'cerca').locator('button'), cella(page, 'batteria'));
  await expect.poll(() => posto(page, 'cerca')).toBe(12);
  expect(await posto(page, 'batteria')).toBe(0);
  // Riaperta, la home ha i posti com'erano.
  await page.reload();
  await expect(cella(page, 'batteria')).toHaveCount(1, { timeout: 8_000 });
  expect(await posti(page)).toEqual(['batteria', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'ricorrenti', 'impostazioni', 'profilo', null,
    'rete', 'bluetooth', 'volume', 'cerca', null, null, null, 'ora', null, null, null]);
});

// #2556.1 — un clic sulla voce sbagliata non costa la disposizione fatta a mano, neanche il giorno dopo.
test('dalla disposizione di partenza si torna alla propria: subito con «Annulla», e dopo dal tasto destro', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casa(app);
  const menu = menuDi(page);
  const destra = () => page.locator('#tieni .dash-carta').evaluateAll((els) => els.map((n) => n.dataset.chiave));
  const casaMia = async () => ({ destra: await destra(), posti: await posti(page) });
  const serie = await casaMia();
  await page.locator('#altroPiu').click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  expect(await menu.haVoce('Disposizione di partenza'), 'già di partenza: niente da fare').toBe(false);
  await page.keyboard.press('Escape');

  await trascina(page, cella(page, 'ora').locator('.dash-sis-voce'), celle(page).nth(16));
  await expect.poll(() => posto(page, 'ora')).toBe(16);
  await page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli').click({ force: true });
  await expect(cella(page, 'editor')).toHaveCount(1);
  // Anche una voce del computer messa nel «+» fa parte della disposizione (#349.3).
  await trascina(page, cella(page, 'volume').locator('.dash-sis-voce'), page.locator('#altroPiu'));
  await expect(cella(page, 'volume')).toHaveCount(0);
  const mia = await casaMia();

  const flash = page.locator('#dashFlash');
  await page.locator('#altroPiu').click({ button: 'right' });
  await menu.scegli('Disposizione di partenza');
  await expect.poll(casaMia).toEqual(serie);
  await expect(flash).toContainText('Le carte sono tornate alla disposizione di partenza.');
  await page.screenshot({ path: join(SHOTS, '2556-partenza.png') });
  await flash.getByText('Annulla').click();
  await expect.poll(casaMia).toEqual(mia);

  // A parole, lo stesso avviso.
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"ripristina"}' }] },
    { text: 'Fatto.' },
  ]);
  await page.locator('#input').fill('rimetti le carte com\'erano all\'inizio');
  await page.locator('#sendBtn').click();
  await expect.poll(casaMia, { timeout: 15_000 }).toEqual(serie);
  await expect(flash.getByText('Annulla')).toBeVisible();
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c2', name: 'CARTA_HOME', arguments: '{"operazione":"annulla_ripristino"}' }] },
    { text: 'Rimesse.' },
  ]);
  await page.locator('#input').fill('rimetti le mie carte');
  await page.locator('#sendBtn').click();
  await expect.poll(casaMia, { timeout: 15_000 }).toEqual(mia);
  await flash.getByText('Annulla').click();
  await expect.poll(casaMia).toEqual(serie);

  // Il giorno dopo.
  await page.reload();
  await expect(cella(page, 'batteria')).toHaveCount(1, { timeout: 8_000 });
  await celle(page).nth(18).click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  await menu.superficie.screenshot({ path: join(SHOTS, '2556-rimetti-menu.png') });
  await menu.scegli('Rimetti le mie carte');
  await expect.poll(casaMia).toEqual(mia);
  await expect(flash.getByText('Annulla')).toBeVisible();
});

// #349.3 — «cosa ho appena fatto?»: Filo lo legge nel filo.
test('un gesto a mano sulla home lascia a Filo l\'appunto di ciò che è successo, lo stesso di quando lo si chiede a parole', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casa(app);
  const menu = menuDi(page);
  const appunti = () => app.evaluate(async () => {
    await globalThis.SN_IL_FILO.quandoFermo();
    return (await globalThis.SN_IL_FILO.accaduti({ tipi: ['azione'] })).filter((e) => e.nome === 'CARTA_HOME').map((e) => e.esito.fatto);
  });
  const ultimo = async (fai, atteso) => {
    const n = (await appunti()).length;
    await fai();
    await expect.poll(async () => (await appunti()).slice(n), { timeout: 15_000 }).toEqual([atteso]);
  };
  const TOLTA = 'Carta «Editor» tolta dalla home: ora è un\'icona fra le app';
  const daTogliere = page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli');
  await ultimo(() => daTogliere.click({ force: true }), TOLTA);
  await ultimo(() => trascina(page, cella(page, 'editor').locator('button'), page.locator('#altroPiu')), 'Carta «Editor» messa nel «+»');
  await ultimo(() => trascina(page, cella(page, 'cerca').locator('button'), celle(page).nth(17)), 'Tasto «Cerca nel filo» spostato');
  const voce = (nome) => async () => { await page.locator('#altroPiu').click({ button: 'right' }); await menu.scegli(nome); };
  await ultimo(voce('Disposizione di partenza'), 'Carte della home rimesse com\'erano all\'inizio');
  await ultimo(() => page.locator('#dashFlash').getByText('Annulla').click(), 'Carte della home rimesse come le aveva disposte l\'utente');
  await ultimo(voce('Disposizione di partenza'), 'Carte della home rimesse com\'erano all\'inizio');
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"togli","carta":"editor"}' }] },
    { text: 'Fatto.' },
  ]);
  await ultimo(async () => {
    await page.locator('#input').fill('togli la carta dell\'editor');
    await page.locator('#sendBtn').click();
  }, TOLTA);
});

test('una voce del computer messa nel «+» si nasconde e da lì torna al suo posto; a parole si sposta in un posto preciso', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await casa(app);
  await trascina(page, cella(page, 'volume').locator('.dash-sis-voce'), page.locator('#altroPiu'));
  await expect(cella(page, 'volume')).toHaveCount(0);
  await expect(page.locator('#altroPiu')).toHaveText(/1/);
  const s = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).homeSistema);
  expect(s.volume).toBe(false);
  await page.locator('#altroPiu').click();
  await page.locator('#altroFuori .dash-altro-cella:has([data-id="volume"]) .dash-altro-rimetti').click();
  await expect.poll(() => posto(page, 'volume')).toBe(11);

  // A parole: «metti la batteria al primo posto».
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"batteria","posto":1}' }] },
    { text: 'Fatto.' },
  ]);
  await page.locator('#input').fill('metti la batteria al primo posto');
  await page.locator('#sendBtn').click();
  await expect.poll(() => posto(page, 'batteria'), { timeout: 15_000 }).toBe(0);
  expect(await posto(page, 'cerca')).toBe(12);
});

// #2781.1 — una voce che il computer non dice non tiene un posto: alla prima apertura le altre stanno una dopo l'altra.
const FISSO = { batteria: null, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: null, volume: { livello: 40, muto: false } };
const SENZA_VOLUME = { batteria: { livello: 42, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: ['Cuffie'] } };
for (const [nome, lettura, ultima, attese] of [
  ['un computer fisso senza Bluetooth', FISSO, 'volume', ['ora', 'rete', 'volume']],
  ['un portatile che non dice il volume', SENZA_VOLUME, 'batteria', ['ora', 'rete', 'bluetooth', 'batteria']],
]) {
  test(`su ${nome} alla prima apertura le app stanno una dopo l'altra, senza buchi`, async ({ app }) => {
    test.setTimeout(60_000);
    await app.evaluate(async (_, l) => {
      globalThis.__sistemaFinto = l;
      await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
    }, lettura);
    await homeIntera(app);
    const page = await home(app);
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(cella(page, ultima)).toHaveCount(1, { timeout: 15_000 });
    await page.screenshot({ path: join(SHOTS, `2781-1-senza-buchi-${ultima}.png`) });
    const p = await posti(page);
    expect(p.slice(8, 8 + attese.length + 1)).toEqual([...attese, null]);
    expect(p.filter(Boolean)).toEqual(p.slice(0, p.filter(Boolean).length));
  });
}

// #2781.2 — anche con un posto già salvato, una voce che il computer non dice non lascia un buco, e Filo conta i posti
// che si vedono. L'esito che il modello legge lo si chiede con un nome che non c'è.
const SALVATA_IERI = {
  versione: 2, destra: ['editor', 'mazzi', 'suggerimenti', 'rapide'], tolte: [], riposti: [], sinistra: [], nascoste: [],
  griglia: ['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'ricorrenti', 'impostazioni', 'profilo', 'ora',
    'rete', 'bluetooth', 'volume', 'batteria', null, null, null, null, null, null, null],
};
async function dovePerFilo(app, page) {
  // Il modello finto riparte da zero chiamate: il conto si prende dopo.
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"la carta del gelato","posto":3}' }] }, { text: 'Fatto.' }]);
  const prima = (await chiamateAlModello(app)).length;
  await page.locator('#input').fill('sposta la carta del gelato');
  await page.locator('#sendBtn').click();
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(prima + 2);
  const chiamate = await chiamateAlModello(app);
  const t = [...(chiamate[chiamate.length - 1] || [])].reverse().find((m) => m.role === 'tool');
  const campo = (nome) => JSON.parse(String(t && t.content).match(new RegExp(`"${nome}":(\\[[^\\]]*\\])`))[1]);
  return { griglia: campo('griglia'), altro: campo('altro') };
}

test('una griglia salvata con un posto per ogni voce, su un computer fisso: niente buchi, e per Filo i posti e il «+» sono quelli dello schermo', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async (_, { l, salvata }) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: salvata });
  }, { l: FISSO, salvata: SALVATA_IERI });
  await homeIntera(app);
  const page = await home(app);
  // La batteria nascosta: su un computer che non ce l'ha non sta nemmeno nel «+».
  await page.evaluate(() => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { homeSistema: { batteria: false } } }));
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(cella(page, 'volume')).toHaveCount(1, { timeout: 15_000 });
  await page.screenshot({ path: join(SHOTS, '2781-2-fisso-salvato.png') });
  const p = await posti(page);
  expect(p.slice(8, 12)).toEqual(['ora', 'rete', 'volume', null]);
  expect(p.filter(Boolean)).toEqual(p.slice(0, p.filter(Boolean).length));
  await expect(page.locator('#altroPiu')).toHaveText(/^\s*$/);
  const dove = await dovePerFilo(app, page);
  expect(dove.griglia.slice(8, 12)).toEqual(['Ora', 'Rete', 'Volume', null]);
  expect(dove.griglia).not.toContain('Bluetooth');
  expect(dove.altro).toEqual([]);
  // Riaperta, la home non si muove: quello che il computer non dice è già nella disposizione.
  await page.reload();
  await expect(cella(page, 'volume')).toHaveCount(1, { timeout: 15_000 });
  expect(await posti(page)).toEqual(p);
});

test('un adattatore Bluetooth staccato non lascia il suo posto vuoto, e riattaccato lo riprende', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await casa(app);
  const leggi = (l) => app.evaluate(async (_, x) => { globalThis.__sistemaFinto = x; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); }, l);
  await leggi({ ...PIENO, bluetooth: null });
  await expect(cella(page, 'bluetooth')).toHaveCount(0);
  await expect.poll(async () => (await posti(page)).slice(8, 13)).toEqual(['ora', 'rete', 'volume', 'batteria', null]);
  // Sposto il profilo dove stava il Bluetooth: i posti sono quelli che si vedono.
  await trascina(page, cella(page, 'profilo').locator('button'), celle(page).nth(10));
  await expect.poll(() => posto(page, 'profilo')).toBe(10);
  await leggi(PIENO);
  await expect(cella(page, 'bluetooth')).toHaveCount(1);
  await expect.poll(async () => (await posti(page)).slice(7, 13)).toEqual(['volume', 'ora', 'rete', 'bluetooth', 'profilo', 'batteria']);
});

// #3927 — la voce che il computer comincia a dire quando la griglia è piena si trova nel «+», e da lì si rimette.
async function bluetoothNelPiu(app) {
  const leggi = (l) => app.evaluate(async (_, x) => { globalThis.__sistemaFinto = x; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); }, l);
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, { ...PIENO, bluetooth: null });
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await expect(cella(page, 'volume')).toHaveCount(1, { timeout: 15_000 });
  await app.evaluate(async () => {
    await chrome.storage.local.set({ filo_barra_siti: Array.from({ length: 8 }, (_, i) => ({ id: `v${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}` })) });
  });
  await page.reload();
  await expect(cella(page, 'volume')).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(async () => (await posti(page)).filter(Boolean).length).toBe(20);
  const prima = await posti(page);
  await leggi(PIENO);
  const piu = page.locator('#altroPiu');
  await piu.click();
  const nelPiu = page.locator('#altroFuori [data-id="bluetooth"]');
  await expect(nelPiu).toBeVisible();
  expect(await posti(page)).toEqual(prima);
  return { page, nelPiu };
}
const liberaUnPosto = async (page) => {
  await page.locator('#altro .dash-altro-griglia.vista .dash-altro-app[data-collegamento]').last().click({ button: 'right' });
  await menuDi(page).scegli('Metti nel «+»');
};

test('un adattatore Bluetooth attaccato a griglia piena sta nel «+»: nessuna app si sposta, e liberato un posto si rimette in vista', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, nelPiu } = await bluetoothNelPiu(app);
  // Finché la griglia è piena lo dice; con un posto libero torna fra le app.
  await nelPiu.click({ button: 'right' });
  await menuDi(page).scegli('Rimetti in vista');
  await expect(page.locator('#dashFlash')).toContainText('griglia');
  await expect(nelPiu).toBeVisible();
  await page.screenshot({ path: join(SHOTS, '3927-bluetooth-nel-piu.png') });
  await liberaUnPosto(page);
  await nelPiu.click({ button: 'right' });
  await menuDi(page).scegli('Rimetti in vista');
  await expect(cella(page, 'bluetooth')).toHaveCount(1);
  await expect(page.locator('#altroFuori [data-id="bluetooth"]')).toHaveCount(0);
});

// #3927 — la stessa voce chiesta a Filo, che la mostra dall'impostazione (già accesa).
test('«mostra il Bluetooth nella home»: a griglia piena Filo dice che è nel «+», con un posto libero lo rimette in vista', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, nelPiu } = await bluetoothNelPiu(app);
  const mostralo = async () => {
    await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"bluetooth_home","valore":"true"}' }] }, { text: 'Risposta.' }]);
    await page.locator('#input').fill('mostra il Bluetooth nella home');
    await page.locator('#sendBtn').click();
  };
  await mostralo();
  // Il modello riparte solo se c'è qualcosa da dire: la voce non si vede.
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBe(2);
  const letto = [...(await chiamateAlModello(app))[1]].reverse().find((m) => m.role === 'tool');
  expect(String(letto.content)).toContain('Bluetooth è nel «+»');
  await expect(page.locator('.dash-activity').last()).toContainText('Bluetooth è nel «+»');
  await expect(nelPiu).toBeVisible();
  await liberaUnPosto(page);
  await mostralo();
  await expect(cella(page, 'bluetooth')).toHaveCount(1);
  await expect(page.locator('.dash-activity').last()).toContainText('Voce rimessa in vista · Bluetooth');
});

// #3927 — il riferimento si trova allo stesso modo per un sito e per un'app di Filo.
test('«prima di Wikipedia» trova il collegamento «Wikipedia italiana» anche spostando un\'app di Filo', async ({ app }) => {
  test.setTimeout(60_000);
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(() => chrome.storage.local.set({ filo_barra_siti: [{ id: 'wiki', tipo: 'sito', url: 'https://it.wikipedia.org/', nome: 'Wikipedia italiana' }] }));
  await page.reload();
  await expect(cella(page, 'sito:wiki')).toHaveCount(1, { timeout: 10_000 });
  const dove = await posto(page, 'sito:wiki');
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"Cronologia","prima_di":"Wikipedia"}' }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill('metti la cronologia prima di Wikipedia');
  await page.locator('#sendBtn').click();
  await expect.poll(() => posto(page, 'cronologia'), { timeout: 15_000 }).toBe(dove);
});

// #2781.3 — ieri l'utente ha messo le Impostazioni nell'ultimo posto prima del «+». Su un computer fisso le voci che il
// computer non dice fanno scalare solo le app che le seguono fino al primo vuoto: le Impostazioni restano in fondo, anche
// staccando e riattaccando l'adattatore Bluetooth.
const IMPOSTAZIONI_IN_FONDO = { ...SALVATA_IERI, griglia: SALVATA_IERI.griglia.map((id, i) => (i === 6 ? null : i === 19 ? 'impostazioni' : id)) };
test('su un computer fisso un\'app messa nell\'ultimo posto ci resta, per la home e per Filo, anche col Bluetooth che va e viene', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async (_, { l, salvata }) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: salvata });
  }, { l: FISSO, salvata: IMPOSTAZIONI_IN_FONDO });
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(cella(page, 'volume')).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(async () => (await posti(page)).slice(8, 11)).toEqual(['ora', 'rete', 'volume']);
  await page.screenshot({ path: join(SHOTS, '2781-3-in-fondo.png') });
  expect(await posto(page, 'impostazioni')).toBe(19);
  const p = await posti(page);
  expect(p[18]).toBe(null);
  expect(p[6]).toBe(null);
  const dove = await dovePerFilo(app, page);
  expect(dove.griglia[19]).toBe('Impostazioni');
  // L'adattatore attaccato e staccato a home aperta: il Bluetooth riprende il suo posto, le Impostazioni non si muovono.
  const leggi = (l) => app.evaluate(async (_, x) => { globalThis.__sistemaFinto = x; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); }, l);
  await leggi({ ...FISSO, bluetooth: { acceso: true, dispositivi: [] } });
  await expect.poll(() => posto(page, 'bluetooth')).toBe(10);
  expect(await posto(page, 'impostazioni')).toBe(19);
  await leggi(FISSO);
  await expect(cella(page, 'bluetooth')).toHaveCount(0);
  expect(await posto(page, 'impostazioni')).toBe(19);
  await page.reload();
  await expect(cella(page, 'volume')).toHaveCount(1, { timeout: 15_000 });
  expect(await posto(page, 'impostazioni')).toBe(19);
});

// #2781.3 — una voce nascosta nel «+» che il computer smette di dire, a home aperta, esce dal «+» e Filo non la nomina.
test('il Bluetooth nascosto nel «+», staccato l\'adattatore a home aperta, esce dal «+» e per Filo non c\'è più', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casa(app);
  await page.evaluate(() => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { homeSistema: { bluetooth: false } } }));
  await expect(cella(page, 'bluetooth')).toHaveCount(0);
  await expect(page.locator('#altroPiu')).toHaveText(/1/);
  expect((await dovePerFilo(app, page)).altro).toEqual(['Bluetooth']);
  await app.evaluate(async (_, x) => { globalThis.__sistemaFinto = x; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); }, { ...PIENO, bluetooth: null });
  await expect(page.locator('#altroPiu')).toHaveText(/^\s*$/);
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori [data-id="bluetooth"]')).toHaveCount(0);
  expect((await dovePerFilo(app, page)).altro).toEqual([]);
});

// #2781.3 — il riquadro di una voce offre di rimettere solo le voci nascoste che il computer dice.
test('su un computer fisso con la batteria nascosta il riquadro di una voce offre «Mostra la rete», non «Mostra la batteria»', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, FISSO);
  await homeIntera(app);
  const page = await home(app);
  await page.evaluate(() => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { homeSistema: { batteria: false, rete: false } } }));
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(cella(page, 'volume')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click({ button: 'right' });
  const box = page.locator('.dash-sis-box');
  await expect(box).toBeVisible();
  await expect(box.getByText('Mostra la rete', { exact: true })).toHaveCount(1);
  await expect(box.getByText('Mostra la batteria', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: join(SHOTS, '2781-3-riquadro.png') });
});

test('una carta di destra lasciata sul «+» ci va, lasciata su un posto ci va, e dal «+» torna fra le app col tasto destro', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await casa(app);
  const carta = (id) => page.locator(`#tieni .dash-carta[data-chiave="${id}"]`);
  // Sul «+»: non diventa un'app della griglia, sta fra quelle fuori vista.
  // Presa dal titolo: il resto della carta delle Impostazioni rapide sono i suoi interruttori.
  await trascina(page, carta('rapide'), page.locator('#altroPiu'), null, { x: 40, y: 12 });
  await expect(carta('rapide')).toHaveCount(0);
  await expect(cella(page, 'rapide')).toHaveCount(0);
  await expect(page.locator('#altroPiu')).toHaveText(/1/);
  // Su un posto preciso della griglia, vuoto: ci va lei e nient'altro si muove.
  const prima = await posti(page);
  await trascina(page, carta('editor'), celle(page).nth(17), null, { x: 40, y: 12 });
  await expect.poll(() => posto(page, 'editor')).toBe(17);
  expect((await posti(page)).map((x, i) => (i === 17 ? prima[i] : x))).toEqual(prima);
  // Dal «+», il tasto destro la rimette fra le app (non nella colonna), nel primo posto libero.
  await page.locator('#altroPiu').click();
  await page.locator('#altroFuori .dash-altro-app[data-id="rapide"]').click({ button: 'right' });
  await menuDi(page).scegli('Rimetti fra le app');
  await expect.poll(() => posto(page, 'rapide')).toBe(13);
  await expect(carta('rapide')).toHaveCount(0);
  await expect(page.locator('#altroPiu')).toHaveText(/^\s*$/);
});

test('a parole una voce del computer si nasconde e si rimette; nascosta, per Filo sta nel «+», e spostata torna a vedersi', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casa(app);
  // L'esito che il modello legge dopo la mossa. Dove sta ogni app glielo dice l'esito di una mossa da riprovare: lo si
  // chiede con un nome che non c'è.
  const esito = async () => {
    const chiamate = await chiamateAlModello(app);
    const msgs = chiamate[chiamate.length - 1] || [];
    const t = [...msgs].reverse().find((m) => m.role === 'tool');
    return t ? String(t.content) : '';
  };
  const visibile = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).homeSistema.batteria);
  const scambio = async (argomenti, testo) => {
    await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: JSON.stringify(argomenti) }] }, { text: 'Fatto.' }]);
    await page.locator('#input').fill(testo);
    await page.locator('#sendBtn').click();
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBe(2);
  };
  const disposizione = async () => {
    await scambio({ operazione: 'sposta', carta: 'la carta del gelato', posto: 3 }, 'sposta la carta del gelato');
    return esito();
  };

  await scambio({ operazione: 'togli', carta: 'batteria' }, 'togli la batteria dalla home');
  await expect(cella(page, 'batteria')).toHaveCount(0);
  expect(await visibile()).toBe(false);
  await expect(page.locator('#altroPiu')).toHaveText(/1/);
  const nascosta = await disposizione();
  expect(nascosta).toMatch(/"altro":\["Batteria"\]/);
  expect(nascosta).toMatch(/"griglia":\[/);
  expect(nascosta).not.toMatch(/"griglia":\[[^\]]*"Batteria"/);

  await scambio({ operazione: 'rimetti', carta: 'batteria' }, 'rimetti la batteria');
  await expect.poll(() => posto(page, 'batteria')).toBe(12);
  expect(await visibile()).toBe(true);

  // Nascosta di nuovo e poi spostata a parole: torna a vedersi nel posto chiesto, come trascinata dal «+».
  await scambio({ operazione: 'togli', carta: 'batteria' }, 'togli la batteria');
  await expect(cella(page, 'batteria')).toHaveCount(0);
  await scambio({ operazione: 'sposta', carta: 'batteria', posto: 1 }, 'metti la batteria al primo posto');
  await expect.poll(() => posto(page, 'batteria'), { timeout: 15_000 }).toBe(0);
  expect(await visibile()).toBe(true);
  await expect(page.locator('#altroPiu')).toHaveText(/^\s*$/);
  const spostata = await disposizione();
  expect(spostata).toMatch(/"griglia":\["Batteria"/);
  expect(spostata).toMatch(/"altro":\[\]/);
});
