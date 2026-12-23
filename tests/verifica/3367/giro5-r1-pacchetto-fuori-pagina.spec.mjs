// #3367 giro 5: il giro generale della bacheca lavora sui 500 feedback più recenti più i chiusi di recente. Un originale
// assorbito ci arriva da chiuso, il suo pacchetto ancora in coda e più vecchio della pagina no.
import { test, expect } from '../../fixtures/electron.mjs';

const ORIGINALE = {
  _id: 'fb-originale', name: 'Il menu non si apre', seq: 40, subSeq: 0, priority: 1, clientIdHash: 'a'.repeat(32),
  createdAt: '2026-10-01T00:00:00Z', resolvedAt: '2026-11-01T00:00:00Z', status: 'archived', unitoIn: 'fb-pacchetto',
};
const PACCHETTO = {
  _id: 'fb-pacchetto', name: 'Pacchetto di 2 segnalazioni', seq: 90, subSeq: 0, createdAt: '2026-11-01T00:00:00Z', status: 'todo',
  unisce: [{ id: 'fb-originale', num: '#40' }, { id: 'altro', num: '#41' }],
};

async function giro(app, { conPagina }) {
  return app.evaluate(async (_e, { originale, pacchetto, conPagina }) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const ga = req('./auth/google-auth');
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'tok-di-prova';
    process.env.FILO_FEEDBACK_PRIVKEY = 'chiave-di-prova';
    const scheda = { pubblicate: [], tolte: [] };
    const FB = globalThis.SN_FEEDBACK;
    const perId = { [originale._id]: originale, [pacchetto._id]: pacchetto };
    const pagina = Array.from({ length: FB.LIST_PAGE_SIZE - 1 }, (_, i) => ({
      _id: `recente-${i}`, name: `Recente ${i}`, status: 'todo', createdAt: new Date(Date.now() - i * 1000).toISOString(),
    }));
    FB.updateStatus = async () => true;
    FB.list = async () => (conPagina ? [...pagina, pacchetto] : pagina);
    FB.listResolved = async () => [originale];
    FB.listPublic = async () => [];
    FB.getPublic = async () => null;
    FB.getMany = async (ids) => ids.map((id) => perId[id]).filter(Boolean);
    FB.maxSeq = async () => null;
    FB.ensureSeqCounter = async () => 0;
    FB.publishPublicCard = async (docId, card) => { scheda.pubblicate.push({ docId, stato: card.status }); return true; };
    FB.unpublishPublicCard = async (docId) => { scheda.tolte.push(docId); return true; };
    // Un gesto su un id che non esiste: la scheda singola si ferma da sé, il giro generale parte lo stesso.
    await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FEEDBACK_UPDATE, id: 'non-esiste', status: 'todo' }, { url: 'filo://manage/manage.html' });
    await new Promise((r) => setTimeout(r, 3500));
    return scheda;
  }, { originale: ORIGINALE, pacchetto: PACCHETTO, conPagina });
}

test('r1 il pacchetto aperto è più vecchio della pagina: il suo originale resta senza scheda «chiusa»', async ({ app, shell }) => {
  void shell;
  const out = await giro(app, { conPagina: false });
  expect(out.pubblicate.filter((p) => p.docId === 'fb-originale'), 'chi l’ha mandato riceve «chiusa» mentre il lavoro è in coda').toEqual([]);
});

test('col pacchetto nella pagina l’originale resta senza scheda', async ({ app, shell }) => {
  void shell;
  const out = await giro(app, { conPagina: true });
  expect(out.pubblicate.filter((p) => p.docId === 'fb-originale')).toEqual([]);
});
