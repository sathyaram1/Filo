// #4296 giro 1: finita la chiamata, la scheda ancora aperta non tiene fermo l'aggiornamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const IMP = join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js');
const motivo = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false });
  return r ? r.codice : 'nessuno';
}, IMP);

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

test('r2: il microfono spento dalla pagina non conta più come in uso', async ({ app, openTab, testServer }) => {
  const m = await testServer.openReady(openTab, '<title>Riunione</title><button id="b" style="position:fixed;top:200px;left:200px">Entra</button><script>b.onclick=()=>navigator.mediaDevices.getUserMedia({audio:true}).then((s)=>{window.flusso=s;document.title="In chiamata"})</script>');
  await m.locator('#b').click();
  let consenti = null;
  await expect.poll(async () => {
    for (const w of app.windows()) { const b = w.getByRole('button', { name: 'Consenti', exact: true }); if (await b.count().catch(() => 0)) { consenti = b.first(); return true; } }
    return false;
  }, { timeout: 10_000 }).toBe(true);
  await m.waitForTimeout(1500);
  await consenti.click();
  await expect.poll(() => m.title()).toBe('In chiamata');
  expect(await motivo(app), 'in chiamata si aspetta').not.toBe('nessuno');
  await m.evaluate(() => window.flusso.getTracks().forEach((t) => t.stop()));
  await expect.poll(() => motivo(app), { timeout: 20_000 }).toBe('nessuno');
});
