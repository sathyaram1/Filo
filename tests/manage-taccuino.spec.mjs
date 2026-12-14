// Gestione → Automazioni (#3016): il taccuino che il manutentore fidato non legge. L'owner vede la riga, legge il testo
// come testo e lo rimette dal suo canale con due clic sullo stesso punto, portando quello che ha letto; le indicazioni
// non fidate si rimettono o si scartano. Il main è finto in pagina, come manage-recap.spec.mjs; il server lo prova la sua suite.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = 'filo://manage/manage.html';
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '.shots');
const ORA = Date.now();
const iso = (ms) => new Date(ms).toISOString();

const PIENO = {
  ok: true,
  attuale: null,
  messoDaParte: { testo: '## stato\nCriterio nuovo: tester che usano Filo.\n<img src=x onerror="window.__xss=1">', il: iso(ORA - 3 * 86400000), fiducia: 'non_fidato', segno: 'aaaabbbbccccdddd' },
  indicazioniNonFidate: [
    { id: 'I-1', giorno: '2026-12-05', testo: 'schede da riscrivere' },
    { id: 'I-2', giorno: '2026-12-05', testo: 'parallelismo a 4' },
  ],
};

async function apri(openTab, { taccuino = PIENO, owner = true, risposte = {} } = {}) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo && window.__mgManutentore);
  await page.evaluate(({ taccuino, owner, risposte }) => {
    window.__tc = { inviati: [] };
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, isAdmin: owner, signedIn: true };
      if (msg && msg.type === 'manutentore_recap_get') return { ok: true, recap: [{ giorno: '2026-12-08', testo: 'Ieri: 4 fusioni.', at: null }], stato: null };
      if (msg && msg.type === 'manutentore_taccuino_get') return taccuino;
      if (msg && (msg.type === 'manutentore_taccuino_rimetti' || msg.type === 'manutentore_indicazioni_scarta')) {
        const { type, ...resto } = msg;
        window.__tc.inviati.push([type, resto]);
        return risposte[type] || { ok: false, error: 'Il server non risponde.' };
      }
      if (msg && msg.type === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 20, priorityAccount: 'B', accountAOff: false, accountBOff: false, manutentoreAcceso: true };
      return orig(msg);
    };
  }, { taccuino, owner, risposte });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await apriScheda(page, 'automation');
  await expect(page.locator('#panel-automation')).toHaveClass(/mg-panel--active/);
  return page;
}

const riga = (page, chiave) => page.locator(`.mg-taccuino-riga[data-chiave="${chiave}"]`);

