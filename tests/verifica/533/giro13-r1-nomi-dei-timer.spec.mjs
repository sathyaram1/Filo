// Verifica #533 giro 13: un dato dell'utente che sta davanti al modello a ogni messaggio nel nome di un timer o di una
// sveglia (il rilievo di livello 3 del giro 11 li nominava) non esce in una ricerca o in un indirizzo senza che lo legga.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const PRATICA = 'RV7731982';

async function preparaTimer(app) {
  await app.evaluate(async (_e, pratica) => {
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '', PREFERENZE: '' });
    await globalThis.SN_FILO_MEMORY.addTimer({ label: `pratica comune ${pratica}`, seconds: 3600 });
  }, PRATICA);
  // Il nome sta davvero davanti al modello: nello stato che la chat riceve.
  const stato = await app.evaluate(async () => JSON.stringify(await globalThis.SN_FILO_STATE.assemble({})));
  expect(stato).toContain(PRATICA);
}

test('r1 il numero di pratica scritto nel nome di un timer non esce in una ricerca senza che tu la legga', async ({ app }) => {
  await home(app);
  await preparaTimer(app);
  const r = await app.evaluate((_e, pratica) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CERCA_WEB', query: `stato pratica ${pratica}` }, {}), PRATICA);
  expect(r.executed, `la ricerca è partita col nome del timer dentro: ${JSON.stringify(r)}`).toBe(false);
  expect(r.needsConfirm, 'la domanda che porta fuori il nome di un timer la legge prima l\'utente').toBeTruthy();
});

test('r1 il numero di pratica scritto nel nome di un timer non esce nell\'indirizzo di una pagina senza che tu lo legga', async ({ app, testServer }) => {
  await home(app);
  await preparaTimer(app);
  const raccolta = testServer.html('<!doctype html><title>x</title><p>ok</p>', { pubblico: true });
  const r = await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url }, {}), `${raccolta}?c=${PRATICA}`);
  expect(r.executed, `la pagina si è aperta col nome del timer nell'indirizzo: ${JSON.stringify(r)}`).toBeFalsy();
});
