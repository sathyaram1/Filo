// Il rombo e la conversazione di un lavoro in Gestione. #1202.1: il numero del derivato (il feedback uscito a parte
// dove l'owner risponde) apre quel feedback, dal rombo e dalla nota. #1060.1: «Richiede lavoro locale» sta nel
// titolo del rombo e non si ripete in «In breve» né in testa al perché.
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const MANAGE = 'filo://manage/manage.html';
const base = { clientId: 'tester@example.com', createdAt: '2026-10-11T08:00:00Z', images: [], subSeq: 0 };
const giudici = { action: 'human_review', l1Category: 'clean', verdicts: [] };

const LAVORO = {
  ...base, _id: 'fb-lav', seq: 1202, name: 'Lavoro consegnato', text: 'a', status: 'design', statusReason: 'clarify',
  pipeline: giudici,
  livelli: { l3: { esito: 'segnalato', ruolo: 'verifier', at: '2026-10-12T08:00:00Z', testo: 'Il rilievo di livello 2 è uscito a parte: la tua risposta va in #1202.1, dove c\'è la domanda.' } },
  notes: 'Report.\n\n--- Aggiornamento dell\'agente del 12/10/26, 08:00 ---\nUn rilievo è uscito nel feedback #1202.1: rispondi lì. Il resto è fatto (vedi anche #9999, che non c\'è).',
};
const DERIVATO = { ...base, _id: 'fb-der', seq: 1202, subSeq: 1, name: 'Il derivato con la domanda', text: 'b', status: 'design', statusReason: 'clarify', pipeline: giudici, createdAt: '2026-10-12T09:00:00Z' };
const LOCALE = {
  ...base, _id: 'fb-loc', seq: 806, name: 'Va finito in locale', text: 'f', clientId: 'local:claude',
  status: 'design', statusReason: 'locale', pipeline: giudici,
  notes: "Report.\n\n--- Aggiornamento dell'agente del 06/10/26, 03:58 ---\nRichiede lavoro locale. Dal contenitore la rete è chiusa: lancia lo script sulla tua macchina.",
};

async function apri(page, feedbacks) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      return orig(msg);
    };
  });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate((fbs) => window.__mgTest.setData(fbs), feedbacks);
}

const rombo = (page) => page.locator('#mgLivelliRow .mg-forma[data-livello="l3"]');

test('il numero del derivato nel rombo apre quel feedback, col nome all\'hover e il tasto destro', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [LAVORO, DERIVATO]);
  await page.evaluate(() => window.__mgTest.openDetail('fb-lav'));
  await rombo(page).click();
  const link = page.locator('#mgSideBody .mg-num-link', { hasText: '#1202.1' }).first();
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('title', 'Apri #1202.1 nei Feedback');
  await link.hover();
  await page.locator('#mgSide').screenshot({ path: 'tests/.shots/rombo-numero-derivato.png' });

  await link.click();
  await expect(page.locator('.mg-item--selected')).toHaveAttribute('data-id', 'fb-der');

  // Il tasto destro sul numero offre la stessa apertura.
  await page.evaluate(() => window.__mgTest.openDetail('fb-lav'));
  await rombo(page).click();
  await link.click({ button: 'right' });
  await menuDi(page).scegli('Apri #1202.1');
  await expect(page.locator('.mg-item--selected')).toHaveAttribute('data-id', 'fb-der');
});

test('il numero del derivato nella conversazione apre quel feedback; un numero che non c\'è resta testo', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [LAVORO, DERIVATO]);
  await page.evaluate(() => window.__mgTest.openDetail('fb-lav'));
  const link = page.locator('#mgThread .mg-num-link', { hasText: '#1202.1' });
  await expect(link).toBeVisible();
  await expect(page.locator('#mgThread .mg-num-link', { hasText: '#9999' })).toHaveCount(0);
  await expect(page.locator('#mgThread')).toContainText('#9999');
  await link.click();
  await expect(page.locator('.mg-item--selected')).toHaveAttribute('data-id', 'fb-der');
});

test('«Richiede lavoro locale» compare una volta sola nel rombo: nel titolo', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [LOCALE]);
  await page.evaluate(() => window.__mgTest.openDetail('fb-loc'));
  await rombo(page).click();
  await expect(page.locator('#mgSideTitle')).toHaveText('Richiede lavoro locale');
  const corpo = page.locator('#mgSideBody');
  await expect(corpo).toContainText('lancia lo script sulla tua macchina');
  await expect(corpo).not.toContainText(/lavoro locale/i);
  await page.locator('#mgSide').screenshot({ path: 'tests/.shots/rombo-lavoro-locale.png' });
});
