// Verifica #3093 giro 2: il testo di «Rimanda in correzione» oltre il tetto delle regole (4.000 caratteri cifrati, circa
// 2.800 scritti) fa rifiutare la scrittura. Sotto i tasti l'owner deve leggere che è il suo testo da accorciare, non
// «un altro campo scritto dal server» da aspettare. Finti solo la sessione e Firestore, che rifiuta come le regole.

import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const RIFIUTO = 'firestore update fallito (403): { "error": { "code": 403, "message": "Missing or insufficient permissions.", "status": "PERMISSION_DENIED" } }';
const TESTO_LUNGO = 'Rifai il salvataggio senza host nuovi e tieni i dati in locale. '.repeat(55);

function pratica() {
  return {
    _id: 'fb-3033', name: 'Bocciato dal controllo', text: 'Il tasto salva nel posto sbagliato.',
    seq: 3033, subSeq: 0, status: 'design', statusReason: 'secaudit', statusPublic: 'open', fiducia: 'fidato',
    clientId: 'owner:test', createdAt: '2026-12-01T08:00:00Z', images: [], branch: 'worker/fb-3033',
    notes: 'Report: fatto.',
    livelli: { l4: { esito: 'fail', at: '2026-12-09T10:00:00.000Z', sha: 'a'.repeat(40), fiducia: 'fidato', valeSu: '' } },
  };
}

test('r1 «Rimanda in correzione» con un testo oltre il tetto: il motivo dice di accorciare il testo scritto', async ({ app, openTab }) => {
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
    // Come le regole: `reviewComment` cifrato sopra 4.000 caratteri è rifiutato; cifrato cresce di circa il 40%.
    FB.updateStatus = async (id, campi) => {
      globalThis.__scritture.push({ id, ...campi });
      if (String(campi.reviewComment || '').length * 1.4 > 4000) throw new Error(rifiuto);
      return true;
    };
    FB.getMany = async () => [{ _id: 'fb-3033', notes: 'x'.repeat(17000) }];
    FB.list = async () => [];
    FB.listPublic = async () => [];
    FB.getPublic = async () => null;
    FB.maxSeq = async () => null;
    FB.ensureSeqCounter = async () => 0;
    FB.publishPublicCard = async () => true;
    FB.unpublishPublicCard = async () => true;
    const veroFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => (String(url).includes('/admins/') ? { status: 200 } : veroFetch(url, opts));
  }, { rifiuto: RIFIUTO });

  const page = await openTab(MANAGE);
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
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, [pratica()]);
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  await page.evaluate((id) => window.__mgTest.openDetail(id), 'fb-3033');

  const tasto = page.locator('#mgAcceptBtn');
  await expect(tasto).toHaveText('Rimanda in correzione');
  await page.locator('#mgAcceptComment').fill(TESTO_LUNGO);
  await tasto.click();
  const esito = page.locator('#mgActionMsg');
  // Il rifiuto (o il blocco prima di mandare) dice all'owner che è il suo testo, col modo di rimediare.
  await expect(esito).toContainText(/(testo|commento)[^.]*(lung|caratteri)|accorcia (il|questo) (testo|commento)/i);
  await expect(esito).not.toContainText(/scritto dal server|manda un feedback/i);
  await page.screenshot({ path: 'tests/.shots/3093-giro2-commento-lungo.png' });
});
