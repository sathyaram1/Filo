// #3093.1: un testo di «Rimanda in correzione» oltre il tetto delle regole si ferma prima di partire, e sotto i tasti
// dice quanti caratteri sono e quanti ne entrano; accorciato, il gesto passa. Canale e scrittura veri (pagina → main →
// SN_FEEDBACK.updateStatus con la cifratura); finti solo la sessione e la risposta di Firestore.

import { test, expect } from './fixtures/electron.mjs';
import { contoScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';

function pratica() {
  return {
    _id: 'fb-3093', name: 'Bocciato dal controllo', text: 'Il tasto salva nel posto sbagliato.',
    seq: 3093, subSeq: 0, status: 'design', statusReason: 'secaudit', statusPublic: 'open', fiducia: 'fidato',
    clientId: 'owner:test', createdAt: '2026-12-01T08:00:00Z', images: [], branch: 'worker/fb-3093',
    notes: 'Report: fatto.',
  };
}

async function bancoDiProva(app) {
  await app.evaluate(async () => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const ga = req('./auth/google-auth');
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'tok-di-prova';
    ga.getTokenClaims = () => ({ email: 'owner@example.com', email_verified: true });
    const FB = globalThis.SN_FEEDBACK;
    FB.getMany = async () => [];
    FB.list = async () => [];
    FB.listPublic = async () => [];
    FB.getPublic = async () => null;
    FB.maxSeq = async () => null;
    FB.ensureSeqCounter = async () => 0;
    FB.publishPublicCard = async () => true;
    FB.unpublishPublicCard = async () => true;
    // Firestore finto: registra le PATCH sui feedback e risponde sì.
    globalThis.__patch = [];
    const veroFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      if (/firestore\.googleapis\.com/.test(String(url)) && opts && opts.method === 'PATCH') {
        globalThis.__patch.push(JSON.parse(opts.body));
        return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
      }
      return veroFetch(url, opts);
    };
  });
}

async function apri(page, lista) {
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
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, lista);
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  await page.evaluate((id) => window.__mgTest.openDetail(id), lista[0]._id);
}

test('«Rimanda in correzione» con 3.500 caratteri: sotto i tasti quanti sono e quanti ne entrano; accorciato, va in coda', async ({ app, openTab }) => {
  await bancoDiProva(app);
  const page = await openTab(MANAGE);
  await apri(page, [pratica()]);
  const tasto = page.locator('#mgAcceptBtn');
  const esito = page.locator('#mgActionMsg');
  const casella = page.locator('#mgAcceptComment');
  await expect(tasto).toHaveText('Rimanda in correzione');

  const lungo = 'Togli il server nuovo e tieni i dati in locale. '.repeat(80).slice(0, 3500);
  await casella.fill(lungo);
  const t0 = Date.now();
  await tasto.click();
  await expect(esito).toContainText('3.500 caratteri, ne entrano 2.901');
  console.log(`[3093.1] rifiuto col numero sotto i tasti in ${Date.now() - t0} ms`);
  await expect(esito).toContainText('Accorcialo');
  await expect(esito).toHaveClass(/mg-err/);
  await expect(esito).not.toContainText(/scritto dal server|amministratore/);
  expect(await app.evaluate(() => globalThis.__patch.length), 'niente doveva partire verso Firestore').toBe(0);
  await expect.poll(() => contoScheda(page, 'waiting')).toBe('1');
  await expect(casella).toHaveValue(lungo);
  await page.screenshot({ path: 'tests/.shots/3093-1-commento-lungo.png' });

  await casella.fill(lungo.slice(0, 2900));
  await tasto.click();
  await expect.poll(() => contoScheda(page, 'waiting')).toBe('0');
  const scritte = await app.evaluate(() => globalThis.__patch);
  expect(scritte).toHaveLength(1);
  expect(scritte[0].fields.reviewComment.stringValue).toMatch(/^FENC1:/);
});
