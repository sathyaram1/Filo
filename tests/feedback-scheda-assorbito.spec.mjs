// La scheda pubblica di UN originale, riscritta dopo un gesto dell'owner in Gestione, segue la regola sola di
// «assorbito» (#3367): dentro un pacchetto aperto o fuso non ce l'ha, sotto un pacchetto chiuso senza fusione sì.
// Il pacchetto si legge insieme all'originale: senza quella lettura chi l'ha mandato riceverebbe «chiusa».
import { test, expect } from './fixtures/electron.mjs';

const ORIGINALE = 'fb-originale';
const PACCHETTO = 'fb-pacchetto';
const PAGINA_DI_FILO = { url: 'filo://manage/manage.html' };

// Sessione dell'owner finta e documenti in memoria; il resto è il main vero.
async function bancoDiProva(app, docs) {
  await app.evaluate(async (_electron, docs) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const ga = req('./auth/google-auth');
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'tok-di-prova';
    process.env.FILO_FEEDBACK_PRIVKEY = 'chiave-di-prova';
    globalThis.__scheda = { pubblicate: [], tolte: [] };
    const FB = globalThis.SN_FEEDBACK;
    FB.updateStatus = async () => true;
    FB.list = async () => [];
    FB.listResolved = async () => [];
    FB.listPublic = async () => [];
    FB.getPublic = async () => null;
    FB.maxSeq = async () => null;
    FB.ensureSeqCounter = async () => 0;
    FB.getMany = async (ids) => ids.map((id) => docs[id]).filter(Boolean);
    FB.publishPublicCard = async (docId, card) => { globalThis.__scheda.pubblicate.push({ docId, card }); return true; };
    FB.unpublishPublicCard = async (docId) => { globalThis.__scheda.tolte.push(docId); return true; };
  }, docs);
}

const preferito = (app) => app.evaluate(async (_e, { id, mittente }) => {
  const MSG = globalThis.SN_MSG.MSG;
  return globalThis.SN_HANDLE_MESSAGE({ type: MSG.FEEDBACK_UPDATE, id, starred: true }, mittente);
}, { id: ORIGINALE, mittente: PAGINA_DI_FILO });

const originale = {
  _id: ORIGINALE, name: 'Il menu non si apre', seq: 40, subSeq: 0, priority: 2, clientIdHash: 'a'.repeat(32),
  createdAt: '2026-10-01T00:00:00Z', resolvedAt: '2026-11-01T00:00:00Z', status: 'archived', unitoIn: PACCHETTO,
};
const pacchetto = (extra) => ({
  _id: PACCHETTO, name: 'Pacchetto di 2 segnalazioni', seq: 90, subSeq: 0, createdAt: '2026-11-01T00:00:00Z',
  unisce: [{ id: ORIGINALE, num: '#40' }, { id: 'altro', num: '#41' }], ...extra,
});

test('un originale assorbito in un pacchetto aperto, toccato dall’owner, resta senza scheda finché il pacchetto non è fuso', async ({ app, shell }) => {
  void shell;
  await bancoDiProva(app, { [ORIGINALE]: originale, [PACCHETTO]: pacchetto({ status: 'todo' }) });
  expect((await preferito(app)).ok).toBe(true);
  const out = await app.evaluate(() => globalThis.__scheda);
  expect(out.pubblicate.find((p) => p.docId === ORIGINALE), 'chi l’ha mandato riceverebbe «chiusa» invece di «risolta»').toBeFalsy();
  expect(out.tolte).toContain(ORIGINALE);
});

test('l’originale di un pacchetto archiviato senza fusione, toccato dall’owner, riprende la sua scheda «chiusa»', async ({ app, shell }) => {
  void shell;
  await bancoDiProva(app, { [ORIGINALE]: originale, [PACCHETTO]: pacchetto({ status: 'archived' }) });
  expect((await preferito(app)).ok).toBe(true);
  const out = await app.evaluate(() => globalThis.__scheda);
  const mia = out.pubblicate.find((p) => p.docId === ORIGINALE);
  expect(mia, 'il pacchetto non lo tiene più: è un archiviato qualunque').toBeTruthy();
  expect(mia.card.statusPublic).toBe('closed');
  expect(out.tolte).not.toContain(ORIGINALE);
});