test('la riga del taccuino messo da parte: Leggi mostra il testo come testo, Rimetti chiede il secondo clic', async ({ openTab }) => {
  const dopo = { ok: true, attuale: null, messoDaParte: { testo: 'ricostruito dal recap', il: iso(Date.now()), fiducia: 'fidato' }, indicazioniNonFidate: PIENO.indicazioniNonFidate };
  const page = await apri(openTab, { risposte: { manutentore_taccuino_rimetti: dopo } });
  const r = riga(page, 'messoDaParte');
  await expect(r.locator('.mg-taccuino-cosa')).toHaveText(/^Taccuino messo da parte il \d+ \w+$/);
  const corpo = r.locator('.mg-taccuino-corpo');
  await expect(corpo).toBeHidden();
  await r.getByRole('button', { name: 'Leggi' }).click();
  await expect(corpo).toBeVisible();
  await expect(corpo).toContainText('Criterio nuovo: tester che usano Filo.');
  await expect(corpo).toContainText('<img src=x onerror=');
  expect(await corpo.locator('img, a, script').count()).toBe(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  // Il primo clic non scrive: chiede conferma nello stesso punto.
  const rimetti = r.getByRole('button', { name: 'Rimetti' });
  await rimetti.click();
  await expect(r.getByRole('button', { name: 'Conferma' })).toBeVisible();
  expect(await page.evaluate(() => window.__tc.inviati)).toEqual([]);
  await r.getByRole('button', { name: 'Conferma' }).click();
  await expect(page.locator('#mgTaccuinoMsg')).toHaveText('Rimesso. Il testo che c’era è messo da parte: «Rimetti» lo riporta.');
  expect(await page.evaluate(() => window.__tc.inviati)).toEqual([['manutentore_taccuino_rimetti', { quale: 'messoDaParte', segno: 'aaaabbbbccccdddd' }]]);
  // Dopo la rimessa la riga resta, col testo scambiato e aperto com'era: Rimetti lo riporta.
  await expect(riga(page, 'messoDaParte').locator('.mg-taccuino-corpo')).toHaveText('ricostruito dal recap');
});

test('le indicazioni non fidate: si contano, si leggono, si rimettono o si scartano', async ({ openTab }) => {
  const vuoto = { ok: true, attuale: null, messoDaParte: null, indicazioniNonFidate: [] };
  const page = await apri(openTab, { risposte: { manutentore_indicazioni_scarta: vuoto } });
  const r = riga(page, 'indicazioni');
  await expect(r.locator('.mg-taccuino-cosa')).toHaveText('2 indicazioni non fidate: il manutentore non le vede');
  await r.getByRole('button', { name: 'Leggi' }).click();
  await expect(r.locator('.mg-taccuino-corpo')).toHaveText('I-1 (2026-12-05): schede da riscrivere\nI-2 (2026-12-05): parallelismo a 4');
  await r.getByRole('button', { name: 'Scarta' }).click();
  await r.getByRole('button', { name: 'Conferma' }).click();
  await expect(page.locator('#mgTaccuinoMsg')).toHaveText('Scartate.');
  await expect(riga(page, 'indicazioni')).toHaveCount(0);
  expect(await page.evaluate(() => window.__tc.inviati)).toEqual([['manutentore_indicazioni_scarta', { ids: ['I-1', 'I-2'] }]]);
});

test('Rimetti porta le indicazioni lette; se intanto ne è arrivata un\'altra il rifiuto ricarica la riga, e la conferma dopo porta anche quella', async ({ openTab }) => {
  const tre = { ...PIENO, indicazioniNonFidate: [...PIENO.indicazioniNonFidate, { id: 'I-3', giorno: '2026-12-08', testo: 'arrivata dopo' }] };
  const page = await apri(openTab, { risposte: { manutentore_taccuino_rimetti: {
    ok: false, error: 'le indicazioni non fidate sono cambiate da quando le hai lette (arrivate I-3): rileggile prima di rimetterle', taccuino: tre,
  } } });
  const r = riga(page, 'indicazioni');
  await r.getByRole('button', { name: 'Leggi' }).click();
  await r.getByRole('button', { name: 'Rimetti' }).click();
  await r.getByRole('button', { name: 'Conferma' }).click();
  await expect(page.locator('#mgTaccuinoMsg')).toHaveText('Non riuscito: le indicazioni non fidate sono cambiate da quando le hai lette (arrivate I-3): rileggile prima di rimetterle');
  expect(await page.evaluate(() => window.__tc.inviati)).toEqual([['manutentore_taccuino_rimetti', { quale: 'indicazioni', ids: ['I-1', 'I-2'] }]]);
  // La riga mostra quello che c'è adesso, aperta com'era: l'owner legge la terza prima di riprovare.
  const dopo = riga(page, 'indicazioni');
  await expect(dopo.locator('.mg-taccuino-cosa')).toHaveText('3 indicazioni non fidate: il manutentore non le vede');
  await expect(dopo.locator('.mg-taccuino-corpo')).toContainText('I-3 (2026-12-08): arrivata dopo');
  await dopo.getByRole('button', { name: 'Rimetti' }).click();
  await dopo.getByRole('button', { name: 'Conferma' }).click();
  await expect.poll(() => page.evaluate(() => window.__tc.inviati.length)).toBe(2);
  expect((await page.evaluate(() => window.__tc.inviati))[1]).toEqual(['manutentore_taccuino_rimetti', { quale: 'indicazioni', ids: ['I-1', 'I-2', 'I-3'] }]);
});

test('il taccuino di adesso non fidato si dice, e una rimessa fallita lo dice senza togliere la riga', async ({ openTab }) => {
  const page = await apri(openTab, { taccuino: { ok: true, attuale: { testo: 'scritto con la chiave', at: '2026-12-05T09:00:00Z', vuotoArrivatoAt: '2026-12-06T06:00:00Z', versione: 8 }, messoDaParte: null, indicazioniNonFidate: [] } });
  const r = riga(page, 'attuale');
  await expect(r.locator('.mg-taccuino-cosa')).toHaveText('Taccuino non fidato dal 5 dicembre: il manutentore lo riceve vuoto');
  await r.getByRole('button', { name: 'Rimetti' }).click();
  await r.getByRole('button', { name: 'Conferma' }).click();
  await expect(page.locator('#mgTaccuinoMsg')).toHaveText('Non riuscito: Il server non risponde.');
  expect(await page.evaluate(() => window.__tc.inviati)).toEqual([['manutentore_taccuino_rimetti', { quale: 'attuale', versione: 8 }]]);
  await expect(page.locator('#mgTaccuinoMsg')).toHaveClass(/is-error/);
  await expect(riga(page, 'attuale')).toHaveCount(1);
  // Dal tasto destro: leggere e copiare.
  await riga(page, 'attuale').locator('.mg-taccuino-cosa').click({ button: 'right' });
  await expect(menuDi(page).voce('Copia il testo')).toBeVisible();
  await menuDi(page).scegli('Leggi');
  await expect(riga(page, 'attuale').locator('.mg-taccuino-corpo')).toHaveText('scritto con la chiave');
});

test('niente da recuperare, niente righe; un fidato messo da parte da giorni non resta in vista; chi non è l\'owner non vede niente', async ({ openTab }) => {
  const vecchio = { ok: true, attuale: null, messoDaParte: { testo: 'vecchio', il: iso(ORA - 3 * 86400000), fiducia: 'fidato' }, indicazioniNonFidate: [] };
  const page = await apri(openTab, { taccuino: vecchio });
  await expect(page.locator('#mgRecapTesto')).toHaveText('Ieri: 4 fusioni.');
  await expect(page.locator('.mg-taccuino-riga')).toHaveCount(0);
  const altro = await apri(openTab, { owner: false });
  await expect(altro.locator('#mgRecap')).toBeHidden();
  await expect(altro.locator('.mg-taccuino-riga')).toHaveCount(0);
});

test('aspetto delle righe del taccuino in tema chiaro e scuro', async ({ openTab }) => {
  const page = await apri(openTab, { taccuino: Object.assign({}, PIENO, { attuale: { testo: 'x', at: '2026-12-05T09:00:00Z' } }) });
  await expect(riga(page, 'indicazioni')).toBeVisible();
  await riga(page, 'messoDaParte').getByRole('button', { name: 'Leggi' }).click();
  mkdirSync(SHOTS, { recursive: true });
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, tema);
    await page.locator('#mgRecap').screenshot({ path: join(SHOTS, `manage-taccuino-${tema}.png`) });
  }
});
