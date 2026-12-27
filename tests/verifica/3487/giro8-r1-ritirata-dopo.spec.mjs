// #3487 giro 8 — una versione ritirata (#2120) dopo che Filo ne ha letto le novità: la chat non la promette più.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';

const CHIEDE = 'esporta il calendario in un foglio di calcolo';
const NON_SI_PUO = 'Mi dispiace, non posso ancora esportare il calendario in un foglio: questa funzione non esiste in Filo.';
const RIGA = 'Il calendario si esporta in un foglio di calcolo: chiedilo a Filo.';
let server;
let servita = '0.3.31';

test.beforeAll(async () => {
  server = createServer((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'application/json' });
    r.end(JSON.stringify({ formato: 1, versione: servita, note: [{ versione: servita, righe: [{ testo: RIGA }] }], capacita: [] }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
});
test.afterAll(() => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }));

async function esce(app, versione) {
  servita = versione;
  await app.evaluate((_e, v) => { globalThis.__prova.finto.emit('update-available', { version: v, tag: `v${v}`, files: [] }); }, versione);
}
const avvia = (app) => app.evaluate((_e, a) => {
  globalThis.__ritirate = [];
  globalThis.__prova = globalThis.__filoUpdater.perProva({ ...a, ritirate: () => Promise.resolve(globalThis.__ritirate) });
}, { versione: '0.3.30', cartella: cartellaTemporanea('filo-ritirata-'), avvisoVero: false, novita: `http://127.0.0.1:${server.address().port}/n.json` });
const letta = (app, v) => expect.poll(() => app.evaluate(async () => {
  const req = process.getBuiltinModule('module').createRequire(`${process.cwd()}/src/main/main.js`);
  return (await req('./services/novitaInArrivo').arrivo())?.versione || null;
})).toBe(v);
// La lettura dell'elenco che ogni controllo degli aggiornamenti fa per prima.
const ritira = (app, v) => app.evaluate(async (_e, x) => { globalThis.__ritirate = [x]; await globalThis.__filoUpdater.aggiornaRitirate(); }, v);

test('r1 ritirata dopo la lettura: la chat non dice «Arriva con l\'aggiornamento» e propone la segnalazione', async ({ app }) => {
  await avvia(app);
  await esce(app, '0.3.31');
  await letta(app, '0.3.31');
  await ritira(app, '0.3.31');
  await modelloFinto(app, [{ text: NON_SI_PUO }]);
  const page = await home(app);
  await chiedi(page, CHIEDE);
  await expect(page.locator('.dash-bubble-filo').last()).toContainText('non posso ancora', { timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST).first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.dash-bubble-filo').last()).not.toContainText('Arriva con');
  await expect(page.locator('.dash-aggiorna')).toHaveCount(0);
});

test('esplora: ritirata e poi sostituita, la chat nomina la sostituta', async ({ app }) => {
  await avvia(app);
  await esce(app, '0.3.31');
  await letta(app, '0.3.31');
  await ritira(app, '0.3.31');
  await esce(app, '0.3.32');
  await letta(app, '0.3.32');
  await modelloFinto(app, [{ text: NON_SI_PUO }]);
  const page = await home(app);
  await chiedi(page, CHIEDE);
  await expect(page.locator('.dash-bubble-filo').last()).toContainText('è nella 0.3.32', { timeout: 15_000 });
  await expect(page.locator('.dash-aggiorna button')).toBeVisible();
});
