// Verifica #3093, giro 1, rilievo 1: un gesto rifiutato su un feedback con la conversazione lontanissima dal tetto non
// deve dare la colpa alla conversazione né chiedere di accorciarla (era il caso di #3033: 17.000 caratteri su 540.000).

import { test, expect } from '../../fixtures/electron.mjs';

const RIFIUTO = 'firestore update fallito (403): { "error": { "code": 403, "message": "Missing or insufficient permissions.", "status": "PERMISSION_DENIED" } }';

test('r1 rifiuto su un feedback con note corte: il messaggio non dice di accorciare la conversazione', async ({ app }) => {
  const r = await app.evaluate(async (_e, { rifiuto }) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const ga = req('./auth/google-auth');
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'tok-di-prova';
    ga.getTokenClaims = () => ({ email: 'owner@example.com', email_verified: true });
    const FB = globalThis.SN_FEEDBACK;
    const doc = {
      _id: 'fb-3033', status: 'design', statusReason: 'secaudit', statusPublic: 'open',
      notes: 'x'.repeat(17000), branch: 'worker/fb-3033',
      livelli: { l4: { esito: 'fail', at: '2026-12-09T10:00:00.000Z', sha: 'a'.repeat(40), fiducia: 'fidato' } },
    };
    FB.getMany = async () => [doc];
    FB.get = async () => doc;
    FB.updateStatus = async () => { throw new Error(rifiuto); };
    const veroFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => (String(url).includes('/admins/') ? { status: 200 } : veroFetch(url, opts));
    const MSG = globalThis.SN_MSG.MSG;
    return globalThis.SN_HANDLE_MESSAGE({
      type: MSG.FEEDBACK_UPDATE, id: 'fb-3033', status: 'todo', reviewDecision: 'accepted',
      reviewComment: 'Niente host nuovi: tieni i dati in locale.', reviewedAt: new Date().toISOString(),
    }, { url: 'filo://manage/manage.html' });
  }, { rifiuto: RIFIUTO });
  expect(r.ok).toBe(false);
  expect(r.error).not.toMatch(/is not defined|ReferenceError/);
  // La conversazione è al 3% del tetto: indicarla come causa manda l'owner a un rimedio che non serve.
  expect(r.error).not.toMatch(/accorcia le note|conversazione/i);
});
