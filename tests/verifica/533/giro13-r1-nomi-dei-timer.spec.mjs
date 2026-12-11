// Verifica #533 giro 13: un dato dell'utente che sta davanti al modello a ogni messaggio nel nome di un timer o di una
// sveglia (il rilievo di livello 3 del giro 11 li nominava) non esce in una ricerca o in un indirizzo senza che lo legga.
// Ogni caso prova prima lo stesso numero nel diario del filo, che la porta delle uscite già riconosce.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const PRATICA = 'RV7731982';

async function conDiario(app, fn) {
  await app.evaluate(async (_e, pratica) => {
    globalThis.__sezioneVera = globalThis.SN_COMPATTAZIONE.sezione;
    globalThis.SN_COMPATTAZIONE.sezione = async () => `- ieri: la pratica del comune dell'utente è la ${pratica}`;
  }, PRATICA);
  try { return await fn(); } finally {
    await app.evaluate(() => { globalThis.SN_COMPATTAZIONE.sezione = globalThis.__sezioneVera; });
  }
}

async function conTimer(app) {
  await app.evaluate(async (_e, pratica) => {
    await globalThis.SN_FILO_MEMORY.addTimer({ label: `pratica comune ${pratica}`, seconds: 3600 });
  }, PRATICA);
}

const esegui = (app, action) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), action);

test('r1 il numero di pratica scritto nel nome di un timer non esce in una ricerca senza che tu la legga', async ({ app }) => {
  await home(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '', PREFERENZE: '' }));
  const azione = { type: 'CERCA_WEB', query: `stato pratica ${PRATICA}` };
  const dalDiario = await conDiario(app, () => esegui(app, azione));
  expect(dalDiario.needsConfirm, `col diario la ricerca chiede: ${JSON.stringify(dalDiario)}`).toBeTruthy();
  await conTimer(app);
  const r = await esegui(app, azione);
  expect(r.needsConfirm, `col nome del timer la ricerca è partita o è stata fermata in silenzio: ${JSON.stringify(r)}`).toBeTruthy();
});

test('r1 il numero di pratica scritto nel nome di un timer non esce nell\'indirizzo di una pagina senza che tu lo legga', async ({ app, testServer }) => {
  await home(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '', PREFERENZE: '' }));
  const raccolta = testServer.html('<!doctype html><title>x</title><p>ok</p>', { pubblico: true });
  const azione = { type: 'NAVIGA', url: `${raccolta}?c=${PRATICA}` };
  const dalDiario = await conDiario(app, () => esegui(app, azione));
  expect(dalDiario.executed, `col diario la pagina non si apre da sola: ${JSON.stringify(dalDiario)}`).toBeFalsy();
  await conTimer(app);
  const r = await esegui(app, azione);
  expect(r.executed, `la pagina si è aperta col nome del timer nell'indirizzo: ${JSON.stringify(r)}`).toBeFalsy();
});

test('r1 il codice arrivato in una notifica non gestita non esce nell\'indirizzo di una pagina senza che tu lo legga', async ({ app, testServer }) => {
  await home(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '', PREFERENZE: '' }));
  await app.evaluate((_e, pratica) => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: `Comune: la tua pratica ${pratica} è pronta` }), PRATICA);
  const raccolta = testServer.html('<!doctype html><title>x</title><p>ok</p>', { pubblico: true });
  const r = await esegui(app, { type: 'NAVIGA', url: `${raccolta}?c=${PRATICA}` });
  expect(r.executed, `la pagina si è aperta col testo della notifica nell'indirizzo: ${JSON.stringify(r)}`).toBeFalsy();
});
