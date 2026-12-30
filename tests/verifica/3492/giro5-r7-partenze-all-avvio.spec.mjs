// Verifica #3492 giro 5, rilievo 7: la scelta dell'owner per tutti vale anche dopo un riavvio di Filo.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

let server;
test.beforeAll(async () => {
  server = createServer((q, r) => {
    const mia = decodeURIComponent(q.url.split('?')[0]).endsWith('/config/models');
    r.writeHead(mia ? 200 : 404, { 'Content-Type': 'application/json' });
    r.end(JSON.stringify(mia ? { fields: { models: { mapValue: { fields: {} } }, partenze: { mapValue: { fields: { 'lettoreAudio.attivo': { booleanValue: false } } } } } } : {}));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FIRESTORE_BASE = `http://127.0.0.1:${server.address().port}/v1/projects/prova/databases/(default)/documents`;
});
test.afterAll(async () => { delete process.env.FILO_FIRESTORE_BASE; await new Promise((r) => server.close(r)); });

test('r7 all\'avvio «Apri gli audio nel lettore» segue la scelta dell\'owner, come le Preferenze', async ({ app }) => {
  const esito = await app.evaluate(async () => {
    const chiedi = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js');
    await chiedi('./services/defaultsStore').refresh();
    // Quello che fa il lettore quando Filo si accende.
    const lettore = chiedi('./services/lettoreAudio');
    await lettore.avvia();
    return { preferenze: (await globalThis.SN_STORAGE.getSettings()).lettoreAudio.attivo, lettore: lettore.impostazioni().attivo };
  });
  expect(esito).toEqual({ preferenze: false, lettore: false });
});
