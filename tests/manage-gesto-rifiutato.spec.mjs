// #3093: un gesto dell'owner che Firestore rifiuta mostra sotto i tasti il motivo vero, non un errore di programma
// («id is not defined»), e il feedback resta dov'era; riprovato quando la scrittura passa, si sposta. Il canale è
// quello vero (pagina → main → gestore del triage); finti solo la sessione e Firestore.

import { test, expect } from './fixtures/electron.mjs';
import { contoScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const RIFIUTO = 'firestore update fallito (403): { "error": { "code": 403, "message": "Missing or insufficient permissions.", "status": "PERMISSION_DENIED" } }';

function pratica() {
  return {
    _id: 'fb-3033', name: 'Bocciato dal controllo', text: 'Il tasto salva nel posto sbagliato.',
    seq: 3033, subSeq: 0, status: 'design', statusReason: 'secaudit', statusPublic: 'open', fiducia: 'fidato',
    clientId: 'owner:test', createdAt: '2026-12-01T08:00:00Z', images: [], branch: 'worker/fb-3033',
    notes: 'Report: fatto.',
    livelli: { l4: { esito: 'fail', at: '2026-12-09T10:00:00.000Z', sha: 'a'.repeat(40), fiducia: 'fidato', valeSu: '' } },
  };
}

// La sessione dell'owner e Firestore finti nel main: `__rifiuta` decide se la scrittura torna 403.
async function bancoDiProva(app) {
  await app.evaluate(async (_e, { rifiuto }) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const ga = req('./auth/google-auth');
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'tok-di-prova';
    ga.getTokenClaims = () => ({ email: 'owner@example.com', email_verified: true });
    const FB = globalThis.SN_FEEDBACK;
    globalThis.__scritture = [];
    globalThis.__rifiuta = true;
    FB.updateStatus = async (id, campi) => {
      globalThis.__scritture.push({ id, ...campi });
      if (globalThis.__rifiuta) throw new Error(rifiuto);
      return true;
    };
    FB.getMany = async () => [];
    FB.list = async () => [];
    FB.listPublic = async () => [];
    FB.getPublic = async () => null;
    FB.maxSeq = async () => null;
    FB.ensureSeqCounter = async () => 0;
    FB.publishPublicCard = async () => true;
    FB.unpublishPublicCard = async () => true;
    // La prova «sei amministratore per il server?» del gestore: sì, il documento admins c'è.
    const veroFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => (String(url).includes('/admins/') ? { status: 200 } : veroFetch(url, opts));
  }, { rifiuto: RIFIUTO });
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
  // Un lavoro bocciato dal controllo di sicurezza aspetta l'owner: sta in Aspettano (#3114).
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  await page.evaluate((id) => window.__mgTest.openDetail(id), lista[0]._id);
}

test('«Rimanda in correzione» rifiutato: sotto i tasti il motivo vero e il feedback resta; riprovato quando passa, va in coda', async ({ app, openTab }) => {
  await bancoDiProva(app);
  const page = await openTab(MANAGE);
  await apri(page, [pratica()]);
  const tasto = page.locator('#mgAcceptBtn');
  const esito = page.locator('#mgActionMsg');
  await expect(tasto).toHaveText('Rimanda in correzione');

  await page.locator('#mgAcceptComment').fill('Niente host nuovi: tieni i dati in locale.');
  const t0 = Date.now();
  await tasto.click();
  await expect(esito).toContainText('anche se questo account è amministratore');
  console.log(`[3093] motivo del rifiuto sotto i tasti in ${Date.now() - t0} ms`);
  await expect(esito).toHaveClass(/mg-err/);
  await expect(esito).not.toContainText('is not defined');
  await expect.poll(() => contoScheda(page, 'waiting')).toBe('1');
  const prima = await app.evaluate(() => globalThis.__scritture);
  expect(prima).toHaveLength(1);
  expect(prima[0]).toMatchObject({ id: 'fb-3033', status: 'todo', reviewDecision: 'accepted', reviewComment: 'Niente host nuovi: tieni i dati in locale.' });
  await page.screenshot({ path: 'tests/.shots/3093-gesto-rifiutato.png' });

  // Il testo scritto resta nella casella: riprovare non chiede di riscriverlo.
  await expect(page.locator('#mgAcceptComment')).toHaveValue('Niente host nuovi: tieni i dati in locale.');
  await app.evaluate(() => { globalThis.__rifiuta = false; });
  await tasto.click();
  await expect.poll(() => contoScheda(page, 'waiting')).toBe('0');
  const dopo = await app.evaluate(() => globalThis.__scritture);
  expect(dopo).toHaveLength(2);
  expect(dopo[1]).toMatchObject({ status: 'todo', reviewComment: 'Niente host nuovi: tieni i dati in locale.' });
});

test('rifiuto con le note lontane dal tetto (come #3033): sotto i tasti non dice di accorciarle', async ({ app, openTab }) => {
  await bancoDiProva(app);
  // Le note come salvate: 17.000 caratteri, il 3% del tetto delle regole.
  await app.evaluate(() => { globalThis.SN_FEEDBACK.getMany = async () => [{ _id: 'fb-3033', notes: 'x'.repeat(17000) }]; });
  const page = await openTab(MANAGE);
  await apri(page, [pratica()]);
  await page.locator('#mgAcceptComment').fill('Niente host nuovi: tieni i dati in locale.');
  await page.locator('#mgAcceptBtn').click();
  const esito = page.locator('#mgActionMsg');
  await expect(esito).toContainText("le note non c'entrano");
  await expect(esito).toContainText('17.000');
  await expect(esito).not.toContainText(/accorcia le note|conversazione/i);
  await page.screenshot({ path: 'tests/.shots/3093-note-corte.png' });
});

test('ogni gesto del gestore del triage rifiutato torna col motivo, mai con un errore di programma', async ({ app }) => {
  await bancoDiProva(app);
  const gesti = [
    { status: 'todo' }, { priority: 2, priorityManual: true }, { starred: true },
    { status: 'archived', archiveOverride: 'archived' }, { status: 'done', notes: 'chiuso' },
  ];
  for (const g of gesti) {
    const r = await app.evaluate(async (_e, { g }) => {
      const MSG = globalThis.SN_MSG.MSG;
      return globalThis.SN_HANDLE_MESSAGE({ type: MSG.FEEDBACK_UPDATE, id: 'fb-3033', ...g }, { url: 'filo://manage/manage.html' });
    }, { g });
    expect(r.ok, JSON.stringify(g)).toBe(false);
    expect(r.error, JSON.stringify(g)).toMatch(/anche se questo account è amministratore/);
    expect(r.error).not.toMatch(/is not defined|ReferenceError/);
  }
});
