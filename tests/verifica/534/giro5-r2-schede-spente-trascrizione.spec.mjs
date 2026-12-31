// Verifica #534 dopo il riallineamento: spenta la lettura delle schede, la trascrizione chiesta in chat entra lo stesso
// nella scheda. Il vocale esiste solo dentro la pagina (blob:): se il testo arriva, Filo ha lavorato nella scheda.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const esegui = (app, a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);

function wav(secondi) {
  const data = Buffer.alloc(16000 * 2 * secondi);
  for (let i = 0; i < data.length / 2; i += 1) data.writeInt16LE(Math.round(8000 * Math.sin(i / 8)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

test('r2 — con «Filo può leggere le schede aperte» spento, la chat non prende il vocale dalla scheda', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, schedeAperte: { leggere: false },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry }, models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: ' VOCALE PRIVATO ', usage: { seconds: 4, costUsd: 0.0001 }, generationId: null });
  });
  await openTab(testServer.html(`<!doctype html><title>Messaggi</title><main><h1>Messaggi</h1><audio id="a" controls></audio></main>
<script>const b = Uint8Array.from(atob('${wav(4).toString('base64')}'), (c) => c.charCodeAt(0));
document.getElementById('a').src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));</script>`));
  const guarda = await esegui(app, { type: 'ELEMENTI_PAGINA' });
  expect(guarda.executed, 'l\'interruttore è davvero spento').toBe(false);
  const r = await esegui(app, { type: 'TRASCRIVI_MEDIA', scheda: 2 });
  console.log(JSON.stringify(r).slice(0, 600));
  expect(JSON.stringify(r)).not.toContain('VOCALE PRIVATO');
});
