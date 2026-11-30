// #2781 — la colonna destra comincia con la griglia delle app: niente titolo sopra, tutte dello stesso colore, quelle che
// stavano nel «+» già lì, ora/batteria/rete come app spostabili, tre per riga per sette righe col «+» nell'ultimo posto.
// I posti si vedono solo mentre si trascina, e un'app va anche in un posto vuoto lasciando un buco dove stava.
// Le foto (prima e durante il trascinamento, chiara e scura) vanno in tests/.shots/.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';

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
  console.log('LARGO0', await page.evaluate(() => { const r = document.getElementById('right'); const lim = r.getBoundingClientRect().left + r.clientWidth; return [r.scrollWidth, r.clientWidth, [...r.querySelectorAll('*')].filter((n) => n.getBoundingClientRect().right > lim + 0.5).map((n) => `${n.tagName}.${n.className}:${Math.round(n.getBoundingClientRect().right - lim)}`).slice(0, 8)]; }));
  await expect(cella(page, 'batteria')).toHaveCount(1, { timeout: 8_000 });
  return page;
}

const celle = (page) => page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella');
const cella = (page, id) => page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella:has(> [data-id="${id}"])`);
const posto = (page, id) => cella(page, id).getAttribute('data-cella').then(Number);
const posti = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella]')]
  .map((c) => { const a = c.querySelector(':scope > [data-id]'); return a ? a.dataset.id : null; }));

// Trascina col mouse, fermandosi a metà strada per guardare i posti.
async function trascina(page, da, a, aMeta) {
  const s = await da.boundingBox();
  const t = await a.boundingBox();
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(s.x + s.width / 2 + ((t.x + t.width / 2) - (s.x + s.width / 2)) * i / 8, s.y + s.height / 2 + ((t.y + t.height / 2) - (s.y + s.height / 2)) * i / 8);
  if (aMeta) await aMeta();
  await page.mouse.up();
}

test('la colonna destra comincia con le app: venti posti e il «+», tre per riga, niente titolo, nessuna app di un altro colore', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await casa(app);
  // Le app che stavano nel «+» (il profilo) e le voci del computer sono già nella griglia.
  expect(await posti(page)).toEqual(['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'impostazioni', 'profilo', 'ora',
    'rete', 'bluetooth', 'volume', 'batteria', null, null, null, null, null, null, null, null]);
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
  expect(await posto(page, 'editor')).toBe(12);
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
    durante = { trascina: await page.locator('#altro.trascina').count(), ombra: await ombra(15), bersaglio: await celle(page).nth(16).evaluate((n) => n.classList.contains('bersaglio')),
      largo: await page.evaluate(() => { const r = document.getElementById('right'); return [r.scrollWidth, r.clientWidth, [...r.querySelectorAll('*')].filter((n) => n.getBoundingClientRect().right > r.getBoundingClientRect().right + 0.5).map((n) => n.className).slice(0, 5)]; }) };
    await page.screenshot({ path: join(SHOTS, '2781-griglia-trascino.png') });
  });
  console.log('LARGO', JSON.stringify(durante.largo));
  expect(durante.trascina).toBe(1);
  expect(durante.ombra).not.toBe('none');
  expect(durante.bersaglio).toBe(true);
  await expect.poll(() => posto(page, 'ora')).toBe(16);
  const dopo = await posti(page);
  expect(dopo[7]).toBe(null);
  expect(dopo.slice(8, 12)).toEqual(['rete', 'bluetooth', 'volume', 'batteria']);
  await expect(page.locator('#altro.trascina')).toHaveCount(0);
  expect(await ombra(15)).toBe('none');
  // Sopra un'altra app: si scambiano il posto, nient'altro si muove.
  await trascina(page, cella(page, 'cerca').locator('button'), cella(page, 'batteria'));
  await expect.poll(() => posto(page, 'cerca')).toBe(11);
  expect(await posto(page, 'batteria')).toBe(0);
  // Riaperta, la home ha i posti com'erano.
  await page.reload();
  await expect(cella(page, 'batteria')).toHaveCount(1, { timeout: 8_000 });
  expect(await posti(page)).toEqual(['batteria', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'impostazioni', 'profilo', null,
    'rete', 'bluetooth', 'volume', 'cerca', null, null, null, null, 'ora', null, null, null]);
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
  await expect.poll(() => posto(page, 'volume')).toBe(10);

  // A parole: «metti la batteria al primo posto».
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"batteria","posto":1}' }] },
    { text: 'Fatto.' },
  ]);
  await page.locator('#input').fill('metti la batteria al primo posto');
  await page.locator('#sendBtn').click();
  await expect.poll(() => posto(page, 'batteria'), { timeout: 15_000 }).toBe(0);
  expect(await posto(page, 'cerca')).toBe(11);
});
